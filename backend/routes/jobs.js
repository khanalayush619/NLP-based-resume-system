const express = require("express");
const router = express.Router();
const auth = require("../middleware/auth");
const pool = require("../config/database");
const axios = require("axios");
const { sendMatchNotification } = require("../utils/emailService");
const { getIO, getActiveUsers } = require("../socket");

// POST /api/jobs — Post a new job (no auto-matching, candidates must apply)
router.post("/", auth, async (req, res) => {
  try {
    const { id: org_id, user_type } = req.user;

    if (user_type !== "organisation") {
      return res.status(403).json({
        error: { message: "Only organisations can post jobs", status: 403 },
      });
    }

    const {
      title,
      description,
      experience_level,
      employment_type,
      deadline,
      weights,
    } = req.body;

    if (!title || !description) {
      return res.status(400).json({
        error: { message: "Title and description are required", status: 400 },
      });
    }

    const pythonServiceUrl =
      process.env.PYTHON_SERVICE_URL || "http://localhost:8000";
    let parsedData;
    try {
      const response = await axios.post(`${pythonServiceUrl}/api/parse/job`, {
        title,
        company_name: req.user.name,
        description,
      });
      parsedData = response.data;
    } catch (parseError) {
      console.warn("Python NLP service offline. Parsing job locally:", parseError.message);
      const nlpFallback = require("../utils/nlpFallback");
      const fullText = description + " " + title;
      const skills = nlpFallback.extractSkills(fullText);
      parsedData = {
        required_skills: skills,
        experience_level: "Entry Level",
        cleaned_text: fullText.toLowerCase(),
      };
    }

    // Custom recruiter weights (defaults match NLP service defaults)
    const w = weights || {};

    const query = `
      INSERT INTO job_vacancies (org_id, title, description, required_skills, experience_level, employment_type, deadline,
        weight_skills, weight_projects, weight_experience, weight_education, weight_skillmatch, weight_sections)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
      RETURNING vacancy_id, org_id, title, description, required_skills, experience_level, employment_type, deadline,
        weight_skills, weight_projects, weight_experience, weight_education, weight_skillmatch, weight_sections, created_at
    `;

    const result = await pool.query(query, [
      org_id,
      title,
      description,
      parsedData.required_skills,
      experience_level || parsedData.experience_level,
      employment_type,
      deadline,
      w.skills || 0.25,
      w.projects || 0.4,
      w.experience || 0.2,
      w.education || 0.15,
      w.skillmatch || 0.6,
      w.sections || 0.4,
    ]);

    const job = result.rows[0];

    res.status(201).json({
      message: "Job posted successfully. Candidates must apply to be matched.",
      job: {
        vacancy_id: job.vacancy_id,
        org_id: job.org_id,
        title: job.title,
        description: job.description,
        required_skills: parsedData.required_skills,
        experience_level: job.experience_level,
        employment_type: job.employment_type,
        deadline: job.deadline,
        weights: {
          skills: job.weight_skills,
          projects: job.weight_projects,
          experience: job.weight_experience,
          education: job.weight_education,
          skillmatch: job.weight_skillmatch,
          sections: job.weight_sections,
        },
        created_at: job.created_at,
      },
    });
  } catch (error) {
    console.error("Job posting error:", error);
    res.status(500).json({
      error: { message: "Error posting job", status: 500 },
    });
  }
});

