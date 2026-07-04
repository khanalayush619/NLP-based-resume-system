# AI Guide — ResumeMatch AI

**NLP-Based Resume Screening & Job Recommendation System**

Pokhara University | Bachelor of Computer Engineering | May 2026

---

## Quick Context

This is a **full-stack web app** that uses NLP to parse resumes, match them against job descriptions, and deliver ranked candidate lists with skill gap analysis. Three services run simultaneously: React frontend (5173), Node.js backend (3000), Python NLP service (8000). Database is cloud-hosted on Supabase (PostgreSQL).

**Team:** Ayush Khanal (FE+DB), Nischal Bhandari (BE), Aaditya Baral (NLP/ML), Samyog Sapkota (DevOps+Testing)

**Repository:** https://github.com/khanalayush619/NLP-based-resume-system

---

## What This Project Is (One-Liner)

A resume screening system where **job seekers upload CVs → click "Apply" on jobs → NLP analyzes the match → organisations see ranked candidates with skill gaps → email + WebSocket notifications fire for ≥65% matches**. Additionally, AI generates personalized career roadmaps based on user's preferred career and CV analysis.

---

## Repository Structure

```
NLP-based-resume-system/
  frontend/                  # React 19 + Vite 8 + Tailwind CSS 4
    src/
      pages/                 # Login, Register, JobSeekerDashboard,
                             # OrganisationDashboard, CVUpload, PostJob,
                             # BulkCVUpload, Profile
      components/            # ProtectedRoute, Skeleton
      context/               # AuthContext (JWT + WebSocket state)
      api/                   # Axios client with JWT interceptor
      socket.js              # Socket.io client (port 3000)
  backend/                   # Node.js + Express.js REST API
    routes/                  # auth.js, cv.js, jobs.js, match.js,
                             # applications.js, recommendations.js,
                             # llm.js, bulkCv.js, users.js
    middleware/auth.js       # JWT verification
    config/database.js       # Supabase PostgreSQL pool
    utils/emailService.js    # Nodemailer (Gmail SMTP)
    socket.js                # Socket.io server (active user tracking)
    server.js                # Entry point (route registration, middleware)
  nlp-service/               # Python FastAPI microservice
    main.py                  # /api/parse/cv, /api/parse/job, /api/match, /health
    match.py                 # Alternative TF-IDF matching module
    train_model.py           # SVM + TF-IDF training script
    recommendations.py       # Skill frequency data + recommendations
    model.pkl                # Trained LinearSVC (24 categories)
    vectorizer.pkl           # TF-IDF vectorizer (15000 features)
    label_encoder.pkl        # Label encoder for 24 job categories
    data/Resume.csv          # Kaggle dataset (962 resumes)
  database/
    schema.sql               # 10 tables (users, organisations, cvs, job_vacancies,
                             # job_applications, match_results, recommendations,
                             # notifications, bulk_imports)
    seed.sql                 # Test data
    helpers.js               # DB utility functions
```

---

## Key Architecture Decisions

1. **Three microservices** — Frontend (React+Vite), Backend (Express), NLP (FastAPI). Communication: FE↔BE via REST+WebSocket, BE↔NLP via REST, BE↔DB via SQL.

2. **Apply-to-analyze flow** — Users upload CV (just stored, no matching). Matching only runs when user clicks "Apply Now" on a specific job. This avoids the old problem of analyzing ALL users for every job.

3. **Hybrid scoring** — `composite_score = 0.40 × section_similarity + 0.60 × skill_overlap`. Section similarity uses sentence-transformers (semantic). Skill overlap is objective (matched_skills / required_skills).

4. **Custom recruiter weights** — Each job stores weight_skills, weight_projects, weight_experience, weight_education, weight_skillmatch, weight_sections. These are passed to the NLP service at match time.

5. **LLM-enhanced insights** — Groq (Llama 3.3 70B) generates plain-English match explanations and career advice. Falls back to rule-based explanations if Groq is unavailable.

