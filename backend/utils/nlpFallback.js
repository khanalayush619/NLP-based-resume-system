const SKILLS_LIST = [
  "python", "java", "javascript", "typescript", "c++", "c#", "php", "ruby", "swift",
  "kotlin", "go", "rust", "scala", "r", "matlab", "html", "css", "react", "angular",
  "vue", "node", "express", "django", "flask", "fastapi", "spring", "laravel", "next.js",
  "tailwind", "bootstrap", "jquery", "webpack", "vite", "sql", "postgresql", "mysql",
  "mongodb", "redis", "sqlite", "oracle", "cassandra", "elasticsearch", "firebase",
  "aws", "azure", "gcp", "docker", "kubernetes", "jenkins", "git", "github", "gitlab",
  "linux", "nginx", "terraform", "machine learning", "deep learning", "nlp",
  "data analysis", "tensorflow", "pytorch", "scikit-learn", "pandas", "numpy",
  "matplotlib", "data science", "computer vision", "opencv", "visual studio code",
  "postman", "figma", "jira", "rest api", "graphql", "microservices", "agile",
  "scrum", "communication", "leadership", "teamwork", "project management"
];

const SECTION_HEADERS = {
  skills: [
    "skill", "technical skill", "core competenc", "technology", "tools",
    "expertise", "proficienc"
  ],
  projects: [
    "project", "personal project", "academic project", "work project",
    "portfolio", "development"
  ],
  experience: [
    "experience", "work experience", "employment", "work history",
    "professional experience", "internship"
  ],
  education: [
    "education", "academic", "qualification", "degree", "certification",
    "course"
  ],
  summary: [
    "summary", "objective", "profile", "about", "introduction", "overview"
  ]
};

/**
 * Extracts skills from text using SKILLS_LIST.
 */
function extractSkills(text) {
  if (!text) return [];
  const textLower = text.toLowerCase();
  return SKILLS_LIST.filter(skill => {
    // Escape regex characters just in case
    const escaped = skill.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
    // Match word boundaries or special handling for next.js, c++, c#
    if (skill === "c++") {
      return textLower.includes("c++");
    }
    if (skill === "c#") {
      return textLower.includes("c#");
    }
    if (skill === "next.js") {
      return textLower.includes("next.js") || textLower.includes("nextjs");
    }
    const regex = new RegExp(`\\b${escaped}\\b`, 'i');
    return regex.test(textLower);
  });
}

/**
 * Splits text into sections based on SECTION_HEADERS.
 */
function extractSections(text) {
  const sections = {
    skills: "",
    projects: "",
    experience: "",
    education: "",
    summary: "",
    other: ""
  };
  if (!text) return sections;

  const lines = text.split("\n");
  let currentSection = "other";

  for (const line of lines) {
    const lineLower = line.toLowerCase().trim();
    let detected = false;

    for (const [section, keywords] of Object.entries(SECTION_HEADERS)) {
      if (keywords.some(kw => lineLower.includes(kw))) {
        // Section headers are usually short lines
        if (lineLower.length < 50) {
          currentSection = section;
          detected = true;
          break;
        }
      }
    }

    if (!detected) {
      sections[currentSection] += line + "\n";
    }
  }

  return sections;
}

/**
 * Clean text by stripping URLs, emails, special characters, and double spaces.
 */
