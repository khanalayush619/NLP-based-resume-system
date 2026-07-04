require("dotenv").config();
const express = require("express");
const http = require("http");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const { initializeSocket } = require("./socket");

const app = express();
const server = http.createServer(app);

// Initialize Socket.io
initializeSocket(server);

// Security middleware
app.use(helmet());
app.use(cors());

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // limit each IP to 100 requests per windowMs
});
app.use(limiter);

// Body parsing middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve uploaded files for CV download
app.use("/uploads", express.static("uploads"));

// Health check endpoint
app.get("/health", (req, res) => {
  res.json({
    status: "healthy",
    service: "ResumeMatch AI Backend",
    version: "1.0.0",
    timestamp: new Date().toISOString(),
  });
});

// Routes
app.use("/api/auth", require("./routes/auth"));
app.use("/api/cv", require("./routes/cv"));
app.use("/api/jobs", require("./routes/jobs"));
app.use("/api/match", require("./routes/match"));
app.use("/api/recommendations", require("./routes/recommendations"));
app.use("/api/cv", require("./routes/bulkCv"));
app.use("/api/applications", require("./routes/applications"));
app.use("/api/llm", require("./routes/llm"));
app.use("/api/users", require("./routes/users"));

// Error handling middleware
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(err.status || 500).json({
    error: {
      message: err.message || "Internal Server Error",
      status: err.status || 500,
    },
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    error: {
      message: "Route not found",
      status: 404,
    },
  });
});

const PORT = process.env.PORT || 3000;

server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);

  // Run database migrations in background
  const pool = require("./config/database");
  (async () => {
    try {
      // Ensure all tables exist (for shared Supabase that may not have run schema.sql)
      await pool.query(`
        CREATE TABLE IF NOT EXISTS job_applications (
          application_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID REFERENCES users(user_id) ON DELETE CASCADE,
          vacancy_id UUID REFERENCES job_vacancies(vacancy_id) ON DELETE CASCADE,
          status VARCHAR(20) DEFAULT 'applied',
          applied_at TIMESTAMP DEFAULT NOW(),
          updated_at TIMESTAMP DEFAULT NOW(),
          UNIQUE(user_id, vacancy_id)
        )
      `);
      console.log("Migration: ensured job_applications table");

      await pool.query(`
        CREATE TABLE IF NOT EXISTS notifications (
          notif_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          match_id UUID REFERENCES match_results(match_id),
          recipient_email VARCHAR(150),
          status VARCHAR(20) DEFAULT 'pending',
          sent_at TIMESTAMP
        )
      `);
      console.log("Migration: ensured notifications table");

      // Add preferred_career column to users table (if not exists)
      await pool.query(`
        ALTER TABLE users
        ADD COLUMN IF NOT EXISTS preferred_career VARCHAR(100)
      `);
      console.log("Migration: added preferred_career column");

      // Add sub_role column to users table (if not exists)
      try {
        await pool.query(`
          ALTER TABLE users
          ADD COLUMN IF NOT EXISTS sub_role VARCHAR(100)
        `);
        console.log("Migration: added sub_role column");
      } catch (err) {
        console.log("Migration note (sub_role):", err.message);
      }
    } catch (err) {
      console.log("Migration note:", err.message);
    }
  })();
});

module.exports = app;