6. **AI Career Roadmap** — Users set a preferred career (from 23 SVM categories) in their profile. Groq analyzes their CV against that career and generates a personalized learning roadmap with match analysis, short/medium/long-term steps, milestones, and learning resources.

7. **Premium flat-solid UI** — No gradients. Consistent indigo (#4f46e5) and slate (#1e293b) color palette across all pages. Glass-morphism navbar with backdrop blur, flat button styles, and subtle hover transitions.

---

## Database Schema (10 tables)

| Table | Key Columns | Notes |
|-------|------------|-------|
| `users` | user_id (UUID PK), name, email, password, **preferred_career** | Job seekers. preferred_career stores 1 of 23 categories |
| `organisations` | org_id (UUID PK), company_name, email, password, industry | Employers |
| `cvs` | cv_id, user_id (FK UNIQUE), file_path, extracted_text, skill_entities[], source | source='user' or 'bulk'. One CV per user. |
| `job_vacancies` | vacancy_id (UUID PK), org_id (FK), title, description, required_skills[], weight_* | 6 weight columns for recruiter customization |
| `job_applications` | application_id (UUID PK), user_id (FK), vacancy_id (FK), status, applied_at, updated_at | status: applied/shortlisted/interviewed/hired/rejected. UNIQUE(user_id, vacancy_id) |
| `match_results` | match_id, user_id, vacancy_id, application_id (FK), cosine_score, composite_score, missing_skills[], is_eligible | UNIQUE(user_id, vacancy_id) |
| `recommendations` | rec_id, user_id, skill_name, gap_frequency | Tracks missing skills frequency |
| `notifications` | notif_id, match_id (FK), recipient_email, status, sent_at | Email notification log |
| `bulk_imports` | import_id, org_id, total_files, parsed, matched, status | Bulk ZIP upload tracking |

---

## API Endpoints

### Backend (Express on port 3000)

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | `/api/auth/register` | No | Register user or org |
| POST | `/api/auth/login` | No | Login, returns JWT |
| POST | `/api/cv/upload` | user | Upload CV (multipart), no auto-matching |
| POST | `/api/cv/bulk-upload` | org | Bulk CV ZIP upload + match |
| POST | `/api/jobs` | org | Post a job (with recruiter weights) |
| POST | `/api/jobs/:jobId/apply` | user | Apply → triggers NLP matching |
| GET | `/api/jobs` | Public | List all jobs |
| GET | `/api/match/user` | user | User's match results |
| GET | `/api/match/candidates/:jobId` | org | Ranked candidates for a job |
| GET | `/api/match/bulk-candidates/:orgId` | org | Bulk-imported candidates |
| POST | `/api/match/trigger` | org | Re-match all CVs against a job |
| GET | `/api/applications/job/:jobId` | org | Applications with status |
| PUT | `/api/applications/:id/status` | org | Update application status (shortlist/interview/hire/reject) |
| GET | `/api/recommendations/:userId` | user | Career tips + missing skills |
| GET | `/api/recommendations/export/:jobId` | org | CSV export of eligible candidates |
| GET | `/api/llm/explain-match/:matchId` | user | AI explanation of a match result |
| GET | `/api/llm/enhanced-parse` | user | LLM-based CV skill extraction |
| GET | `/api/llm/enhanced-match` | user | LLM-based resume-JD matching |
| **GET** | **`/api/llm/careers`** | **user** | **List 23 career categories + sub-roles** |
| **POST** | **`/api/llm/career-roadmap`** | **user** | **Generate AI career roadmap from CV analysis** |
| GET | `/api/llm/status` | Public | Groq health check |
| GET | `/api/users/:id/profile` | Any | Get user/org profile with CV data |
| PUT | `/api/users/profile` | Any | Update own profile (name, password, preferred_career) |
| GET | `/health` | Public | Backend health check |

### NLP Service (FastAPI on port 8000)

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/health` | Health check (model status) |
| POST | `/api/parse/cv` | Parse CV → skills, category, sections |
| POST | `/api/parse/job` | Parse JD → required skills, experience |
| POST | `/api/match` | CV + JD → match scores with custom weights |

---

## Matching Algorithm

```python
# Section similarity (semantic via sentence-transformers)
section_score = w_skills * sim(skills_section, JD)
              + w_projects * sim(projects_section, JD)
              + w_experience * sim(experience_section, JD)
              + w_education * sim(education_section, JD)
              + (1 - sum_weights) * sim(summary_section, JD)

# Skill overlap (objective)
skill_overlap = matched_skills / len(required_skills)
               # defaults to 1.0 if no required_skills

# Composite
composite_score = w_sections * section_score
                + w_skillmatch * skill_overlap

# Threshold
is_eligible = composite_score >= 0.65
```

**Default weights:** skills=0.25, projects=0.40, experience=0.20, education=0.15, sections=0.40, skillmatch=0.60.

**Fallback:** If section_score < 0.01 (sections not detected), use full-text cosine similarity.

---

## NLP Pipeline (CV Upload Flow)

1. **File received** (`.pdf` → pdfplumber, `.docx` → python-docx)
2. **Clean text** — spaCy lemmatization, stop word removal, URL/special char removal
3. **Extract skills** — Dictionary match against 80+ predefined tech skills
4. **NER** — spaCy extracts PERSON, ORG, GPE, DATE entities
5. **Classify resume** — TF-IDF → LinearSVC → 1 of 24 job categories (~73% accuracy, 962 training samples, 15000 TF-IDF features)
6. **Extract sections** — Rule-based heading matching (skills, projects, experience, education, summary)
7. **Store in DB** — Save CV text, skills, and file path to `cvs` table
8. **No auto-matching** — User must click "Apply Now" on a specific job to trigger matching

---

## AI Career Roadmap (New Feature)

### How It Works

1. **Set Preferred Career**: User selects a career from 23 categories (matching SVM model) via Profile page → `PUT /users/profile` saves `preferred_career` to `users` table
2. **Generate Roadmap**: User clicks "🧭 AI Career Roadmap" tab → `POST /api/llm/career-roadmap` sends `{ preferred_career, sub_role? }` to backend
3. **Groq Analysis**: Backend fetches CV text + skills from DB, sends structured prompt to Groq Llama 3 70B
4. **Structured Response**: Groq returns JSON with:
   - `match_analysis`: overall_match (0-100), strengths[], gaps[]
   - `roadmap`: short-term (2-4 weeks), medium-term (1-3 months), long-term (6-12 months) items with priority
   - `milestones`: numbered progress milestones
   - `learning_resources`: courses, books, platforms

### 23 Career Categories

ACCOUNTANT, ADVOCATE, AGRICULTURE, APPAREL, ARTS, AUTOMOBILE, AVIATION, BANKING, BPO, BUSINESS-DEVELOPMENT, CHEF, CONSTRUCTION, CONSULTANT, DESIGNER, DIGITAL-MEDIA, ENGINEERING, FINANCE, FITNESS, HEALTHCARE, HR, INFORMATION-TECHNOLOGY, PUBLIC-RELATIONS, SALES, TEACHER

### Sub-Roles

Each category has 6-12 specializations. E.g., IT → Software Engineer, Data Scientist, DevOps Engineer, Cloud Architect, Cybersecurity Analyst, Database Administrator, Network Engineer, AI/ML Engineer, QA Tester, IT Project Manager, Systems Administrator, Blockchain Developer.

---

## Current Status

### COMPLETED (33 features — ~97%):

**Authentication & Security:**
- [x] User registration (job seeker + organisation with role selection)
- [x] Login with JWT (bcrypt password hashing, 24h expiry)
- [x] Protected routes based on user role (ProtectedRoute component)
- [x] Security middleware (helmet, rate limiting, CORS)
- [x] JWT auth middleware (Bearer token verification)

**CV & NLP:**
- [x] CV upload with NLP parsing (PDF/DOCX support, 5MB limit)
- [x] Section extraction (skills, projects, experience, education, summary)
- [x] SVM resume classifier (24 categories, 73% accuracy)
- [x] spaCy NER extraction (PERSON, ORG, GPE, DATE)
- [x] Dictionary-based skill extraction (80+ predefined skills)
- [x] Sentence Transformer semantic matching (all-MiniLM-L6-v2, 384-dim)

**Job Management:**
- [x] Job posting with NLP-parsed required skills
- [x] Custom recruiter weights (6 adjustable weight parameters)
- [x] Apply-to-analyze matching (on-demand, not auto-match all CVs)
- [x] Skill gap analysis (missing skills identification)
- [x] Career recommendations panel (top matches + tips)

**Dashboard Features:**
- [x] Job Seeker Dashboard (match scores, missing skills, AI insights)
- [x] Organisation Dashboard (ranked candidates, stats cards)
- [x] Clickable stats cards (Job Postings, Eligible Candidates, Total Applicants)
- [x] Merged candidate view (both applied + auto-matched in single list)
- [x] Application lifecycle (applied → shortlisted → interviewed → hired/rejected)
- [x] Status change buttons with email notifications
- [x] Candidate names clickable → navigate to user profile page

**Notifications & Real-time:**
- [x] Email notifications (Nodemailer via Gmail SMTP, triggered at ≥65% match)
- [x] WebSocket real-time notifications (Socket.io: new_match, new_application, recommendations_updated, status_changed events)
- [x] Active user tracking via login/logout socket events

**Advanced Features:**
- [x] Groq LLM integration (Llama 3 70B for AI match explanations)
- [x] Enhanced LLM parse/match endpoints (fallback to rule-based)
- [x] Bulk CV upload (ZIP file processing with auto-matching)
- [x] CSV export for candidate shortlists
- [x] Premium flat-solid UI (indigo palette, consistent design, backdrop blur navbar)
- [x] Skeleton loading states
- [x] User profile API (GET/PUT profile with CV data, editable fields)
- [x] Application status management with validation
- [x] **AI Career Roadmap** (Groq-powered personalized learning path based on CV analysis)
- [x] **Profile page** (full-page editable profile with CV preview, career selector, password change)

### REMAINING (1 feature — ~3%):

- [ ] Advanced filtering & analytics (candidate filtering by experience/location/skills, charts for score distribution, skill gap heatmaps)

---

## Known Issues / Limitations

1. **CVUpload.jsx filename** — File is `CVupload.jsx` (lowercase 'u') imported as `CVUpload` in App.jsx. Works on Windows, breaks on Linux. Rename to `CVUpload.jsx`.
2. **No automated tests** — Jest + Supertest in devDependencies but zero tests written.
3. **No Docker** — Requires 3-terminal startup. No containerization for deployment.
4. **NLP single point of failure** — No retry/fallback if NLP service goes down (CV upload fails).
5. **No embedding caching** — Every match recomputes everything from scratch. No Redis/Memcached.
6. **Gmail SMTP limits** — 500 emails/day limit. Need SendGrid/Mailgun for production.
7. **No HTTPS** — Development only. Need certbot/nginx for production.
8. **CV download** — Uses `http://localhost:3000/uploads/...` — need to update for production URL.
9. **Groq free tier** — Limited rate (60 requests/minute, 6000/day). May need paid tier for production.
10. **No password reset** — No forgot-password flow. Users must contact admin.
11. **Email is read-only** — Cannot change email (would need verification flow).
12. **preferred_career not synced to AuthContext** — User must refresh page after setting career for dashboard to see it without reload.
13. **Career roadmap ephemeral** — Results are not saved to DB; regenerated each visit.
14. **Groq prompt parsing** — Uses regex `match(/\{[\s\S]*\}/)` to extract JSON from markdown-wrapped responses. Brittle if response format changes.

---

## WebSocket Events

### Server → Client:
| Event | Payload | Trigger |
|-------|---------|---------|
| `new_match` | `{ applicationId, jobTitle, companyName, score, isEligible, missingSkills }` | User applies → match computed |
| `new_application` | `{ applicationId, jobTitle, score, isEligible }` | Someone applies to org's job |
| `recommendations_updated` | `{ top_matches, career_tips }` | Recommendations fetched |
| `status_changed` | `{ application_id, job_title, company_name, old_status, new_status }` | Org changes application status |

### Client → Server:
| Event | Payload | Purpose |
|-------|---------|---------|
| `login` | `userId (string)` | Register socket for push notifications |
| `logout` | `userId (string)` | Remove socket from active users |

---

## How to Run

```bash
# Terminal 1 — Backend (port 3000)
cd backend && npm install && npm run dev

# Terminal 2 — NLP Service (port 8000)
cd nlp-service && pip install -r requirements.txt && python -m uvicorn main:app --reload --port 8000

# Terminal 3 — Frontend (port 5173)
cd frontend && npm install && npm run dev
```

Open **http://localhost:5173**

### Test Accounts:
| Email | Password | Role |
|-------|----------|------|
| ram@test.com | test123456 | Job Seeker |
| sita@test.com | test123456 | Job Seeker |
| hari@test.com | test123456 | Job Seeker |
| technepal@test.com | test123456 | Organisation |
| himalayan@test.com | test123456 | Organisation |

---

## Environment Variables

### backend/.env
```dotenv
PORT=3000
DATABASE_URL=postgresql://postgres:password@db.xxxxx.supabase.co:5432/postgres
JWT_SECRET=nlp_resume_system_secret_key_2026
JWT_EXPIRES_IN=24h
PYTHON_SERVICE_URL=http://localhost:8000
SMTP_USER=yourprojectemail@gmail.com
SMTP_PASS=your_gmail_app_password
GROQ_API_KEY=gsk_your_groq_api_key_here
```

### frontend/.env
```dotenv
VITE_API_URL=http://localhost:3000/api
VITE_SOCKET_URL=http://localhost:3000
```

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 19, Vite 8, Tailwind CSS 4, React Router 7, Axios, Socket.io-client, react-hot-toast |
| Backend | Node.js, Express 4, JWT, bcryptjs, pg (node-postgres), multer, Nodemailer, Socket.io 4, helmet, express-rate-limit |
| NLP/ML | Python 3.11+, FastAPI, spaCy (en_core_web_sm), scikit-learn (LinearSVC, TfidfVectorizer), sentence-transformers (all-MiniLM-L6-v2), pdfplumber, python-docx |
| Database | PostgreSQL on Supabase (cloud-hosted, shared team DB) |
| LLM | Groq API (Llama 3 70B, free tier — 60 req/min, 6000 req/day) |

---

## Key Files to Reference

### Backend:
- **`backend/server.js`** — Entry point. Route registration (9 route modules), security middleware stack, error handling.
- **`backend/routes/auth.js`** — Register + login logic. JWT payload includes: `{ id, email, name, user_type }`.
- **`backend/routes/jobs.js`** — Job posting (`POST /`) + apply flow (`POST /:jobId/apply`) which creates application → calls NLP → saves match → sends email + WS event.
- **`backend/routes/cv.js`** — CV upload (`POST /upload`). Multer config, calls Python parse endpoint, upserts into `cvs` table.
- **`backend/routes/bulkCv.js`** — Bulk ZIP upload. Extracts ZIP, creates temp users, parses each CV, matches against org's jobs.
- **`backend/routes/match.js`** — Candidate listing (`GET /candidates/:jobId`), user match results (`GET /user`), trigger re-match (`POST /trigger`), bulk candidates.
- **`backend/routes/applications.js`** — Application listing per job + status management with validation + email notification on status change.
- **`backend/routes/recommendations.js`** — Career tips generation + CSV export.
- **`backend/routes/llm.js`** — Groq API integration. Multi-model fallback (llama-3.3-70b-versatile → llama-3.1-8b-instant → mixtral-8x7b-32768 → llama-3.2-90b-vision-preview). Request queue (2s min interval), in-memory cache (60s TTL, 100-entry LRU), JSON repair for LLM output. Endpoints: enhanced-parse, enhanced-match, explain-match, **careers, career-roadmap, suggest-subrole**, status.
- **`backend/routes/users.js`** — Profile GET/PUT. Fetches from both `users` and `organisations` tables. Includes CV data (skills, extracted_text preview, file_path). Supports `preferred_career` field. Password change with current_password verification.
- **`backend/middleware/auth.js`** — JWT verification middleware. Extracts `req.user` with `{ id, email, name, user_type }`.
- **`backend/config/database.js`** — pg Pool connection to Supabase with SSL.
- **`backend/utils/emailService.js`** — Nodemailer Gmail SMTP transport. HTML email template for match notifications + status changes.
- **`backend/socket.js`** — Socket.io server initialization. Active user management (Map<userId, socketId>). Exports `getIO()` and `getActiveUsers()`.

### Frontend:
- **`frontend/src/App.jsx`** — Route definitions. ProtectedRoute wrapping for role-based access. Toaster config.
- **`frontend/src/pages/JobSeekerDashboard.jsx`** — Main user dashboard. Shows jobs list, match scores, apply button, missing skills, career recommendations, AI explanations, **AI Career Roadmap tab**.
- **`frontend/src/pages/OrganisationDashboard.jsx`** — Main org dashboard. Job listings, stats cards (clickable), merged candidates view with status management, CSV export, bulk upload link. Candidate names clickable → profile page.
- **`frontend/src/pages/Profile.jsx`** — Full-page editable profile. Shows user details, preferred career dropdown (23 categories), CV preview/download, password change. Also viewable for other users (read-only).
- **`frontend/src/pages/CVUpload.jsx`** — File upload page with drag-and-drop UI.
- **`frontend/src/pages/PostJob.jsx`** — Job posting form with recruiter weight sliders.
- **`frontend/src/pages/BulkCVUpload.jsx`** — ZIP file upload for org bulk CV import.
- **`frontend/src/pages/Login.jsx`** — Login form with email/password + role-based redirect.
- **`frontend/src/pages/Register.jsx`** — Registration form with role selection toggle.
- **`frontend/src/components/ProtectedRoute.jsx`** — Route guard. Checks `user` from AuthContext. Redirects to login if not authenticated, or to correct dashboard if wrong role.
- **`frontend/src/context/AuthContext.jsx`** — React context for auth state. `login()` and `logout()` with localStorage persistence + WebSocket login/logout events.
- **`frontend/src/api/axios.js`** — Axios instance with JWT interceptor (attaches Bearer token automatically).
- **`frontend/src/socket.js`** — Socket.io-client connection to port 3000 with auto-reconnect (10 attempts).

### NLP Service:
- **`nlp-service/main.py`** — FastAPI app. All REST endpoints for parsing and matching. Uses spaCy for text processing, sentence-transformers for embeddings, pickle-loaded SVM for classification.
- **`nlp-service/match.py`** — Hybrid matching algorithm: section similarity with sentence-transformers + skill overlap. Falls back to full-text cosine similarity.
- **`nlp-service/train_model.py`** — SVM training pipeline. Loads Kaggle Resume.csv, TF-IDF vectorizes (15000 features), trains LinearSVC, saves model/vectorizer/encoder pickles.
- **`nlp-service/recommendations.py`** — Static skill frequency dictionary + gap-based recommendation generator.

---

## Authentication & JWT Payload

JWT is issued at login. Payload structure:
```json
{
  "id": "user_id or org_id (UUID)",
  "email": "user@example.com",
  "name": "User Name or Company Name",
  "user_type": "user" or "organisation",
  "iat": 1712345678,
  "exp": 1712432078
}
```

The `user_type` field controls:
- Frontend route access (ProtectedRoute checks this)
- Backend authorization (auth middleware → `req.user.user_type`)
- Dashboard redirect after login

---

## Profile Page Details

The Profile page (`/profile` and `/profile/:userId`) supports:
- **Own profile (editable)**: Name, preferred career (23 categories from SVM model), password change with current password verification
- **Other user's profile (read-only)**: Shows name, email, role, skills, CV preview, CV download link
- **Org profile**: Company name, industry, password change
- **CV Section**: Shows uploaded CV file name, upload date, extracted skills grid, text preview (6-line clamp), download button
- **Career Roadmap integration**: Preferred career dropdown feeds into the AI Career Roadmap feature on the dashboard

---

## Deployment Notes

### For web deployment:
1. **Frontend**: `npm run build` → serve `dist/` via Nginx
2. **Backend**: Run with PM2 for process management (`pm2 start server.js --name resume-backend`)
3. **NLP service**: Run with systemd or nohup (`nohup python -m uvicorn main:app --port 8000 &`)
4. **HTTPS**: Use Certbot for SSL certificates
5. **Reverse proxy**: Nginx routes `/api/*` to backend (3000) and serves frontend static files on `/`

### Minimum VPS requirements:
- 2 vCPUs, 2GB RAM, 20GB SSD (~$6-12/month on DigitalOcean/Linode/Vultr)
- Ubuntu 22.04 LTS recommended

### Recommended production setup:
- Docker Compose with 4 services: nginx, backend, nlp-service, (future: redis)
- CI/CD via GitHub Actions: lint → test → build → deploy
- Use SendGrid/Mailgun instead of Gmail SMTP (higher limits, better deliverability)

---

## V2 Roadmap (Industry Scale)

Priority order — 10 upgrades that transform this from a college project to production-ready:

1. **LLM-enhanced skill extraction** — Replace the 80-skill dictionary with Groq-powered extraction (the `/api/llm/enhanced-parse` endpoint already exists, just need to integrate it into the main CV parsing pipeline)

2. **Docker + Docker Compose** — One-command setup. Containers for frontend, backend, NLP service, Redis, Nginx.

3. **Redis caching** — Cache sentence embeddings so re-matching is instant. Cache job listings, match results.

3. **Redis caching** — Cache sentence embeddings so re-matching is instant. Currently we have an in-memory cache for Groq responses but no Redis layer.

5. **OAuth authentication** — Google, LinkedIn login. No manual registration. Auto-fetch profile data.

6. **Elasticsearch for CV search** — Full-text search across all parsed CVs. Org can search "Python developers with 5+ years experience".

7. **Analytics dashboard** — Charts: match score distribution, skill gap heatmaps, hiring funnel analytics, time-to-hire metrics. (Basic API endpoint exists, no frontend charts yet.)

8. **RBAC with team hierarchy** — Multi-level: Super Admin → Org Admin → Recruiter → Hiring Manager. Each with different permissions.

9. **Mobile app** — React Native or Flutter for job seekers. Push notifications for new matches.

10. **Bias detection & fairness analysis** — Flag demographic biases in matching. Ensure fair scoring across gender, name, education background.

### Nice-to-haves (not essential but valuable):
- **Password reset flow** with email OTP
- **Email verification** during registration
- **Dark mode** toggle
- **i18n** (Nepali + English support)
- **ATS XML export** (standard resume format for enterprise ATS systems)
- **PDF report generation** for candidate shortlists
- **Interview scheduling** with calendar integration

---

## Questions Professors May Ask + Best Answers

**Q: How is this different from LinkedIn Easy Apply or Indeed?**
A: LinkedIn uses collaborative filtering (what similar users applied to). We use actual NLP semantic matching between your resume text and job descriptions. A candidate gets a personalized match score with specific skill gaps — LinkedIn doesn't tell you *why* you didn't match.

**Q: Why 65% threshold? Is this optimal?**
A: We chose 65% empirically based on our dataset distribution. In production, this should be configurable per-job (our weight system supports this). A 65% threshold balances recall (not missing good candidates) and precision (not spamming everyone).

**Q: How do you handle CVs with poor formatting?**
A: Our pipeline has multiple fallbacks: section detection fails → falls back to full-text cosine similarity. PDF/DOCX both supported. spaCy handles varied formatting. The LLM-enhanced endpoint provides even better parsing for complex formats.

**Q: Why SVM over deep learning?**
A: For 962 training samples, SVM (LinearSVC) with TF-IDF features achieves 73% accuracy with millisecond inference and no GPU needed. Deep learning (BERT, etc.) would overfit on this dataset size and require GPU for reasonable speed.

**Q: Can this handle 10,000+ CVs?**
A: Not in current form. Each match is computed synchronously. With Redis caching + Bull queue + Elasticsearch, we could handle 100K+ CVs. Our bulk upload endpoint is a start but adds no async processing.

**Q: How is this better than just keyword matching?**
A: Three reasons: (1) sentence-transformers captures semantic meaning — "led a team of 5 engineers" matches "team leadership" even without the exact phrase. (2) Section-specific weighting values projects over education when configured. (3) Custom recruiter weights let each job define what matters most.

**Q: What is the AI Career Roadmap feature?**
A: It's a personalized learning path generator. Users select a target career from 23 categories in their profile. The system fetches their parsed CV and uses Groq's Llama 3 70B to analyze how well their current skills match the target career. It generates a structured roadmap with short/medium/long-term steps, specific milestones, and curated learning resources. This helps job seekers bridge their skill gaps systematically.

**Q: How do you handle bulk CV upload for organisations?**
A: Organisations can upload a ZIP file containing multiple CVs. The system extracts each file, creates temporary user entries, parses every CV through the NLP pipeline, and matches them against all active jobs. Results are displayed in a "Bulk CVs" tab with scores and missing skills — no individual registration needed.

---

## System Requirements (PC to Run This)

### Development (3 terminals simultaneously):
- **RAM:** 8GB minimum (NLP model loads ~2GB into memory)
- **CPU:** Any modern dual-core (the sentence-transformers model uses CPU)
- **Storage:** 2GB free (node_modules + Python packages + pickled models)
- **OS:** Windows 10/11, macOS, or Linux (Ubuntu 22.04+)
- **Python:** 3.11+
- **Node.js:** 20+
- **GPU:** Not required (all ML runs on CPU)

### Production server:
- **RAM:** 2GB minimum, 4GB recommended (NLP service + backend + PostgreSQL connection)
- **CPU:** 2 vCPUs minimum
- **Storage:** 20GB SSD
- **Network:** Public IP with ports 80/443 open

---

## File Casing Note (Important!)

The file `frontend/src/pages/CVupload.jsx` has lowercase 'u' but is imported as `CVUpload` in `App.jsx`. This works on Windows (case-insensitive filesystem) but will break on Linux/macOS CI. To fix: rename the file or change the import path to match.

---

## Career Roadmap Data Flow

1. User logs in → navigates to **Profile** → selects career from dropdown → saves via `PUT /users/profile`
2. `preferred_career` saved to `users` table
3. User clicks **🧭 AI Career Roadmap** tab in Job Seeker Dashboard
4. Frontend calls `POST /api/llm/career-roadmap` with `{ preferred_career, sub_role? }`
5. Backend fetches CV text + skills from DB → calls Groq with structured prompt
6. Groq returns JSON: match_analysis (strengths, gaps), roadmap (short/medium/long-term), milestones, learning_resources
5. Frontend renders all sections with premium flat-solid styling

### Sub-role selector:
- User can optionally pick a sub-role specialization (e.g., IT → "Data Scientist")
- Roadmap content is tailored to the sub-role
- Sub-roles are defined in `backend/routes/llm.js`, 6-12 per category

---

## API Path Convention (Important!)

The Axios instance in `frontend/src/api/axios.js` has `baseURL: /api`. This means:
- ✅ Correct: `api.get('/users/profile')` → calls `/api/users/profile`
- ❌ Wrong: `api.get('/api/users/profile')` → calls `/api/api/users/profile` (404)

All API calls must NOT prefix with `/api` since the baseURL already includes it.

---

## Commit Convention

```
feat: add profile page with editable user details
fix: make candidate names clickable in org dashboard
refactor: extract matching logic into separate service
docs: update AI_GUIDE.md with current API endpoints
style: improve glass-morphism card shadows
chore: add .dockerignore for smaller builds
```