// POST /api/jobs/:jobId/apply — Apply to a job (on-demand matching)
router.post("/:jobId/apply", auth, async (req, res) => {
  try {
    const { id: user_id, user_type } = req.user;

    if (user_type !== "user") {
      return res.status(403).json({
        error: { message: "Only job seekers can apply to jobs", status: 403 },
      });
    }

    const { jobId } = req.params;

    // Check if job exists
    const jobQuery = "SELECT * FROM job_vacancies WHERE vacancy_id = $1";
    const jobResult = await pool.query(jobQuery, [jobId]);
    if (jobResult.rows.length === 0) {
      return res.status(404).json({
        error: { message: "Job not found", status: 404 },
      });
    }
    const job = jobResult.rows[0];

    // Check if user already applied (via job_applications, not match_results)
    const existingAppQuery = `
      SELECT * FROM job_applications
      WHERE user_id = $1 AND vacancy_id = $2
    `;
    const existingApp = await pool.query(existingAppQuery, [user_id, jobId]);
    if (existingApp.rows.length > 0) {
      return res.status(400).json({
        error: { message: "You have already applied to this job", status: 400 },
      });
    }

    // Check if user has uploaded a CV
    const cvQuery = "SELECT * FROM cvs WHERE user_id = $1";
    const cvResult = await pool.query(cvQuery, [user_id]);
    if (cvResult.rows.length === 0) {
      return res.status(400).json({
        error: { message: "Please upload a CV before applying", status: 400 },
      });
    }
    const cv = cvResult.rows[0];

    // Create application record
    const appQuery = `
      INSERT INTO job_applications (user_id, vacancy_id, status)
      VALUES ($1, $2, 'applied')
      RETURNING application_id
    `;
    const appResult = await pool.query(appQuery, [user_id, jobId]);
    const applicationId = appResult.rows[0].application_id;

    // Get company info
    const orgQuery = "SELECT company_name FROM organisations WHERE org_id = $1";
    const orgResult = await pool.query(orgQuery, [job.org_id]);
    const companyName = orgResult.rows[0]?.company_name || "Company";

    // Call NLP matching service with recruiter's custom weights (with local JS fallback if offline)
    const pythonServiceUrl =
      process.env.PYTHON_SERVICE_URL || "http://localhost:8000";
    let matchResult;
    try {
      const matchResponse = await axios.post(`${pythonServiceUrl}/api/match`, {
        cv_text: cv.extracted_text,
        skills: cv.skill_entities || [],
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
      });
      matchResult = matchResponse.data;
    } catch (matchErr) {
      console.warn("Python matching offline. Running local matching fallback for application:", matchErr.message);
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

    // Save or update match result with application_id
    const matchQuery = `
      INSERT INTO match_results (user_id, vacancy_id, application_id, cosine_score, composite_score, missing_skills, is_eligible, created_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
      ON CONFLICT (user_id, vacancy_id)
      DO UPDATE SET
        application_id = EXCLUDED.application_id,
        cosine_score = EXCLUDED.cosine_score,
        composite_score = EXCLUDED.composite_score,
        missing_skills = EXCLUDED.missing_skills,
        is_eligible = EXCLUDED.is_eligible,
        created_at = NOW()
      RETURNING match_id
    `;
    const savedMatch = await pool.query(matchQuery, [
      user_id,
      jobId,
      applicationId,
      matchResult.cosine_similarity,
      matchResult.final_score,
      matchResult.missing_skills,
      matchResult.is_eligible,
    ]);

    // Send email if eligible
    if (matchResult.is_eligible) {
      try {
        const userResult = await pool.query(
          "SELECT name, email FROM users WHERE user_id = $1",
          [user_id],
        );
        const user = userResult.rows[0];
        if (user) {
          await sendMatchNotification(
            user.email,
            user.name,
            job.title,
            companyName,
            matchResult.final_score,
            matchResult.missing_skills || [],
          );

          await pool.query(
            `INSERT INTO notifications (match_id, recipient_email, status, sent_at)
             VALUES ($1, $2, 'sent', NOW())`,
            [savedMatch.rows[0].match_id, user.email],
          );
        }
      } catch (emailError) {
        console.error("Email error:", emailError);
      }
    }

    // Emit WebSocket event to the applicant
    const io = getIO();
    const activeUsers = getActiveUsers();
    const applicantSocketId = activeUsers.get(user_id.toString());
    if (applicantSocketId) {
      io.to(applicantSocketId).emit("new_match", {
        applicationId: applicationId,
        jobTitle: job.title,
        companyName: companyName,
        score: matchResult.final_score,
        isEligible: matchResult.is_eligible,
        missingSkills: matchResult.missing_skills || [],
      });
    }

    // Emit WebSocket event to the organisation that owns the job
    const orgSocketId = activeUsers.get(job.org_id.toString());
    if (orgSocketId) {
      io.to(orgSocketId).emit("new_application", {
        applicationId: applicationId,
        jobTitle: job.title,
        score: matchResult.final_score,
        isEligible: matchResult.is_eligible,
      });
    }

    res.status(201).json({
      message: "Application submitted successfully",
      match: {
        match_id: savedMatch.rows[0].match_id,
        score: matchResult.final_score,
        is_eligible: matchResult.is_eligible,
        missing_skills: matchResult.missing_skills || [],
      },
    });
  } catch (error) {
    console.error("========== APPLICATION ERROR ==========");
    console.error("Message:", error.message);
    console.error("Stack:", error.stack);
    if (error.response) {
      console.error("Response status:", error.response.status);
      console.error("Response data:", error.response.data);
    }
    console.error("======================================");
    res.status(500).json({
      error: {
        message: error.message || "Error submitting application",
        status: 500,
        detail: error.response?.data || null,
      },
    });
  }
});

// GET /api/jobs — List all jobs
router.get("/", async (req, res) => {
  try {
    const query = `
      SELECT j.*, o.company_name
      FROM job_vacancies j
      JOIN organisations o ON j.org_id = o.org_id
      ORDER BY j.created_at DESC
    `;

    const result = await pool.query(query);
    const jobs = result.rows.map((job) => ({
      vacancy_id: job.vacancy_id,
      org_id: job.org_id,
      company_name: job.company_name,
      title: job.title,
      description: job.description,
      required_skills: job.required_skills || [],
      experience_level: job.experience_level,
      employment_type: job.employment_type,
      deadline: job.deadline,
      created_at: job.created_at,
    }));

    res.json({
      jobs,
      count: jobs.length,
    });
  } catch (error) {
    console.error("Error fetching jobs:", error);
    res.status(500).json({
      error: { message: "Error fetching jobs", status: 500 },
    });
  }
});

module.exports = router;
