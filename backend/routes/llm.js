const express = require("express");
const router = express.Router();
const auth = require("../middleware/auth");
const pool = require("../config/database");
const axios = require("axios");
const { getIO, getActiveUsers } = require("../socket");

// ─── Groq API config ─────────────────────────────────────
const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const GROQ_MODELS = [
  "llama-3.3-70b-versatile",
  "llama-3.1-8b-instant",
  "mixtral-8x7b-32768",
  "llama-3.2-90b-vision-preview",
];

// Track rate limits and retry with backoff
const RATE_LIMIT_DELAY_MS = 2000;

// ─── Global request queue (one-at-a-time for free tier) ──
const requestQueue = [];
let processingQueue = false;
let lastRequestTime = 0;
const MIN_INTERVAL_MS = 2000; // 2s minimum between requests (~30 req/min max)

async function processQueue() {
  if (processingQueue || requestQueue.length === 0) return;
  processingQueue = true;

  while (requestQueue.length > 0) {
    const { resolve, reject, systemPrompt, userMessage } = requestQueue.shift();

    // Enforce minimum interval
    const now = Date.now();
    const waitTime = MIN_INTERVAL_MS - (now - lastRequestTime);
    if (waitTime > 0) {
      await new Promise((r) => setTimeout(r, waitTime));
    }

    try {
      const result = await executeGroqCall(systemPrompt, userMessage);
      lastRequestTime = Date.now();
      resolve(result);
    } catch (err) {
      reject(err);
    }
  }

  processingQueue = false;
}

// ─── In-memory roadmap cache (60s TTL) ───────────────────
const roadmapCache = new Map();

function queueGroqCall(systemPrompt, userMessage) {
  return new Promise((resolve, reject) => {
    requestQueue.push({ resolve, reject, systemPrompt, userMessage });
    processQueue();
  });
}

/**
 * Queue-based Groq call. All requests go through a single queue
 * so the free tier rate limit is shared fairly across all users.
 */
async function callGroq(systemPrompt, userMessage) {
  return queueGroqCall(systemPrompt, userMessage);
}

/**
 * Fix common LLM JSON issues: trailing commas, single quotes, unquoted keys.
 */
function repairJSON(raw) {
  let text = raw;
  // Remove trailing commas before } or ]
  text = text.replace(/,([\s\n]*[}\]])/g, "$1");
  // Remove trailing comma at end of JSON
  text = text.replace(/,\s*$/, "");
  // Sometimes the LLM wraps in ```json ... ``` — already handled by regex extraction
  return text;
}

/**
 * The actual Groq LLM call. Tries multiple models if one fails.
 * Uses prompt-based JSON extraction (no API-level response_format).
 */
