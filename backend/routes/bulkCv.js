const express = require("express");
const router = express.Router();
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const AdmZip = require("adm-zip");
const auth = require("../middleware/auth");
const pool = require("../config/database");
const axios = require("axios");

// Configure multer for ZIP uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = process.env.UPLOAD_DIR || "./uploads/bulk";
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, uniqueSuffix + "-" + file.originalname);
  },
});

const upload = multer({
  storage: storage,
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB limit for ZIP
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ext === ".zip") {
      cb(null, true);
    } else {
      cb(new Error("Only ZIP files are allowed for bulk upload"));
    }
  },
});

// POST /api/cv/bulk-upload — Upload a ZIP of CVs and match against all active jobs
router.post(
  "/bulk-upload",
  auth,
  upload.single("zip_file"),
  async (req, res) => {
    const { id: org_id, user_type } = req.user;

    if (user_type !== "organisation") {
      fs.unlinkSync(req.file.path);
      return res.status(403).json({
        error: {
          message: "Only organisations can bulk upload CVs",
          status: 403,
        },
      });
    }

    if (!req.file) {
      return res.status(400).json({
        error: { message: "No ZIP file uploaded", status: 400 },
      });
    }

    const pythonServiceUrl =
      process.env.PYTHON_SERVICE_URL || "http://localhost:8000";
    const extractDir = req.file.path.replace(/\.zip$/, "_extracted");

    // Create bulk import tracking record
    let importRecord;
    try {
      const importQuery = `
      INSERT INTO bulk_imports (org_id, file_name, status)
      VALUES ($1, $2, 'processing')
      RETURNING import_id
    `;
      const importResult = await pool.query(importQuery, [
        org_id,
        req.file.originalname,
      ]);
      importRecord = importResult.rows[0];
    } catch (dbErr) {
      console.error("Failed to create bulk import record:", dbErr);
    }

    try {
      // Extract ZIP
      const zip = new AdmZip(req.file.path);
      fs.mkdirSync(extractDir, { recursive: true });
      zip.extractAllTo(extractDir, true);

      // Collect all PDF/DOCX files
      const files = fs.readdirSync(extractDir).filter((f) => {
        const ext = path.extname(f).toLowerCase();
        return ext === ".pdf" || ext === ".docx";
      });

      if (files.length === 0) {
        fs.rmSync(extractDir, { recursive: true, force: true });
        fs.unlinkSync(req.file.path);
        return res.status(400).json({
          error: {
            message: "No PDF or DOCX files found in the ZIP archive",
            status: 400,
          },
        });
      }

      // Get all active jobs for matching
      const jobQuery =
        "SELECT * FROM job_vacancies WHERE deadline >= CURRENT_DATE";
      const jobResult = await pool.query(jobQuery);
      const activeJobs = jobResult.rows;

      // Process each file
      const results = [];
      let parsed = 0;
      let matched = 0;

      for (const file of files) {
        const filePath = path.join(extractDir, file);
        try {
          // Send file to NLP parsing service (with local JS fallback if offline)
          let parsedData;
          try {
            const FormData = require("form-data");
            const formData = new FormData();
            formData.append("file", fs.createReadStream(filePath), {
              filename: file,
              contentType:
                path.extname(file) === ".pdf"
                  ? "application/pdf"
                  : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            });

            const parseResponse = await axios.post(
              `${pythonServiceUrl}/api/parse/cv`,
              formData,
              { headers: formData.getHeaders() },
            );

            parsedData = parseResponse.data;
          } catch (parseError) {
            console.warn("Python NLP service offline. Parsing bulk file locally:", parseError.message);
            const nlpFallback = require("../utils/nlpFallback");
            let rawText = "";
            const ext = path.extname(file).toLowerCase();
            
            if (ext === ".pdf") {
              try {
                const pdfParse = require("pdf-parse");
                const fileBuffer = fs.readFileSync(filePath);
                const pdfData = await pdfParse(fileBuffer);
                rawText = pdfData.text || "";
              } catch (pdfError) {
                console.error("Local PDF parsing error:", pdfError);
                rawText = "";
              }
            } else if (ext === ".docx") {
              try {
                const AdmZip = require("adm-zip");
                const docZip = new AdmZip(filePath);
                const docXml = docZip.readAsText("word/document.xml");
                rawText = docXml.replace(/<[^>]+>/g, " ");
              } catch (docxError) {
                console.error("Local DOCX parsing error:", docxError);
                rawText = "";
              }
            } else {
              rawText = fs.readFileSync(filePath, "utf-8");
            }

            const skills = nlpFallback.extractSkills(rawText);
            const sections = nlpFallback.extractSections(rawText);
            const category = nlpFallback.classifyResumeLocally(skills);

            parsedData = {
              raw_text: rawText,
              skills: skills,
              predicted_category: category,
              sections: {
                skills: sections.skills.slice(0, 200),
                projects: sections.projects.slice(0, 200),
                experience: sections.experience.slice(0, 200),
                summary: sections.summary.slice(0, 200)
              }
            };
          }

          // Store CV in database with source='bulk' and a generated user_id placeholder
          // Since bulk CVs don't have a real user, we use a special convention:
          // org_id + "_" + index as a unique identifier in a separate table approach
          // Instead, store the CV with a temporary reference

          // Create a temporary user-like entry for this CV
          const cvName = path.basename(file, path.extname(file));
          const tempUserId = `${org_id}_bulk_${Date.now()}_${parsed}`;

          // Store extracted CV data
          const cvQuery = `
          INSERT INTO cvs (user_id, file_path, extracted_text, skill_entities, source, uploaded_at)
          VALUES ($1, $2, $3, $4, 'bulk', NOW())
          ON CONFLICT (user_id) DO UPDATE SET
            file_path = EXCLUDED.file_path,
            extracted_text = EXCLUDED.extracted_text,
            skill_entities = EXCLUDED.skill_entities,
            uploaded_at = NOW()
          RETURNING cv_id
        `;

          await pool.query(cvQuery, [
            tempUserId,
            filePath,
            parsedData.raw_text,
            parsedData.skills,
          ]);

          parsed++;

          // Match against all active jobs
          let jobMatches = [];
          for (const job of activeJobs) {
            try {
              let matchResult;
              try {
                const matchResponse = await axios.post(
                  `${pythonServiceUrl}/api/match`,
                  {
                    cv_text: parsedData.raw_text,
                    skills: parsedData.skills || [],
                    job_description: job.description,
                    required_skills: job.required_skills || [],
                    weights: {
                      skills: job.weight_skills || 0.25,
                      projects: job.weight_projects || 0.4,
                      experience: job.weight_experience || 0.2,
                      education: job.weight_education || 0.15,
                      skillmatch: job.weight_skillmatch || 0.6,
                      sections: job.weight_sections || 0.4,
                    },
                  },
                );
                matchResult = matchResponse.data;
              } catch (pyErr) {
                console.warn("Python matching offline. Running local matching fallback:", pyErr.message);
                const nlpFallback = require("../utils/nlpFallback");

                const w_skills = job.weight_skills || 0.25;
                const w_projects = job.weight_projects || 0.4;
                const w_experience = job.weight_experience || 0.2;
                const w_education = job.weight_education || 0.15;
                const w_sections = job.weight_sections || 0.4;
                const w_skillmatch = job.weight_skillmatch || 0.6;

                const sections = nlpFallback.extractSections(parsedData.raw_text);

                const skills_sim = nlpFallback.cosineSimilarity(sections.skills, job.description);
                const projects_sim = nlpFallback.cosineSimilarity(sections.projects, job.description);
                const exp_sim = nlpFallback.cosineSimilarity(sections.experience, job.description);
                const education_sim = nlpFallback.cosineSimilarity(sections.education, job.description);
                const summary_sim = nlpFallback.cosineSimilarity(sections.summary, job.description);
                const full_sim = nlpFallback.cosineSimilarity(parsedData.raw_text, job.description);

                let section_score = (
                  skills_sim * w_skills +
                  projects_sim * w_projects +
                  exp_sim * w_experience +
                  education_sim * w_education +
                  summary_sim * (1.0 - w_skills - w_projects - w_experience - w_education)
                );

                if (section_score < 0.01) {
                  section_score = full_sim;
                }

                const cv_skills_lower = (parsedData.skills || []).map(s => s.toLowerCase());
                const req_skills_lower = (job.required_skills || []).map(s => s.toLowerCase());

                let skill_overlap = 1.0;
                let missing_skills = [];

                if (req_skills_lower.length > 0) {
                  const matchedSkills = req_skills_lower.filter(s => cv_skills_lower.includes(s));
                  skill_overlap = matchedSkills.length / req_skills_lower.length;
                  missing_skills = req_skills_lower.filter(s => !cv_skills_lower.includes(s));
                }

                const composite_score = (section_score * w_sections) + (skill_overlap * w_skillmatch);
                const is_eligible = composite_score >= 0.65;

                matchResult = {
                  cosine_similarity: full_sim,
                  final_score: composite_score,
                  missing_skills: missing_skills,
                  is_eligible: is_eligible
                };
              }

              // Save match result
              const matchQuery = `
                INSERT INTO match_results (user_id, vacancy_id, cosine_score, composite_score, missing_skills, is_eligible, created_at)
                VALUES ($1, $2, $3, $4, $5, $6, NOW())
                ON CONFLICT (user_id, vacancy_id)
                DO UPDATE SET
                  cosine_score = EXCLUDED.cosine_score,
                  composite_score = EXCLUDED.composite_score,
                  missing_skills = EXCLUDED.missing_skills,
                  is_eligible = EXCLUDED.is_eligible,
                  created_at = NOW()
                RETURNING match_id
              `;

              await pool.query(matchQuery, [
                tempUserId,
                job.vacancy_id,
                matchResult.cosine_similarity,
                matchResult.final_score,
                matchResult.missing_skills || [],
                matchResult.is_eligible,
              ]);

              if (matchResult.is_eligible) matched++;

              jobMatches.push({
                job_title: job.title,
                job_id: job.vacancy_id,
                score: matchResult.final_score,
                is_eligible: matchResult.is_eligible,
                missing_skills: matchResult.missing_skills || [],
              });
            } catch (matchErr) {
              console.error(`Match error for ${file}:`, matchErr.message);
            }
          }

          results.push({
            file_name: file,
            cv_name: cvName,
            skills: parsedData.skills || [],
            category: parsedData.predicted_category || "Unknown",
            job_matches: jobMatches,
          });
        } catch (fileErr) {
          console.error(`Error processing ${file}:`, fileErr.message);
          results.push({
            file_name: file,
            error: fileErr.message,
          });
        }
      }

      // Clean up extracted files
      fs.rmSync(extractDir, { recursive: true, force: true });

      // Update import record
      if (importRecord) {
        await pool.query(
          `UPDATE bulk_imports SET total_files = $1, parsed = $2, matched = $3, status = 'completed', completed_at = NOW() WHERE import_id = $4`,
          [files.length, parsed, matched, importRecord.import_id],
        );
      }

      // Clean up the ZIP file
      fs.unlinkSync(req.file.path);

      // Build summary
      const totalEligible = results.reduce(
        (sum, r) =>
          sum +
          (r.job_matches
            ? r.job_matches.filter((m) => m.is_eligible).length
            : 0),
        0,
      );

      res.json({
        message: `Bulk upload complete. Processed ${parsed} CVs.`,
        import_id: importRecord?.import_id,
        summary: {
          total_files: files.length,
          parsed,
          total_eligible_matches: totalEligible,
          jobs_matched_against: activeJobs.length,
        },
        results,
      });
    } catch (error) {
      console.error("Bulk upload error:", error);

      // Clean up on failure
      if (fs.existsSync(extractDir)) {
        fs.rmSync(extractDir, { recursive: true, force: true });
      }
      if (req.file && fs.existsSync(req.file.path)) {
        fs.unlinkSync(req.file.path);
      }

      // Mark import as failed
      if (importRecord) {
        await pool.query(
          `UPDATE bulk_imports SET status = 'failed' WHERE import_id = $1`,
          [importRecord.import_id],
        );
      }

      res.status(500).json({
        error: { message: "Error processing bulk upload", status: 500 },
      });
    }
  },
);

module.exports = router;
