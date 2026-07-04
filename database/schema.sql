-- Users (job seekers)
CREATE TABLE IF NOT EXISTS users (
  user_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        VARCHAR(100) NOT NULL,
  email       VARCHAR(150) UNIQUE NOT NULL,
  password    VARCHAR(255) NOT NULL,
  email_verified BOOLEAN DEFAULT FALSE,
  created_at  TIMESTAMP DEFAULT NOW()
);

-- Organisations
CREATE TABLE IF NOT EXISTS organisations (
  org_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_name VARCHAR(150) NOT NULL,
  email        VARCHAR(150) UNIQUE NOT NULL,
  password     VARCHAR(255) NOT NULL,
  industry     VARCHAR(100),
  email_verified BOOLEAN DEFAULT FALSE,
  created_at   TIMESTAMP DEFAULT NOW()
);

-- CVs uploaded by users or bulk-imported by organisations
CREATE TABLE IF NOT EXISTS cvs (
  cv_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        UUID UNIQUE REFERENCES users(user_id) ON DELETE CASCADE,
  file_path      VARCHAR(255),
  extracted_text TEXT,
  skill_entities TEXT[],
  source         VARCHAR(20) DEFAULT 'user',  -- 'user' or 'bulk'
  uploaded_at    TIMESTAMP DEFAULT NOW()
);

-- Job vacancies posted by organisations
CREATE TABLE IF NOT EXISTS job_vacancies (
  vacancy_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id            UUID REFERENCES organisations(org_id) ON DELETE CASCADE,
  title             VARCHAR(150) NOT NULL,
  description       TEXT NOT NULL,
  required_skills   TEXT[],
  experience_level   VARCHAR(50),
  employment_type    VARCHAR(50),
  deadline          DATE,
  weight_skills     FLOAT DEFAULT 0.25,
  weight_experience  FLOAT DEFAULT 0.20,
  weight_projects   FLOAT DEFAULT 0.40,
  weight_education  FLOAT DEFAULT 0.15,
  weight_skillmatch FLOAT DEFAULT 0.60,
  weight_sections   FLOAT DEFAULT 0.40,
  created_at        TIMESTAMP DEFAULT NOW()
);

-- Job applications (tracks who applied to what)
CREATE TABLE IF NOT EXISTS job_applications (
  application_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        UUID REFERENCES users(user_id) ON DELETE CASCADE,
  vacancy_id     UUID REFERENCES job_vacancies(vacancy_id) ON DELETE CASCADE,
  status         VARCHAR(20) DEFAULT 'applied', -- applied, shortlisted, interviewed, rejected, hired
  applied_at     TIMESTAMP DEFAULT NOW(),
  updated_at     TIMESTAMP DEFAULT NOW(),
  UNIQUE(user_id, vacancy_id)
);

-- NLP match results (linked to applications)
CREATE TABLE IF NOT EXISTS match_results (
  match_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID REFERENCES users(user_id),
  vacancy_id      UUID REFERENCES job_vacancies(vacancy_id),
  application_id  UUID REFERENCES job_applications(application_id) ON DELETE SET NULL,
  cosine_score    FLOAT,
  composite_score FLOAT,
  missing_skills  TEXT[],
  is_eligible     BOOLEAN DEFAULT FALSE,
  created_at      TIMESTAMP DEFAULT NOW(),
  UNIQUE(user_id, vacancy_id)
);

-- Skill recommendations for job seekers
CREATE TABLE IF NOT EXISTS recommendations (
  rec_id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID REFERENCES users(user_id),
  skill_name  VARCHAR(100),
  gap_frequency INT DEFAULT 1,
  created_at  TIMESTAMP DEFAULT NOW()
);

-- Email notifications sent
CREATE TABLE IF NOT EXISTS notifications (
  notif_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id        UUID REFERENCES match_results(match_id),
  recipient_email VARCHAR(150),
  status          VARCHAR(20) DEFAULT 'pending',
  sent_at         TIMESTAMP
);

-- Bulk import tracking (which org uploaded what ZIP)
CREATE TABLE IF NOT EXISTS bulk_imports (
  import_id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      UUID REFERENCES organisations(org_id) ON DELETE CASCADE,
  file_name   VARCHAR(255),
  total_files INT DEFAULT 0,
  parsed      INT DEFAULT 0,
  matched     INT DEFAULT 0,
  status      VARCHAR(20) DEFAULT 'processing', -- processing, completed, failed
  created_at  TIMESTAMP DEFAULT NOW(),
  completed_at TIMESTAMP
);