async function executeGroqCall(systemPrompt, userMessage) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey || apiKey === "gsk_your_groq_api_key_here") {
    throw new Error("GROQ_API_KEY not configured");
  }

  let lastError = null;
  let rateLimited = false;

  for (const model of GROQ_MODELS) {
    try {
      // If we were rate limited on previous model, wait before trying next
      if (rateLimited) {
        await new Promise((r) => setTimeout(r, RATE_LIMIT_DELAY_MS));
        rateLimited = false;
        console.warn(`Waited ${RATE_LIMIT_DELAY_MS}ms before trying ${model}`);
      }

      const body = {
        model,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userMessage },
        ],
        temperature: 0.1,
        max_tokens: 2048,
      };

      const response = await axios.post(GROQ_URL, body, {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        timeout: 15000,
      });

      const raw = response.data.choices[0].message.content;

      // Try to extract JSON from the response (handles markdown code blocks)
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        try {
          return JSON.parse(jsonMatch[0]);
        } catch (jsonErr) {
          // Try repairing common LLM JSON issues
          const repaired = repairJSON(jsonMatch[0]);
          try {
            return JSON.parse(repaired);
          } catch (repairErr) {
            // If still fails, log the raw snippet and rethrow
            console.warn(
              `JSON parse failed. Raw snippet:`,
              jsonMatch[0].substring(0, 200),
            );
            throw jsonErr;
          }
        }
      }
      // Try parsing the whole response
      try {
        return JSON.parse(raw);
      } catch (parseErr) {
        const repaired = repairJSON(raw);
        return JSON.parse(repaired);
      }
    } catch (err) {
      lastError = err;
      const status = err.response?.status;
      const isRateLimit = status === 429;
      const isModelGone =
        status === 400 &&
        (err.response?.data?.error?.message || "").includes("decommissioned");

      if (isRateLimit) {
        rateLimited = true;
        console.warn(
          `Groq model ${model} rate limited. Will wait before next try.`,
        );
      } else if (isModelGone) {
        console.warn(`Groq model ${model} has been decommissioned, skipping.`);
        // Don't set as lastError since the model itself is gone
        continue;
      } else {
        const detail = status
          ? `HTTP ${status}: ${err.response.data?.error?.message || JSON.stringify(err.response.data).substring(0, 200)}`
          : err.message;
        console.warn(`Groq model ${model} failed:`, detail);
      }
      continue;
    }
  }

  // Build a helpful error message
  let finalMsg;
  if (lastError?.response?.status === 429) {
    finalMsg =
      "Groq API rate limit exceeded. Free tier allows ~30 requests in a window. Please wait a moment and try again.";
  } else {
    finalMsg = lastError?.response?.status
      ? `Groq API error (HTTP ${lastError.response.status}): ${lastError.response.data?.error?.message || lastError.message}`
      : lastError?.message || "All Groq models failed";
  }
  console.error("All Groq models failed:", finalMsg);
  throw new Error(finalMsg);
}

// ─── Routes ──────────────────────────────────────────────

/**
 * POST /api/llm/enhanced-parse
 * Extract ALL skills from CV text using LLM (catches skills the dictionary misses)
 * Body: { cv_text }
 */
router.post("/enhanced-parse", auth, async (req, res) => {
  const { cv_text } = req.body;

  if (!cv_text) {
    return res.status(400).json({
      error: { message: "cv_text is required", status: 400 },
    });
  }

  try {
    const result = await callGroq(
      `You are a resume parsing AI. Extract ALL technical skills, tools,
       programming languages, frameworks, databases, cloud platforms, and
       soft skills from this resume. Return a JSON object with:
       - "skills": array of ALL skills found (be exhaustive — catch every skill)
       - "category": the most likely job category
       - "experience_years": estimated years of experience (or null if unclear)
       - "top_skills": the 5 most prominent/emphasized skills`,
      cv_text,
    );

    res.json({
      source: "llm",
      skills: result.skills || [],
      category: result.category || null,
      experience_years: result.experience_years || null,
      top_skills: result.top_skills || [],
    });
  } catch (error) {
    console.error("LLM enhanced parse error:", error.message);
    res.status(502).json({
      error: {
        message: "LLM service unavailable, using dictionary-based parsing",
        status: 502,
        fallback: true,
      },
    });
  }
});

/**
 * POST /api/llm/enhanced-match
 * Match a CV against a job using LLM for deeper understanding
 * Body: { cv_text, job_description, cv_skills (optional), required_skills (optional) }
 */
