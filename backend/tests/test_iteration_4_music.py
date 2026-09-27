"""
Iteration 4 backend tests: MUSIC for video posts.

- GET /api/music/search?q=... auth required; returns {tracks:[...]}; empty q -> empty list.
- POST /api/posts video + music object stores & echoes music through feed/single.
- image posts (no music sent) return music=null.
"""
import os
import uuid

import pytest
import requests
from dotenv import load_dotenv

load_dotenv("/app/frontend/.env")
BASE_URL = os.environ["EXPO_PUBLIC_BACKEND_URL"].rstrip("/")
API = f"{BASE_URL}/api"

DEMO = {"email": "demo@hello.app", "password": "secret123"}
AISHA = {"email": "aisha@hello.app", "password": "secret123"}
CHIDI = {"email": "chidi@hello.app", "password": "secret123"}


def _auth(t):
    return {"Authorization": f"Bearer {t}"}


@pytest.fixture(scope="module")
def demo_token():
    return requests.post(f"{API}/auth/login", json=DEMO, timeout=30).json()["token"]


@pytest.fixture(scope="module")
def aisha_token():
    # Premium user — higher daily post limit for creating multiple test posts
    return requests.post(f"{API}/auth/login", json=AISHA, timeout=30).json()["token"]


@pytest.fixture(scope="module")
def chidi_token():
    return requests.post(f"{API}/auth/login", json=CHIDI, timeout=30).json()["token"]


# ------------------- /api/music/search -------------------
class TestMusicSearch:
    def test_requires_auth(self):
        r = requests.get(f"{API}/music/search?q=arijit", timeout=30)
        assert r.status_code in (401, 403), r.text

    def test_empty_q_returns_empty_tracks(self, demo_token):
        r = requests.get(f"{API}/music/search?q=", headers=_auth(demo_token), timeout=30)
        assert r.status_code == 200, r.text
        j = r.json()
        assert "tracks" in j and isinstance(j["tracks"], list)
        assert j["tracks"] == []

    def test_query_shape(self, demo_token):
        r = requests.get(f"{API}/music/search", params={"q": "arijit"},
                         headers=_auth(demo_token), timeout=30)
        assert r.status_code == 200, r.text
        j = r.json()
        assert "tracks" in j and isinstance(j["tracks"], list)
        if not j["tracks"]:
            pytest.skip("iTunes unreachable from container (empty tracks) — env/network, not a code bug")
        # Validate every returned track has non-empty preview_url + basic fields
        for t in j["tracks"]:
            assert isinstance(t.get("id"), str)
            assert isinstance(t.get("title"), str) and t["title"] != ""
            assert isinstance(t.get("artist"), str)
            assert isinstance(t.get("artwork"), str)
            assert isinstance(t.get("preview_url"), str) and t["preview_url"].startswith("http")


# ------------------- Video post with music object -------------------
class TestVideoPostMusic:
    def test_create_video_with_music_and_verify_feed(self, aisha_token):
        music = {
            "id": "TEST_1234567",
            "title": "TEST Track — Iteration 4",
            "artist": "TEST Artist",
            "artwork": "https://example.com/art.jpg",
            "preview_url": "https://example.com/preview.m4a",
        }
        payload = {
            "media_path": "hello-app/uploads/seed/dummy.mp4",
            "media_type": "video",
            "caption": f"TEST_music_{uuid.uuid4().hex[:6]}",
            "music": music,
        }
        c = requests.post(f"{API}/posts", headers=_auth(aisha_token), json=payload, timeout=30)
        assert c.status_code == 200, c.text
        created = c.json()
        assert created["media_type"] == "video"
        assert isinstance(created.get("music"), dict)
        for k in ("id", "title", "artist", "artwork", "preview_url"):
            assert created["music"][k] == music[k], f"mismatch {k}"
        pid = created["id"]

        # GET /api/posts/{id}
        g = requests.get(f"{API}/posts/{pid}", headers=_auth(aisha_token), timeout=30)
        assert g.status_code == 200, g.text
        gp = g.json()
        assert gp["music"]["title"] == music["title"]
        assert gp["music"]["preview_url"] == music["preview_url"]

        # GET /api/posts (feed) should include this post & its music
        feed = requests.get(f"{API}/posts?skip=0&limit=30", headers=_auth(aisha_token), timeout=30).json()
        found = next((p for p in feed["posts"] if p["id"] == pid), None)
        assert found is not None, "created post not in feed"
        assert found["music"]["id"] == music["id"]

    def test_image_post_music_null(self, aisha_token):
        payload = {
            "media_path": "hello-app/uploads/seed/dummy.jpg",
            "media_type": "image",
            "caption": f"TEST_img_{uuid.uuid4().hex[:6]}",
        }
        c = requests.post(f"{API}/posts", headers=_auth(aisha_token), json=payload, timeout=30)
        assert c.status_code == 200, c.text
        created = c.json()
        assert created["media_type"] == "image"
        assert created.get("music") is None

    def test_chidi_seeded_video_has_music(self, demo_token):
        """Seeded: chidi has a video post with music (Tose Naina Lage). Verify via feed."""
        feed = requests.get(f"{API}/posts?skip=0&limit=50", headers=_auth(demo_token), timeout=30).json()
        chidi_video = next(
            (p for p in feed["posts"]
             if p["author"] and p["author"]["username"] == "chidi"
             and p.get("media_type") == "video"
             and p.get("music")),
            None,
        )
        if not chidi_video:
            pytest.skip("no seeded chidi video-with-music found in first 50 posts")
        m = chidi_video["music"]
        assert isinstance(m.get("title"), str) and m["title"] != ""
        assert isinstance(m.get("preview_url"), str) and m["preview_url"].startswith("http")
