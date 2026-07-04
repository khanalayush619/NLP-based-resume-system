/**
 * auth.test.js — Integration tests for /api/auth routes
 * Requires the DB to be running with a seeded test user.
 * Run with: npm test
 */

const request = require("supertest");
const app = require("../server"); // Express app export

// ─── POST /api/auth/register ──────────────────────────────────────────────────

describe("POST /api/auth/register", () => {
  const uniqueEmail = 	est_@example.com;

  test("registers a new candidate user and returns a token", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({
        name: "Test User",
        email: uniqueEmail,
        password: "Test1234!",
        user_type: "candidate",
      });
    expect([200, 201]).toContain(res.status);
    expect(res.body).toHaveProperty("token");
    expect(res.body.user).toHaveProperty("email", uniqueEmail);
  });

  test("rejects duplicate email registration", async () => {
    // Attempt to register the same email again
    const res = await request(app)
      .post("/api/auth/register")
      .send({
        name: "Test User",
        email: uniqueEmail,
        password: "Test1234!",
        user_type: "candidate",
      });
    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty("error");
  });

  test("rejects registration with missing fields", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ email: "incomplete@example.com" });
    expect(res.status).toBeGreaterThanOrEqual(400);
  });
});

// ─── POST /api/auth/login ─────────────────────────────────────────────────────

describe("POST /api/auth/login", () => {
  test("rejects login with wrong password", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "does-not-exist@example.com", password: "wrong" });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.body).toHaveProperty("error");
  });

  test("rejects login with missing fields", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "only-email@example.com" });
    expect(res.status).toBeGreaterThanOrEqual(400);
  });
});

// ─── GET /api/auth/me ─────────────────────────────────────────────────────────

describe("GET /api/auth/me", () => {
  test("returns 401 without token", async () => {
    const res = await request(app).get("/api/auth/me");
    expect(res.status).toBe(401);
  });

  test("returns 401 with invalid token", async () => {
    const res = await request(app)
      .get("/api/auth/me")
      .set("Authorization", "Bearer invalidtokenxyz");
    expect(res.status).toBe(401);
  });
});
