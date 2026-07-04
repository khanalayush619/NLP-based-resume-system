const express = require("express");
const router = express.Router();
const auth = require("../middleware/auth");
const pool = require("../config/database");
const axios = require("axios");

// POST /api/match/trigger — Trigger re-matching for a specific job
router.post("/trigger", auth, async (req, res) => {
  try {
    const { id: user_id, user_type } = req.user;

    if (user_type !== "organisation") {
      return res.status(403).json({
        error: {
          message: "Only organisations can trigger matching",
          status: 403,
        },
      });
    }

    const { vacancy_id } = req.body;

    if (!vacancy_id) {
      return res.status(400).json({
        error: { message: "Vacancy ID is required", status: 400 },
      });
    }

    const jobQuery = "SELECT * FROM job_vacancies WHERE vacancy_id = $1";
    const jobResult = await pool.query(jobQuery, [vacancy_id]);

    if (jobResult.rows.length === 0) {
      return res.status(404).json({
        error: { message: "Job vacancy not found", status: 404 },
      });
    }

    const job = jobResult.rows[0];

    // Get all CVs
    const cvsQuery = "SELECT * FROM cvs";
    const cvsResult = await pool.query(cvsQuery);
    const cvs = cvsResult.rows;

    const pythonServiceUrl =
      process.env.PYTHON_SERVICE_URL || "http://localhost:8000";
    let matchCount = 0;

    for (const cv of cvs) {
      let matchResult;
      try {
        const matchResponse = await axios.post(
          `${pythonServiceUrl}/api/match`,
          {
            cv_text: cv.extracted_text,
            skills: cv.skill_entities,
            job_description: job.description,
            required_skills: job.required_skills || [],
            weights: {
              skills: job.weight_skills || 0.25,
              projects: job.weight_projects || 0.4,
              experience: job.weight_experience || 0.2,
              education: job.weight_education || 0.15,
              skillmatch: job.weight_skillmatch || 0.6,
              sections: job.weight_sections || 0.4,
            }
          },
        );

        matchResult = matchResponse.data;
      } catch (matchErr) {
        console.warn("Python matching offline. Running local matching fallback for trigger:", matchErr.message);
        const nlpFallback = require("../utils/nlpFallback");
        
        const w_skills = job.weight_skills || 0.25;
        const w_projects = job.weight_projects || 0.4;
        const w_experience = job.weight_experience || 0.2;
        const w_education = job.weight_education || 0.15;
        const w_sections = job.weight_sections || 0.4;
        const w_skillmatch = job.weight_skillmatch || 0.6;

        const sections = nlpFallback.extractSections(cv.extracted_text);

        const skills_sim = nlpFallback.cosineSimilarity(sections.skills, job.description);
        const projects_sim = nlpFallback.cosineSimilarity(sections.projects, job.description);
        const exp_sim = nlpFallback.cosineSimilarity(sections.experience, job.description);
        const education_sim = nlpFallback.cosineSimilarity(sections.education, job.description);
        const summary_sim = nlpFallback.cosineSimilarity(sections.summary, job.description);
        const full_sim = nlpFallback.cosineSimilarity(cv.extracted_text, job.description);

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

        const cv_skills_lower = (cv.skill_entities || []).map(s => s.toLowerCase());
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

        // Check if match already exists
        const existingMatchQuery = `
          SELECT * FROM match_results
          WHERE user_id = $1 AND vacancy_id = $2
        `;
        const existingMatch = await pool.query(existingMatchQuery, [
          cv.user_id,
          vacancy_id,
        ]);

        if (existingMatch.rows.length === 0) {
          // Insert new match result
          const matchQuery = `
            INSERT INTO match_results (user_id, vacancy_id, cosine_score, composite_score, missing_skills, is_eligible, created_at)
            VALUES ($1, $2, $3, $4, $5, $6, NOW())
            RETURNING match_id
          `;

          await pool.query(matchQuery, [
            cv.user_id,
            vacancy_id,
            matchResult.cosine_similarity,
            matchResult.final_score,
            matchResult.missing_skills || [],
            matchResult.is_eligible,
          ]);
          matchCount++;
        }
      } catch (matchError) {
        console.error("Error matching CV:", matchError);
      }
    }

    res.json({
      message: "Matching completed",
      matches_created: matchCount,
    });
  } catch (error) {
    console.error("Match trigger error:", error);
    res.status(500).json({
      error: { message: "Error triggering matching", status: 500 },
    });
  }
});

