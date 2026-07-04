const express = require("express");
const router = express.Router();
const auth = require("../middleware/auth");
const pool = require("../config/database");
const bcrypt = require("bcryptjs");

// GET /api/users/:id/profile — Get user profile with CV data
router.get("/:id/profile", auth, async (req, res) => {
  try {
    const { id: requesterId, user_type } = req.user;
    const { id } = req.params;

    // Anyone can view a profile (both orgs and users)
    // First try users table
    let userQuery = `
      SELECT u.user_id, u.name, u.email, u.preferred_career, u.sub_role, u.created_at,
             c.cv_id, c.file_path, c.skill_entities, c.extracted_text,
             c.uploaded_at as cv_uploaded_at
      FROM users u
      LEFT JOIN cvs c ON u.user_id = c.user_id AND c.source = 'user'
      WHERE u.user_id = $1
    `;
    let userResult = await pool.query(userQuery, [id]);
    let role = "user";

    if (userResult.rows.length === 0) {
      // Try organisations table
      userQuery = `
        SELECT o.org_id, o.company_name as name, o.email, o.industry, o.created_at
        FROM organisations o
        WHERE o.org_id = $1
      `;
      userResult = await pool.query(userQuery, [id]);
      role = "organisation";
    }

    if (userResult.rows.length === 0) {
      return res.status(404).json({
        error: { message: "User not found", status: 404 },
      });
    }

    const profile = userResult.rows[0];
    const isOwnProfile = requesterId === id;

    res.json({
      profile: {
        id: role === "user" ? profile.user_id : profile.org_id,
        name: profile.name || profile.company_name,
        email: profile.email,
        role,
        industry: profile.industry || null,
        preferred_career: profile.preferred_career || null,
        sub_role: profile.sub_role || null,
        created_at: profile.created_at,
        is_own_profile: isOwnProfile,
        // Only include CV data if it's the user's own profile or an org viewing
        cv:
          role === "user"
            ? {
                cv_id: profile.cv_id,
                file_path: profile.file_path,
                skills: profile.skill_entities || [],
                extracted_text: profile.extracted_text
                  ? profile.extracted_text.substring(0, 500) +
                    (profile.extracted_text.length > 500 ? "..." : "")
                  : null,
                uploaded_at: profile.cv_uploaded_at,
                has_cv: !!profile.cv_id,
              }
            : null,
      },
    });
  } catch (error) {
    console.error("Error fetching profile:", error);
    res.status(500).json({
      error: { message: "Error fetching profile", status: 500 },
    });
  }
});

// PUT /api/users/profile — Update own profile
router.put("/profile", auth, async (req, res) => {
  try {
    const { id, user_type, email } = req.user;
    const { name, current_password, new_password, preferred_career, sub_role } =
      req.body;

    if (
      !name &&
      !new_password &&
      preferred_career === undefined &&
      sub_role === undefined
    ) {
      return res.status(400).json({
        error: {
          message:
            "Nothing to update. Provide name, new_password, preferred_career, or sub_role.",
          status: 400,
        },
      });
    }

    if (user_type === "user") {
      // Update users table — build dynamic SET clause
      const updates = [];
      const values = [];
      let paramIndex = 1;

      if (name) {
        updates.push(`name = $${paramIndex++}`);
        values.push(name);
      }
      if (preferred_career !== undefined) {
        updates.push(`preferred_career = $${paramIndex++}`);
        values.push(preferred_career || null);
      }
      if (sub_role !== undefined) {
        updates.push(`sub_role = $${paramIndex++}`);
        values.push(sub_role || null);
      }
      if (new_password) {
        if (!current_password) {
          return res.status(400).json({
            error: {
              message: "Current password is required to change password",
              status: 400,
            },
          });
        }
        const userResult = await pool.query(
          "SELECT password FROM users WHERE user_id = $1",
          [id],
        );
        const isValid = await bcrypt.compare(
          current_password,
          userResult.rows[0].password,
        );
        if (!isValid) {
          return res.status(401).json({
            error: { message: "Current password is incorrect", status: 401 },
          });
        }
        const salt = await bcrypt.genSalt(10);
        const hashed = await bcrypt.hash(new_password, salt);
        updates.push(`password = $${paramIndex++}`);
        values.push(hashed);
      }

      if (updates.length > 0) {
        values.push(id);
        await pool.query(
          `UPDATE users SET ${updates.join(", ")} WHERE user_id = $${paramIndex}`,
          values,
        );
      }
    } else {
      // Update organisations table
      if (name) {
        await pool.query(
          "UPDATE organisations SET company_name = $1 WHERE org_id = $2",
          [name, id],
        );
      }
      if (new_password) {
        if (!current_password) {
          return res.status(400).json({
            error: {
              message: "Current password is required to change password",
              status: 400,
            },
          });
        }
        const orgResult = await pool.query(
          "SELECT password FROM organisations WHERE org_id = $1",
          [id],
        );
        const isValid = await bcrypt.compare(
          current_password,
          orgResult.rows[0].password,
        );
        if (!isValid) {
          return res.status(401).json({
            error: { message: "Current password is incorrect", status: 401 },
          });
        }
        const salt = await bcrypt.genSalt(10);
        const hashed = await bcrypt.hash(new_password, salt);
        await pool.query(
          "UPDATE organisations SET password = $1 WHERE org_id = $2",
          [hashed, id],
        );
      }
    }

    res.json({
      message: "Profile updated successfully",
      user: {
        id,
        name,
        email,
        user_type,
      },
    });
  } catch (error) {
    console.error("Error updating profile:", error);
    res.status(500).json({
      error: { message: "Error updating profile", status: 500 },
    });
  }
});

module.exports = router;