router.post("/enhanced-match", auth, async (req, res) => {
  const { cv_text, job_description, cv_skills, required_skills } = req.body;

  if (!cv_text || !job_description) {
    return res.status(400).json({
      error: {
        message: "cv_text and job_description are required",
        status: 400,
      },
    });
  }

  try {
    const result = await callGroq(
      `You are an expert hiring manager AI. Given a RESUME and a JOB DESCRIPTION:

      1. Score the match from 0.00 to 1.00 (where 1.00 = perfect match)
      2. List ALL missing skills that the job requires but the resume lacks
         (be thorough — include both technical and soft skills)
      3. List matching strengths (skills the candidate HAS that the job values)
      4. Write a 2-3 sentence natural language explanation of WHY this score
         was given, mentioning specific strengths and gaps
      5. List 3 specific things the candidate should learn/improve

      Return JSON: {
        "score": number (0.00-1.00),
        "missing_skills": string[],
        "matching_strengths": string[],
        "explanation": string,
        "improvement_tips": string[]
      }`,
      `RESUME:\n${cv_text}\n\nJOB DESCRIPTION:\n${job_description}
       \n\nCandidate's detected skills: ${JSON.stringify(cv_skills || [])}
       \nJob's required skills: ${JSON.stringify(required_skills || [])}`,
    );

    res.json({
      source: "llm",
      score: Math.max(0, Math.min(1, result.score || 0)),
      missing_skills: result.missing_skills || [],
      matching_strengths: result.matching_strengths || [],
      explanation: result.explanation || "",
      improvement_tips: result.improvement_tips || [],
    });
  } catch (error) {
    console.error("LLM enhanced match error:", error.message);
    res.status(502).json({
      error: {
        message: "LLM service unavailable, using semantic matching",
        status: 502,
        fallback: true,
      },
    });
  }
});

/**
 * GET /api/llm/explain-match/:matchId
 * Generate a natural language explanation for an EXISTING match result
 */
router.get("/explain-match/:matchId", auth, async (req, res) => {
  const { id: user_id, user_type } = req.user;
  const { matchId } = req.params;

  try {
    // Fetch match with full context from DB
    const query = `
      SELECT m.*, j.title, j.description, j.required_skills,
             o.company_name, c.extracted_text, c.skill_entities
      FROM match_results m
      JOIN job_vacancies j ON m.vacancy_id = j.vacancy_id
      JOIN organisations o ON j.org_id = o.org_id
      JOIN cvs c ON m.user_id = c.user_id
      WHERE m.match_id = $1 AND m.user_id = $2
    `;
    const result = await pool.query(query, [matchId, user_id]);

    if (result.rows.length === 0) {
      return res.status(404).json({
        error: { message: "Match not found", status: 404 },
      });
    }

    const match = result.rows[0];
    const scorePercent = Math.round((match.composite_score || 0) * 100);

    try {
      const llmResult = await callGroq(
        `You are an AI career coach. Given a candidate's match result:
         - Explain why they got this score in 2-3 friendly sentences
         - Be encouraging but honest about gaps
         - Mention specific skills they should develop
         - Suggest 2-3 learning resources or approaches

         Return JSON: {
           "explanation": string,
           "encouragement": string,
           "focus_areas": string[],
           "learning_suggestions": string[]
         }`,
        `Job: ${match.title} at ${match.company_name}
         Score: ${scorePercent}%
         Missing skills: ${(match.missing_skills || []).join(", ") || "None"}
         Candidate skills: ${(match.skill_entities || []).join(", ")}
         Required skills: ${(match.required_skills || []).join(", ")}`,
      );

      res.json({
        source: "llm",
        match_id: matchId,
        score: match.composite_score,
        score_percent: scorePercent,
        job_title: match.title,
        company_name: match.company_name,
        explanation: llmResult.explanation || "",
        encouragement: llmResult.encouragement || "",
        focus_areas: llmResult.focus_areas || [],
        learning_suggestions: llmResult.learning_suggestions || [],
      });
    } catch (llmError) {
      // LLM failed — return a rule-based explanation
      res.json({
        source: "rule-based",
        match_id: matchId,
        score: match.composite_score,
        score_percent: scorePercent,
        job_title: match.title,
        company_name: match.company_name,
        explanation: generateRuleExplanation(
          scorePercent,
          match.missing_skills || [],
          match.title,
          match.company_name,
        ),
        encouragement:
          scorePercent >= 65
            ? "Great job! You're a strong candidate for this position."
            : "Keep building your skills — every application is a learning opportunity.",
        focus_areas: (match.missing_skills || []).slice(0, 5),
        learning_suggestions: [
          `Practice ${(match.missing_skills || [])[0] || "your skills"} through online tutorials`,
          "Build a project that demonstrates these skills",
          "Take a structured online course on a relevant platform",
        ],
      });
    }
  } catch (error) {
    console.error("Explain match error:", error.message);
    res.status(500).json({
      error: { message: "Error generating explanation", status: 500 },
    });
  }
});

