"""
FastAPI endpoint smoke tests for nlp-service/main.py
Run with: pytest test_main.py -v
"""

import pytest
import sys
import os

# Make sure we can import the service modules
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

# ---------------------------------------------------------------------------
# Try to import the FastAPI app; skip all tests if dependencies are missing
# ---------------------------------------------------------------------------
try:
    from fastapi.testclient import TestClient
    from main import app  # nlp-service/main.py

    client = TestClient(app)
    IMPORTS_OK = True
except Exception:
    IMPORTS_OK = False
    client = None

pytestmark = pytest.mark.skipif(
    not IMPORTS_OK,
    reason="FastAPI app or dependencies not available (run pip install -r requirements.txt first)"
)


# ---------------------------------------------------------------------------
# Health check
# ---------------------------------------------------------------------------

def test_health():
    res = client.get("/health")
    assert res.status_code == 200


# ---------------------------------------------------------------------------
# POST /api/parse/job
# ---------------------------------------------------------------------------

def test_parse_job_valid():
    payload = {
        "title": "Senior Python Developer",
        "company_name": "TechCorp",
        "description": (
            "We are looking for a Python developer with experience in FastAPI, "
            "PostgreSQL, Docker and machine learning."
        ),
    }
    res = client.post("/api/parse/job", json=payload)
    assert res.status_code == 200
    data = res.json()
    assert "required_skills" in data


def test_parse_job_missing_fields():
    res = client.post("/api/parse/job", json={"title": "No description"})
    assert res.status_code in (400, 422)


# ---------------------------------------------------------------------------
# POST /api/parse/cv  (multipart upload)
# ---------------------------------------------------------------------------

def test_parse_cv_missing_file():
    """Posting without a file should return 422 (validation error)."""
    res = client.post("/api/parse/cv")
    assert res.status_code == 422


# ---------------------------------------------------------------------------
# POST /api/match
# ---------------------------------------------------------------------------

def test_match_basic():
    payload = {
        "cv_text": "Experienced Python developer with skills in FastAPI and PostgreSQL.",
        "skills": ["python", "fastapi", "postgresql"],
        "job_description": "Looking for a Python developer experienced with FastAPI and databases.",
        "required_skills": ["python", "fastapi"],
    }
    res = client.post("/api/match", json=payload)
    assert res.status_code == 200
    data = res.json()
    assert "final_score" in data
    assert "is_eligible" in data
    assert 0.0 <= data["final_score"] <= 1.0


def test_match_empty_skills():
    payload = {
        "cv_text": "I am a recent graduate.",
        "skills": [],
        "job_description": "Senior Python developer required.",
        "required_skills": ["python", "django"],
    }
    res = client.post("/api/match", json=payload)
    assert res.status_code == 200
    data = res.json()
    assert "missing_skills" in data
    assert "python" in data["missing_skills"] or "django" in data["missing_skills"]


def test_match_no_required_skills():
    payload = {
        "cv_text": "Experienced Java developer.",
        "skills": ["java"],
        "job_description": "General software engineer role.",
        "required_skills": [],
    }
    res = client.post("/api/match", json=payload)
    assert res.status_code == 200