// GET /api/match/candidates/:jobId — Get ranked candidates for a job
router.get("/candidates/:jobId", auth, async (req, res) => {
  try {
    const { id: user_id, user_type } = req.user;
    const { jobId } = req.params;

    if (user_type !== "organisation") {
      return res.status(403).json({
        error: {
          message: "Only organisations can view candidates",
          status: 403,
        },
      });
    }

    const jobQuery =
      "SELECT * FROM job_vacancies WHERE vacancy_id = $1 AND org_id = $2";
    const jobResult = await pool.query(jobQuery, [jobId, user_id]);

    if (jobResult.rows.length === 0) {
      return res.status(404).json({
        error: {
          message: "Job vacancy not found or access denied",
          status: 404,
        },
      });
    }

    const matchQuery = `
      SELECT mr.*, u.name, u.email, c.extracted_text, c.skill_entities
      FROM match_results mr
      JOIN users u ON mr.user_id = u.user_id
      LEFT JOIN cvs c ON u.user_id = c.user_id
      WHERE mr.vacancy_id = $1
      ORDER BY mr.composite_score DESC
    `;

    const matchResult = await pool.query(matchQuery, [jobId]);
    const nlpFallback = require("../utils/nlpFallback");
    const candidates = matchResult.rows.map((match) => {
      const meta = nlpFallback.extractCVMetadata(match.extracted_text);
      return {
        match_id: match.match_id,
        user_id: match.user_id,
        name: match.name,
        email: match.email,
        cosine_score: match.cosine_score,
        composite_score: match.composite_score,
        missing_skills: match.missing_skills || [],
        is_eligible: match.is_eligible,
        created_at: match.created_at,
        skills: match.skill_entities || [],
        experience_years: meta.experience_years,
        education_level: meta.education_level,
        location: meta.location
      };
    });

    res.json({
      job_id: jobId,
      candidates,
      count: candidates.length,
    });
  } catch (error) {
    console.error("Error fetching candidates:", error);
    res.status(500).json({
      error: { message: "Error fetching candidates", status: 500 },
    });
  }
});

// GET /api/match/user — Get current user's match results
router.get("/user", auth, async (req, res) => {
  try {
    const { id: user_id } = req.user;

    const result = await pool.query(
      `SELECT m.*, j.title, j.employment_type, o.company_name
       FROM match_results m
       JOIN job_vacancies j ON m.vacancy_id = j.vacancy_id
       JOIN organisations o ON j.org_id = o.org_id
       WHERE m.user_id = $1
       ORDER BY m.composite_score DESC`,
      [user_id],
    );

    res.json({
      matches: result.rows,
      count: result.rows.length,
    });
  } catch (error) {
    console.error("Error fetching matches:", error);
    res.status(500).json({
      error: { message: "Error fetching matches", status: 500 },
    });
  }
});

// GET /api/match/bulk-candidates/:orgId — Get all bulk-imported candidates for an org's jobs
router.get("/bulk-candidates/:orgId", auth, async (req, res) => {
  try {
    const { id: user_id, user_type } = req.user;
    const { orgId } = req.params;

    if (user_type !== "organisation" || user_id !== orgId) {
      return res.status(403).json({
        error: { message: "Access denied", status: 403 },
      });
    }

    // Get all bulk CVs for this org (user_id starts with orgId_bulk_)
    const bulkPrefix = `${orgId}_bulk_%`;
    const query = `
      SELECT c.cv_id, c.user_id as temp_user_id, c.file_path, c.skill_entities, c.uploaded_at, c.extracted_text,
             j.title as job_title, j.vacancy_id,
             mr.match_id, mr.composite_score, mr.cosine_score, mr.missing_skills, mr.is_eligible,
             o.company_name
      FROM cvs c
      JOIN match_results mr ON c.user_id = mr.user_id
      JOIN job_vacancies j ON mr.vacancy_id = j.vacancy_id
      JOIN organisations o ON j.org_id = o.org_id
      WHERE c.source = 'bulk' AND c.user_id LIKE $1 AND j.org_id = $2
      ORDER BY mr.composite_score DESC
    `;

    const result = await pool.query(query, [bulkPrefix, orgId]);
    const nlpFallback = require("../utils/nlpFallback");

    const candidates = result.rows.map((row) => {
      const meta = nlpFallback.extractCVMetadata(row.extracted_text);
      return {
        cv_id: row.cv_id,
        temp_user_id: row.temp_user_id,
        file_path: row.file_path,
        skills: row.skill_entities || [],
        job_title: row.job_title,
        vacancy_id: row.vacancy_id,
        match_id: row.match_id,
        composite_score: row.composite_score,
        cosine_score: row.cosine_score,
        missing_skills: row.missing_skills || [],
        is_eligible: row.is_eligible,
        company_name: row.company_name,
        experience_years: meta.experience_years,
        education_level: meta.education_level,
        location: meta.location,
        cv_name: row.file_path
          ? row.file_path
              .split(/[\\/]/)
              .pop()
              .replace(/\.\w+$/, "")
          : "Unknown"
      };
    });

    res.json({ candidates, count: candidates.length });
  } catch (error) {
    console.error("Error fetching bulk candidates:", error);
    res.status(500).json({
      error: { message: "Error fetching bulk candidates", status: 500 },
    });
  }
});

module.exports = router;