/**
 * GET /api/llm/status — Check if LLM is configured and working
 */
router.get("/status", async (req, res) => {
  const hasKey =
    process.env.GROQ_API_KEY &&
    process.env.GROQ_API_KEY !== "gsk_your_groq_api_key_here";

  if (!hasKey) {
    return res.json({
      configured: false,
      message: "GROQ_API_KEY not configured. Set it in backend/.env",
      provider: "Groq (Llama 3 70B)",
      signup_url: "https://console.groq.com",
    });
  }

  try {
    const start = Date.now();
    await callGroq(
      'You are a helpful assistant. Reply with a JSON object containing: { "status": "ok" }',
      "Health check",
    );
    const latency = Date.now() - start;

    res.json({
      configured: true,
      status: "healthy",
      provider: "Groq (Llama 3 70B)",
      latency_ms: latency,
      model: "llama-3.3-70b-versatile",
      free_tier: true,
    });
  } catch (error) {
    res.json({
      configured: true,
      status: "error",
      message: error.message,
      provider: "Groq (Llama 3 70B)",
      tip: "Check that your GROQ_API_KEY in backend/.env is valid. Get a free key at https://console.groq.com/keys",
    });
  }
});

// ─── Fallback rule-based explanation generator ──────────
function generateRuleExplanation(score, missingSkills, jobTitle, company) {
  if (score >= 80) {
    return `Excellent match for ${jobTitle} at ${company}! Your skills align very well with what they're looking for.`;
  }
  if (score >= 65) {
    const gap =
      missingSkills.length > 0
        ? `Focus on learning: ${missingSkills.slice(0, 3).join(", ")}`
        : "";
    return `Good match for ${jobTitle} at ${company}. ${gap}`;
  }
  if (score >= 40) {
    return `You have some relevant skills for ${jobTitle} at ${company}, but there are significant gaps. Consider upskilling in ${missingSkills.slice(0, 3).join(", ") || "the required areas"}.`;
  }
  return `The match for ${jobTitle} at ${company} is below our typical threshold. We recommend focusing on roles that align more closely with your current skill set.`;
}

// ─── Career Roadmap Generator ──────────────────────────────

// 23 career categories from the trained SVM model
const CAREER_CATEGORIES = [
  "ACCOUNTANT",
  "ADVOCATE",
  "AGRICULTURE",
  "APPAREL",
  "ARTS",
  "AUTOMOBILE",
  "AVIATION",
  "BANKING",
  "BUSINESS-DEVELOPMENT",
  "CHEF",
  "CONSTRUCTION",
  "CONSULTANT",
  "DESIGNER",
  "DIGITAL-MEDIA",
  "ENGINEERING",
  "FINANCE",
  "FITNESS",
  "HEALTHCARE",
  "HR",
  "INFORMATION-TECHNOLOGY",
  "PUBLIC-RELATIONS",
  "SALES",
  "TEACHER",
];