function cleanText(text) {
  if (!text) return "";
  let cleaned = text.replace(/http\S+|www\S+/gi, "");
  cleaned = cleaned.replace(/\S+@\S+/gi, "");
  cleaned = cleaned.replace(/[^a-zA-Z0-9\s#\+\.]/g, " ");
  cleaned = cleaned.replace(/\s+/g, " ");
  return cleaned.trim().toLowerCase();
}

/**
 * Calculates local cosine similarity between two texts based on word frequencies.
 */
function cosineSimilarity(text1, text2) {
  const c1 = cleanText(text1);
  const c2 = cleanText(text2);
  
  const words1 = c1.split(" ").filter(w => w.length > 2);
  const words2 = c2.split(" ").filter(w => w.length > 2);

  const freq1 = {};
  const freq2 = {};

  for (const w of words1) freq1[w] = (freq1[w] || 0) + 1;
  for (const w of words2) freq2[w] = (freq2[w] || 0) + 1;

  const allWords = new Set([...Object.keys(freq1), ...Object.keys(freq2)]);
  
  let dotProduct = 0;
  let mag1 = 0;
  let mag2 = 0;

  for (const w of allWords) {
    const v1 = freq1[w] || 0;
    const v2 = freq2[w] || 0;
    dotProduct += v1 * v2;
    mag1 += v1 * v1;
    mag2 += v2 * v2;
  }

  if (mag1 === 0 || mag2 === 0) return 0.0;
  return dotProduct / (Math.sqrt(mag1) * Math.sqrt(mag2));
}

/**
 * Classifies a CV category locally by matching it to predefined skill categories.
 */
function classifyResumeLocally(skills) {
  if (!skills || skills.length === 0) return "Software Engineering";
  
  // Categorize based on matched skills
  const categories = {
    "Web Development": ["javascript", "react", "html", "css", "angular", "vue", "next.js", "tailwind", "bootstrap", "jquery"],
    "Backend Development": ["node", "express", "django", "flask", "fastapi", "spring", "laravel", "sql", "postgresql", "mysql", "mongodb", "redis", "graphql", "microservices"],
    "Data Science": ["python", "r", "matlab", "pandas", "numpy", "matplotlib", "machine learning", "deep learning", "nlp", "tensorflow", "pytorch", "scikit-learn", "data analysis", "data science", "computer vision", "opencv"],
    "DevOps & Infrastructure": ["aws", "azure", "gcp", "docker", "kubernetes", "jenkins", "git", "github", "gitlab", "linux", "nginx", "terraform"]
  };

  let bestCategory = "Software Engineering";
  let maxMatches = 0;

  for (const [catName, catSkills] of Object.entries(categories)) {
    const matches = skills.filter(s => catSkills.includes(s.toLowerCase())).length;
    if (matches > maxMatches) {
      maxMatches = matches;
      bestCategory = catName;
    }
  }

  return bestCategory;
}

/**
 * Extracts candidate experience, education level, and location from text.
 */
function extractCVMetadata(text) {
  const result = {
    experience_years: 0,
    education_level: "Bachelors",
    location: "Unknown"
  };

  if (!text) return result;

  const textLower = text.toLowerCase();

  // 1. Education Level
  if (textLower.includes("phd") || textLower.includes("ph.d") || textLower.includes("doctor of philosophy") || textLower.includes("doctorate")) {
    result.education_level = "PhD";
  } else if (textLower.includes("masters") || textLower.includes("master of") || textLower.includes("m.s.") || textLower.includes("m.tech") || textLower.includes("mba") || textLower.includes("msc")) {
    result.education_level = "Masters";
  } else if (textLower.includes("bachelor") || textLower.includes("b.s.") || textLower.includes("b.tech") || textLower.includes("bca") || textLower.includes("bsc") || textLower.includes("b.e.")) {
    result.education_level = "Bachelors";
  } else if (textLower.includes("diploma") || textLower.includes("associate")) {
    result.education_level = "Associate/Diploma";
  } else {
    result.education_level = "Other";
  }

  // 2. Location
  const commonCities = ["kathmandu", "pokhara", "lalitpur", "bhaktapur", "biratnagar", "dharan", "butwal", "chitwan", "new york", "san francisco", "london", "boston", "seattle", "chicago", "austin", "dallas"];
  for (const city of commonCities) {
    if (new RegExp(`\\b${city}\\b`, 'i').test(textLower)) {
      result.location = city.charAt(0).toUpperCase() + city.slice(1);
      break;
    }
  }
  if (result.location === "Unknown") {
    // Look for standard City, State or City, Country format
    const locMatch = text.match(/([A-Z][a-zA-Z\s]+),\s*([A-Z]{2}|[A-Z][a-zA-Z]+)/);
    if (locMatch) {
      result.location = locMatch[0].trim();
    }
  }

  // 3. Experience (Years)
  const expMatches = textLower.match(/(\d+)\s*(?:\+|-)?\s*(?:years?|yrs?)\b/g);
  if (expMatches) {
    for (const match of expMatches) {
      const num = parseInt(match.match(/\d+/)[0]);
      if (num > result.experience_years && num < 40) {
        result.experience_years = num;
      }
    }
  }

  return result;
}

module.exports = {
  SKILLS_LIST,
  extractSkills,
  extractSections,
  cosineSimilarity,
  classifyResumeLocally,
  extractCVMetadata
};
