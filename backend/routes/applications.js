const express = require("express");
const router = express.Router();
const auth = require("../middleware/auth");
const pool = require("../config/database");
const { sendMatchNotification } = require("../utils/emailService");
const { getIO, getActiveUsers } = require("../socket");

// Status display labels and colors
const STATUS_CONFIG = {
  applied:     { label: "Applied",     color: "text-blue-600 bg-blue-50 border-blue-200", next: ["shortlisted", "rejected"] },
  shortlisted: { label: "Shortlisted", color: "text-yellow-600 bg-yellow-50 border-yellow-200", next: ["interviewed", "rejected"] },
  interviewed: { label: "Interviewed", color: "text-purple-600 bg-purple-50 border-purple-200", next: ["hired", "rejected"] },
  hired:       { label: "Hired",       color: "text-green-600 bg-green-50 border-green-200", next: [] },
  rejected:    { label: "Rejected",    color: "text-red-600 bg-red-50 border-red-200", next: [] },
};

// GET /api/applications/job/:jobId — Get all applications for a job with status
router.get("/job/:jobId", auth, async (req, res) => {
  try {
    const { id: user_id, user_type } = req.user;
    const { jobId } = req.params;

    if (user_type !== "organisation") {
      return res.status(403).json({
        error: { message: "Only organisations can view applications", status: 403 },
      });
    }

    // Verify job belongs to this org
    const jobQuery = "SELECT * FROM job_vacancies WHERE vacancy_id = $1 AND org_id = $2";
    const jobResult = await pool.query(jobQuery, [jobId, user_id]);
    if (jobResult.rows.length === 0) {
      return res.status(404).json({
        error: { message: "Job not found or access denied", status: 404 },
      });
    }

    const query = `
      SELECT a.application_id, a.user_id, a.status, a.applied_at, a.updated_at,
             u.name, u.email,
             mr.composite_score, mr.cosine_score, mr.missing_skills, mr.is_eligible
      FROM job_applications a
      JOIN users u ON a.user_id = u.user_id
      LEFT JOIN match_results mr ON a.user_id = mr.user_id AND a.vacancy_id = mr.vacancy_id
      WHERE a.vacancy_id = $1
      ORDER BY
        CASE a.status
          WHEN 'applied' THEN 1
          WHEN 'shortlisted' THEN 2
          WHEN 'interviewed' THEN 3
          WHEN 'hired' THEN 4
          WHEN 'rejected' THEN 5
        END,
        mr.composite_score DESC NULLS LAST
    `;

    const result = await pool.query(query, [jobId]);

    const applications = result.rows.map((app) => ({
      application_id: app.application_id,
      user_id: app.user_id,
      name: app.name,
      email: app.email,
      status: app.status,
      status_config: STATUS_CONFIG[app.status] || STATUS_CONFIG.applied,
      applied_at: app.applied_at,
      updated_at: app.updated_at,
      composite_score: app.composite_score,
      cosine_score: app.cosine_score,
      missing_skills: app.missing_skills || [],
      is_eligible: app.is_eligible,
    }));

    res.json({ applications, count: applications.length });
  } catch (error) {
    console.error("Error fetching applications:", error);
    res.status(500).json({
      error: { message: "Error fetching applications", status: 500 },
    });
  }
});

// PUT /api/applications/:id/status — Update application status
router.put("/:id/status", auth, async (req, res) => {
  try {
    const { id: user_id, user_type } = req.user;
    const { id } = req.params;
    const { status } = req.body;

    if (user_type !== "organisation") {
      return res.status(403).json({
        error: { message: "Only organisations can update application status", status: 403 },
      });
    }

    if (!status || !STATUS_CONFIG[status]) {
      return res.status(400).json({
        error: { message: "Invalid status. Must be: applied, shortlisted, interviewed, hired, or rejected", status: 400 },
      });
    }

    // Get the application with job and user info
    const appQuery = `
      SELECT a.*, j.title as job_title, j.org_id, o.company_name,
             u.name as user_name, u.email as user_email
      FROM job_applications a
      JOIN job_vacancies j ON a.vacancy_id = j.vacancy_id
      JOIN organisations o ON j.org_id = o.org_id
      JOIN users u ON a.user_id = u.user_id
      WHERE a.application_id = $1
    `;
    const appResult = await pool.query(appQuery, [id]);
    if (appResult.rows.length === 0) {
      return res.status(404).json({
        error: { message: "Application not found", status: 404 },
      });
    }

    const application = appResult.rows[0];

    // Verify org owns this job
    if (application.org_id !== user_id) {
      return res.status(403).json({
        error: { message: "Access denied", status: 403 },
      });
    }

    // Don't allow changing hired or rejected statuses
    if (application.status === "hired" || application.status === "rejected") {
      return res.status(400).json({
        error: { message: `Cannot change status from "${application.status}"`, status: 400 },
      });
    }

    // Update status
    const updateQuery = `
      UPDATE job_applications SET status = $1, updated_at = NOW()
      WHERE application_id = $2
      RETURNING application_id, status, updated_at
    `;
    const updateResult = await pool.query(updateQuery, [status, id]);

    // Send email notification about status change
    try {
      const statusLabel = STATUS_CONFIG[status]?.label || status;
      const subject = `Application ${statusLabel}: ${application.job_title} at ${application.company_name}`;

      await sendMatchNotification(
        application.user_email,
        application.user_name,
        application.job_title,
        application.company_name,
        0,
        [],
        { customSubject: subject, customMessage: `Your application status has been updated to: ${statusLabel}` }
      );
    } catch (emailErr) {
      console.error("Status change email error:", emailErr);
    }

    // WebSocket emit to the applicant
    try {
      const io = getIO();
      const activeUsers = getActiveUsers();
      const socketId = activeUsers.get(application.user_id.toString());
      if (socketId) {
        io.to(socketId).emit("status_changed", {
          application_id: id,
          job_title: application.job_title,
          company_name: application.company_name,
          old_status: application.status,
          new_status: status,
          status_config: STATUS_CONFIG[status],
        });
      }
    } catch (socketErr) {
      console.log("Socket not available for status update emit");
    }

    res.json({
      message: `Application status updated to "${status}"`,
      application: {
        application_id: updateResult.rows[0].application_id,
        status: updateResult.rows[0].status,
        status_config: STATUS_CONFIG[status],
        updated_at: updateResult.rows[0].updated_at,
      },
    });
  } catch (error) {
    console.error("Error updating application status:", error);
    res.status(500).json({
      error: { message: "Error updating application status", status: 500 },
    });
  }
});

module.exports = router;