// Sub-specializations for each career category
const CAREER_SUB_ROLES = {
  "INFORMATION-TECHNOLOGY": [
    "Software Engineer",
    "Data Scientist",
    "DevOps Engineer",
    "Cloud Architect",
    "Cybersecurity Analyst",
    "Full Stack Developer",
    "Machine Learning Engineer",
    "Database Administrator",
    "Network Engineer",
    "UI/UX Developer",
    "Mobile App Developer",
    "IT Project Manager",
  ],
  ENGINEERING: [
    "Civil Engineer",
    "Mechanical Engineer",
    "Electrical Engineer",
    "Chemical Engineer",
    "Software Engineer",
    "Industrial Engineer",
    "Structural Engineer",
    "Automation Engineer",
  ],
  HEALTHCARE: [
    "Doctor/Physician",
    "Nurse",
    "Pharmacist",
    "Medical Researcher",
    "Radiologist",
    "Physiotherapist",
    "Lab Technician",
    "Healthcare Administrator",
  ],
  FINANCE: [
    "Financial Analyst",
    "Investment Banker",
    "Chartered Accountant",
    "Risk Analyst",
    "Portfolio Manager",
    "Financial Advisor",
    "Auditor",
  ],
  DESIGNER: [
    "Graphic Designer",
    "UI/UX Designer",
    "Product Designer",
    "Motion Designer",
    "Brand Designer",
    "Interior Designer",
    "Fashion Designer",
  ],
  BANKING: [
    "Bank Manager",
    "Loan Officer",
    "Teller",
    "Credit Analyst",
    "Relationship Manager",
    "Compliance Officer",
    "Investment Banker",
  ],
  SALES: [
    "Sales Executive",
    "Business Development Manager",
    "Account Manager",
    "Sales Representative",
    "Regional Sales Head",
    "Retail Sales Associate",
  ],
  HR: [
    "HR Manager",
    "Recruiter",
    "Payroll Specialist",
    "Training Coordinator",
    "HR Business Partner",
    "Compensation Analyst",
  ],
  "DIGITAL-MEDIA": [
    "Social Media Manager",
    "Content Creator",
    "Digital Marketing Specialist",
    "SEO Specialist",
    "Media Planner",
    "Copywriter",
  ],
  CONSULTANT: [
    "Management Consultant",
    "Strategy Consultant",
    "IT Consultant",
    "Business Analyst",
    "Operations Consultant",
  ],
  ACCOUNTANT: [
    "Staff Accountant",
    "Tax Accountant",
    "Forensic Accountant",
    "Cost Accountant",
    "Financial Controller",
    "Auditor",
  ],
  TEACHER: [
    "School Teacher",
    "College Professor",
    "Tutor",
    "Curriculum Designer",
    "Education Consultant",
    "Special Education Teacher",
  ],
  CONSTRUCTION: [
    "Project Manager",
    "Site Engineer",
    "Quantity Surveyor",
    "Construction Supervisor",
    "Architect",
    "Safety Officer",
  ],
  AVIATION: [
    "Pilot",
    "Flight Attendant",
    "Aircraft Mechanic",
    "Air Traffic Controller",
    "Ground Staff",
    "Aviation Manager",
  ],
  AUTOMOBILE: [
    "Automotive Engineer",
    "Mechanic",
    "Auto Electrician",
    "Service Manager",
    "Quality Inspector",
    "Production Engineer",
  ],
  ARTS: [
    "Graphic Artist",
    "Illustrator",
    "Animator",
    "Fine Artist",
    "Creative Director",
    "Art Teacher",
  ],
  APPAREL: [
    "Fashion Designer",
    "Textile Engineer",
    "Merchandiser",
    "Production Manager",
    "Quality Controller",
    "Store Manager",
  ],
  "BUSINESS-DEVELOPMENT": [
    "BD Executive",
    "Partnership Manager",
    "Strategy Lead",
    "Growth Manager",
    "Corporate Development Analyst",
  ],
  "PUBLIC-RELATIONS": [
    "PR Manager",
    "Communications Specialist",
    "Media Relations",
    "Event Coordinator",
    "Corporate Communications Lead",
  ],
  FITNESS: [
    "Personal Trainer",
    "Gym Manager",
    "Nutritionist",
    "Yoga Instructor",
    "Fitness Coach",
    "Sports Scientist",
  ],
  ADVOCATE: [
    "Lawyer",
    "Legal Advisor",
    "Corporate Counsel",
    "Paralegal",
    "Judge",
    "Legal Researcher",
  ],
  CHEF: [
    "Executive Chef",
    "Pastry Chef",
    "Sous Chef",
    "Restaurant Manager",
    "Food Critic",
    "Culinary Instructor",
  ],
  AGRICULTURE: [
    "Agronomist",
    "Farm Manager",
    "Agricultural Engineer",
    "Soil Scientist",
    "Horticulturist",
    "Food Technologist",
  ],
};

