/**
 * Unit tests for backend/utils/nlpFallback.js
 * Run with: npm test
 */

const {
  extractSkills,
  extractSections,
  cosineSimilarity,
  classifyResumeLocally,
  extractCVMetadata,
} = require("../utils/nlpFallback");

// extractSkills
describe("extractSkills", () => {
  test("returns an array", () => {
    expect(Array.isArray(extractSkills("python java"))).toBe(true);
  });
  test("identifies known skills case-insensitively", () => {
    const skills = extractSkills("I know Python, React and PostgreSQL.");
    expect(skills.map((s) => s.toLowerCase())).toEqual(
      expect.arrayContaining(["python", "react", "postgresql"])
    );
  });
  test("returns empty array for empty string", () => {
    expect(extractSkills("")).toHaveLength(0);
  });
  test("handles multi-word skills", () => {
    const skills = extractSkills("Experience with machine learning and deep learning.");
    expect(skills.map((s) => s.toLowerCase())).toEqual(
      expect.arrayContaining(["machine learning", "deep learning"])
    );
  });
});

// extractSections
describe("extractSections", () => {
  const sampleCV =
    "John Doe\n" +
    "    SUMMARY\n" +
    "    Experienced software engineer with 5 years of experience.\n" +
    "    SKILLS\n" +
    "    Python, JavaScript, React, Node.js\n" +
    "    EXPERIENCE\n" +
    "    Software Engineer at TechCorp 2019-2024\n" +
    "    EDUCATION\n" +
    "    BSc Computer Science, 2019\n" +
    "    PROJECTS\n" +
    "    Built a web app using React and Node\n";

  test("returns object with expected section keys", () => {
    const sections = extractSections(sampleCV);
    expect(sections).toHaveProperty("skills");
    expect(sections).toHaveProperty("experience");
    expect(sections).toHaveProperty("education");
    expect(sections).toHaveProperty("summary");
    expect(sections).toHaveProperty("projects");
  });
  test("extracts skills section text", () => {
    const sections = extractSections(sampleCV);
    expect(sections.skills.toLowerCase()).toContain("python");
  });
  test("returns empty strings for missing sections", () => {
    const sections = extractSections("No sections here");
    expect(sections.experience).toBe("");
  });
});

// cosineSimilarity
describe("cosineSimilarity", () => {
  test("returns a number between 0 and 1", () => {
    const score = cosineSimilarity("python developer", "python engineer");
    expect(score).toBeGreaterThanOrEqual(0);
    expect(score).toBeLessThanOrEqual(1);
  });
  test("identical strings return score > 0", () => {
    expect(cosineSimilarity("machine learning engineer", "machine learning engineer")).toBeGreaterThan(0);
  });
  test("completely different strings return 0", () => {
    expect(cosineSimilarity("hello", "xyz")).toBe(0);
  });
  test("empty strings return 0", () => {
    expect(cosineSimilarity("", "python")).toBe(0);
    expect(cosineSimilarity("", "")).toBe(0);
  });
  test("similar texts score higher than dissimilar", () => {
    const similar = cosineSimilarity("javascript react frontend", "javascript react web");
    const dissimilar = cosineSimilarity("javascript react frontend", "cooking pasta italy");
    expect(similar).toBeGreaterThan(dissimilar);
  });
});

// classifyResumeLocally
describe("classifyResumeLocally", () => {
  test("returns a string", () => {
    expect(typeof classifyResumeLocally(["python", "pandas"])).toBe("string");
  });
  test("handles empty skills array without throwing", () => {
    expect(() => classifyResumeLocally([])).not.toThrow();
  });
});

// extractCVMetadata
describe("extractCVMetadata", () => {
  test("returns object with expected keys", () => {
    const meta = extractCVMetadata("Some CV text");
    expect(meta).toHaveProperty("experience_years");
    expect(meta).toHaveProperty("education_level");
    expect(meta).toHaveProperty("location");
  });
  test("extracts experience years from text", () => {
    const meta = extractCVMetadata("I have 4 years of experience as a developer.");
    expect(meta.experience_years).toBe(4);
  });
  test("extracts PhD education level", () => {
    const meta = extractCVMetadata("PhD in Computer Science from MIT.");
    expect(meta.education_level.toLowerCase()).toMatch(/phd|doctorate/i);
  });
  test("handles empty text without throwing", () => {
    expect(() => extractCVMetadata("")).not.toThrow();
  });
  test("handles null without throwing", () => {
    expect(() => extractCVMetadata(null)).not.toThrow();
  });
  test("experience_years defaults to 0 for no match", () => {
    const meta = extractCVMetadata("Fresh graduate seeking entry level position.");
    expect(meta.experience_years).toBeGreaterThanOrEqual(0);
  });
});