/**
 * GET /api/llm/careers
 * Get all available career categories and sub-roles
 */
router.get("/careers", async (req, res) => {
  res.json({
    categories: CAREER_CATEGORIES,
    sub_roles: CAREER_SUB_ROLES,
  });
});

/**
 * POST /api/llm/suggest-subrole
 * Use Groq to suggest the best sub-role for a user based on their CV skills + chosen career.
 * Body: { career, skills[] }
 */
router.post("/suggest-subrole", auth, async (req, res) => {
  try {
    const { career, skills } = req.body;

    if (!career || !skills || skills.length === 0) {
      return res.json({
        suggested_subrole: null,
        reason: "No skills to analyze",
      });
    }

    const normalizedCareer = career.toUpperCase().replace(/[\s-]/g, "-");
    const subRoles = CAREER_SUB_ROLES[normalizedCareer];

    if (!subRoles || subRoles.length === 0) {
      return res.json({
        suggested_subrole: null,
        reason: "No sub-roles found",
      });
    }

    // Use Groq to suggest the best sub-role
    const result = await callGroq(
      `You are a career advisor. Analyze the user's skills and their chosen career to suggest the single best sub-role.

       Return ONLY a JSON object:
       {
         "suggested_subrole": "exact sub-role name from the list",
         "reason": "one sentence why this sub-role fits their skills"
       }

       Available sub-roles for ${normalizedCareer}: ${subRoles.join(", ")}
       Pick the most specific match. If multiple fit, choose the one with the best career prospects.`,
      `Career: ${normalizedCareer}
       Skills: ${skills.join(", ")}`,
    );

    // Validate the suggestion is a real sub-role
    if (
      result.suggested_subrole &&
      subRoles.includes(result.suggested_subrole)
    ) {
      res.json({
        suggested_subrole: result.suggested_subrole,
        reason: result.reason || "Best match based on your skills",
      });
    } else {
      // Fallback: return first sub-role if Groq returned invalid one
      res.json({
        suggested_subrole: subRoles[0],
        reason: "Default suggestion (AI returned invalid sub-role)",
      });
    }
  } catch (error) {
    console.error("Sub-role suggestion error:", error.message);
    // Fallback: return first sub-role
    try {
      const normalizedCareer = req.body.career
        ?.toUpperCase()
        .replace(/[\s-]/g, "-");
      const subRoles = CAREER_SUB_ROLES[normalizedCareer];
      res.json({
        suggested_subrole: subRoles?.[0] || null,
        reason: "Could not generate AI suggestion",
        fallback: true,
      });
    } catch (_) {
      res.json({ suggested_subrole: null, reason: "Error processing request" });
    }
  }
});

/**
 * POST /api/llm/career-roadmap
 * Generate an AI-powered career development roadmap based on CV + preferred career
 * Body: { preferred_career, sub_role (optional) }
 * Uses the user's CV text from the database
 */
router.post("/career-roadmap", auth, async (req, res) => {
  try {
    const { id: user_id, user_type } = req.user;

    if (user_type !== "user") {
      return res.status(403).json({
        error: {
          message: "Only job seekers can access career roadmap",
          status: 403,
        },
      });
    }

    const { preferred_career, sub_role } = req.body;

    if (!preferred_career) {
      return res.status(400).json({
        error: { message: "preferred_career is required", status: 400 },
      });
    }

    // Validate career exists
    const normalizedCareer = preferred_career
      .toUpperCase()
      .replace(/[\s-]/g, "-");
    if (!CAREER_CATEGORIES.includes(normalizedCareer)) {
      return res.status(400).json({
        error: {
          message: `Invalid career. Must be one of: ${CAREER_CATEGORIES.join(", ")}`,
          status: 400,
        },
      });
    }

    // Fetch user's CV
    const cvQuery = `
      SELECT c.extracted_text, c.skill_entities, c.file_path
      FROM cvs c
      WHERE c.user_id = $1 AND c.source = 'user'
      ORDER BY c.uploaded_at DESC
      LIMIT 1
    `;
    const cvResult = await pool.query(cvQuery, [user_id]);

    const cvText = cvResult.rows[0]?.extracted_text || "";
    const cvSkills = cvResult.rows[0]?.skill_entities || [];
    const subRoles = CAREER_SUB_ROLES[normalizedCareer] || [];

    // ── Cache check: skip Groq if same user+career was recently generated ──
    const cvChecksum = cvText ? cvText.substring(0, 100) : "no-cv";
    const cacheKey = `${user_id}:${normalizedCareer}:${sub_role || "general"}:${cvChecksum}`;
    const cached = roadmapCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < 60000) {
      // Cache hit — return cached result (valid for 60 seconds)
      console.log(`Roadmap cache HIT for user ${user_id}`);
      return res.json({
        career: normalizedCareer,
        sub_role: sub_role || null,
        sub_roles_available: subRoles,
        roadmap: cached.data,
        cached: true,
      });
    }

    console.log(`Roadmap cache MISS for user ${user_id}, calling Groq...`);

    // Call Groq to generate roadmap
    const result = await callGroq(
      `You are an expert AI career coach. Analyze the user's resume/CV and their preferred career.

       Generate a comprehensive career development roadmap in JSON format:
       {
         "match_analysis": {
           "overall_match": number from 0-100,
           "summary": "2-3 sentence analysis of how their current profile matches the target career",
           "strengths": ["3-5 strengths from their CV relevant to this career"],
           "gaps": ["5-8 specific skills/knowledge gaps they need to fill"]
         },
         "roadmap": {
           "short_term": [{"title": "skill/course name", "description": "what to learn", "estimated_time": "2-4 weeks", "priority": "high/medium/low"}],
           "medium_term": [{"title": "", "description": "", "estimated_time": "1-3 months", "priority": ""}],
           "long_term": [{"title": "", "description": "", "estimated_time": "6-12 months", "priority": ""}]
         },
         "learning_resources": [
           {"type": "course/book/practice", "name": "resource name", "description": "brief description"}
         ],
         "milestones": ["5-8 actionable milestones to track progress"]
       }

       Be specific and actionable. Use real tools, courses, and technologies.
       Sub-roles for this career include: ${subRoles.join(", ") || "General"}`,
      `USER PROFILE:
       Preferred Career: ${normalizedCareer}
       Preferred Sub-Role: ${sub_role || "Not specified"}

       CV SKILLS DETECTED:
       ${cvSkills.length > 0 ? cvSkills.join(", ") : "No skills detected"}

       CV TEXT:
       ${cvText ? cvText.substring(0, 3000) : "No CV uploaded yet"}`,
    );

    // Save to cache
    roadmapCache.set(cacheKey, { data: result, timestamp: Date.now() });
    // Limit cache size to 100 entries (LRU-style: delete oldest if over)
    if (roadmapCache.size > 100) {
      const oldestKey = roadmapCache.keys().next().value;
      roadmapCache.delete(oldestKey);
    }

    res.json({
      career: normalizedCareer,
      sub_role: sub_role || null,
      sub_roles_available: subRoles,
      roadmap: result,
      cached: false,
    });
  } catch (error) {
    console.error("Career roadmap error:", error.message);
    res.status(500).json({
      error: {
        message: error.message || "Error generating career roadmap",
        status: 500,
      },
    });
  }
});

/**
 * POST /api/llm/precache-roadmap
 * Fire-and-forget: generates career roadmap in background and caches it.
 * Called when user saves profile or uploads CV so the result is ready
 * before they visit the Career Tips tab.
 */
router.post("/precache-roadmap", auth, async (req, res) => {
  try {
    const { id: user_id, user_type } = req.user;

    if (user_type !== "user") {
      return res.status(403).json({
        error: {
          message: "Only job seekers can access career roadmap",
          status: 403,
        },
      });
    }

    // Get user's preferred career from DB
    const userRes = await pool.query(
      "SELECT preferred_career FROM users WHERE user_id = $1",
      [user_id],
    );
    const preferred_career = userRes.rows[0]?.preferred_career;
    if (!preferred_career) {
      return res.json({ status: "skipped", reason: "No preferred career set" });
    }

    // Return immediately — generate in background
    res.json({ status: "generating" });

    // Fire-and-forget: generate roadmap and cache it
    try {
      const normalizedCareer = preferred_career
        .toUpperCase()
        .replace(/[\s-]/g, "-");
      if (!CAREER_CATEGORIES.includes(normalizedCareer)) return;

      const cvQuery = `
        SELECT c.extracted_text, c.skill_entities
        FROM cvs c
        WHERE c.user_id = $1 AND c.source = 'user'
        ORDER BY c.uploaded_at DESC LIMIT 1
      `;
      const cvResult = await pool.query(cvQuery, [user_id]);
      const cvText = cvResult.rows[0]?.extracted_text || "";
      if (!cvText) return; // No CV yet

      const cvSkills = cvResult.rows[0]?.skill_entities || [];
      const subRoles = CAREER_SUB_ROLES[normalizedCareer] || [];

      // Check cache first (avoid duplicate work)
      const cvChecksum = cvText.substring(0, 100);
      const cacheKey = `${user_id}:${normalizedCareer}:general:${cvChecksum}`;
      if (roadmapCache.has(cacheKey)) return; // Already cached

      console.log(
        `Pre-caching roadmap for user ${user_id} (${normalizedCareer})`,
      );

      const result = await callGroq(
        `You are an expert AI career coach. Analyze the user's resume/CV and their preferred career.

         Generate a comprehensive career development roadmap in JSON format:
         {
           "match_analysis": {
             "overall_match": number from 0-100,
             "summary": "2-3 sentence analysis of how their current profile matches the target career",
             "strengths": ["3-5 strengths from their CV relevant to this career"],
             "gaps": ["5-8 specific skills/knowledge gaps they need to fill"]
           },
           "roadmap": {
             "short_term": [{"title": "skill/course name", "description": "what to learn", "estimated_time": "2-4 weeks", "priority": "high/medium/low"}],
             "medium_term": [{"title": "", "description": "", "estimated_time": "1-3 months", "priority": ""}],
             "long_term": [{"title": "", "description": "", "estimated_time": "6-12 months", "priority": ""}]
           },
           "learning_resources": [
             {"type": "course/book/practice", "name": "resource name", "description": "brief description"}
           ],
           "milestones": ["5-8 actionable milestones to track progress"]
         }

         Be specific and actionable. Use real tools, courses, and technologies.
         Sub-roles for this career include: ${subRoles.join(", ") || "General"}`,
        `USER PROFILE:
         Preferred Career: ${normalizedCareer}
         Preferred Sub-Role: Not specified

         CV SKILLS DETECTED:
         ${cvSkills.length > 0 ? cvSkills.join(", ") : "No skills detected"}

         CV TEXT:
         ${cvText ? cvText.substring(0, 3000) : ""}`,
      );

      // Cache the result (valid for 5 minutes since pre-cached)
      roadmapCache.set(cacheKey, { data: result, timestamp: Date.now() });
      console.log(`Pre-cache complete for user ${user_id}`);
    } catch (bgErr) {
      console.error(
        `Pre-cache background error for user ${user_id}:`,
        bgErr.message,
      );
    }
  } catch (error) {
    console.error("Pre-cache error:", error.message);
    res.status(500).json({
      error: { message: "Error pre-caching roadmap", status: 500 },
    });
  }
});

module.exports = router;
