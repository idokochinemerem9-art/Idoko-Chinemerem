"""
Iteration 5 tests: media fix, profile editing, follow lists, post effects, AI assistant.
"""
import os
import re
import uuid

import pytest
import requests
from dotenv import load_dotenv

load_dotenv("/app/frontend/.env")
BASE_URL = os.environ["EXPO_PUBLIC_BACKEND_URL"].rstrip("/")
API = f"{BASE_URL}/api"

DEMO = {"email": "demo@hello.app", "password": "secret123"}
AISHA = {"email": "aisha@hello.app", "password": "secret123"}


def _auth(t):
    return {"Authorization": f"Bearer {t}"}


@pytest.fixture(scope="session")
def demo_token():
    r = requests.post(f"{API}/auth/login", json=DEMO, timeout=30)
    assert r.status_code == 200, r.text
    return r.json()["token"]


@pytest.fixture(scope="session")
def aisha_token():
    r = requests.post(f"{API}/auth/login", json=AISHA, timeout=30)
    assert r.status_code == 200, r.text
    return r.json()["token"]


@pytest.fixture(scope="session")
def demo_user(demo_token):
    return requests.get(f"{API}/auth/me", headers=_auth(demo_token), timeout=30).json()["user"]


# ---------------------- MEDIA FIX (no 404s) ----------------------
class TestMediaFix:
    def test_all_seeded_post_media_resolves(self, demo_token):
        r = requests.get(f"{API}/posts?skip=0&limit=30", headers=_auth(demo_token), timeout=30)
        assert r.status_code == 200
        posts = r.json()["posts"]
        assert len(posts) > 0, "no seeded posts"
        fails = []
        for p in posts:
            # Skip posts created by prior TEST runs (they use dummy seed paths that don't exist)
            cap = p.get("caption") or ""
            if cap.startswith("TEST_") or cap.startswith("TEST "):
                continue
            path = p.get("media_path")
            if not path:
                continue
            url = f"{API}/files/{path}?token={demo_token}"
            resp = requests.get(url, timeout=30, stream=True)
            ct = resp.headers.get("content-type", "")
            if resp.status_code != 200 or not (ct.startswith("image/") or ct.startswith("video/")):
                fails.append((p["id"], path, resp.status_code, ct))
        assert not fails, f"broken post media: {fails}"

    def test_all_seeded_author_avatars_resolve(self, demo_token):
        r = requests.get(f"{API}/posts?skip=0&limit=30", headers=_auth(demo_token), timeout=30)
        posts = r.json()["posts"]
        seen = set()
        fails = []
        for p in posts:
            a = p.get("author") or {}
            ap = a.get("avatar_path")
            if not ap or ap in seen:
                continue
            seen.add(ap)
            resp = requests.get(f"{API}/files/{ap}?token={demo_token}", timeout=30, stream=True)
            ct = resp.headers.get("content-type", "")
            if resp.status_code != 200 or not ct.startswith("image/"):
                fails.append((a.get("username"), ap, resp.status_code, ct))
        assert not fails, f"broken avatars: {fails}"

    def test_all_seeded_stories_media_resolves(self, demo_token):
        r = requests.get(f"{API}/stories", headers=_auth(demo_token), timeout=30)
        assert r.status_code == 200
        j = r.json()
        # stories endpoint may return {"users":[...]} with each having stories
        buckets = j.get("users") or j.get("stories") or []
        assert len(buckets) > 0, f"no stories seeded: {j}"
        fails = []
        for b in buckets:
            stories = b.get("stories") if isinstance(b, dict) and "stories" in b else [b]
            for s in stories:
                mp = (s or {}).get("media_path")
                if not mp:
                    continue
                resp = requests.get(f"{API}/files/{mp}?token={demo_token}", timeout=30, stream=True)
                ct = resp.headers.get("content-type", "")
                if resp.status_code != 200 or not (ct.startswith("image/") or ct.startswith("video/")):
                    fails.append((mp, resp.status_code, ct))
        assert not fails, f"broken story media: {fails}"


# ---------------------- PROFILE EDITING ----------------------
class TestProfileEditing:
    def test_patch_me_all_new_fields(self, demo_token):
        payload = {
            "name": "Demo User",
            "bio": "TEST bio iter5",
            "location": "Bengaluru, IN",
            "website": "https://demo.example.com",
            "is_private": True,
            "language": "hi",
        }
        r = requests.patch(f"{API}/auth/me", headers=_auth(demo_token), json=payload, timeout=30)
        assert r.status_code == 200, r.text
        u = r.json()["user"]
        for k, v in payload.items():
            assert u.get(k) == v, f"{k} not persisted: got {u.get(k)}"

        # verify via GET /me
        me = requests.get(f"{API}/auth/me", headers=_auth(demo_token), timeout=30).json()["user"]
        for k, v in payload.items():
            assert me.get(k) == v

        # verify via GET /users/{id}
        uid = me["id"]
        prof = requests.get(f"{API}/users/{uid}", headers=_auth(demo_token), timeout=30).json()
        for k in ("name", "bio", "location", "website"):
            assert prof.get(k) == payload[k], f"users/{{id}} missing {k}: {prof.get(k)}"

        # Reset is_private for other tests
        requests.patch(f"{API}/auth/me", headers=_auth(demo_token), json={"is_private": False}, timeout=30)

    def test_avatar_path_update(self, demo_token):
        r = requests.patch(f"{API}/auth/me", headers=_auth(demo_token),
                           json={"avatar_path": "hello-app/uploads/seed/dummy.jpg"}, timeout=30)
        assert r.status_code == 200
        assert r.json()["user"]["avatar_path"] == "hello-app/uploads/seed/dummy.jpg"


# ---------------------- FOLLOW LISTS ----------------------
class TestFollowLists:
    def test_demo_following_contains_seeded(self, demo_token, demo_user):
        r = requests.get(f"{API}/users/{demo_user['id']}/following", headers=_auth(demo_token), timeout=30)
        assert r.status_code == 200
        users = r.json()["users"]
        unames = {u.get("username") for u in users}
        assert {"aisha", "chidi", "maya"}.issubset(unames), f"expected demo to follow aisha/chidi/maya, got {unames}"
        for u in users:
            assert "is_following" in u and "is_me" in u
        # Since these are people demo follows, is_following should be True
        for u in users:
            if u["username"] in {"aisha", "chidi", "maya"}:
                assert u["is_following"] is True

    def test_aisha_followers_contains_demo(self, demo_token, aisha_token):
        aisha_id = requests.get(f"{API}/auth/me", headers=_auth(aisha_token), timeout=30).json()["user"]["id"]
        r = requests.get(f"{API}/users/{aisha_id}/followers", headers=_auth(demo_token), timeout=30)
        assert r.status_code == 200
        users = r.json()["users"]
        unames = {u.get("username") for u in users}
        assert "demo" in unames, f"expected demo in aisha's followers, got {unames}"
        for u in users:
            assert "is_following" in u and "is_me" in u
            if u["username"] == "demo":
                assert u["is_me"] is True


# ---------------------- POST EFFECTS ----------------------
class TestPostEffects:
    def test_create_post_with_overlay_and_filter(self, aisha_token):
        payload = {
            "media_path": "hello-app/uploads/seed/dummy.jpg",
            "media_type": "image",
            "caption": "TEST_effects_iter5",
            "overlay_text": "hello world overlay",
            "filter": "warm",
        }
        cr = requests.post(f"{API}/posts", headers=_auth(aisha_token), json=payload, timeout=30)
        if cr.status_code == 403:
            pytest.skip("aisha hit post-limit today")
        assert cr.status_code == 200, cr.text
        j = cr.json()
        assert j["overlay_text"] == "hello world overlay"
        assert j["filter"] == "warm"
        pid = j["id"]

        # GET /posts/{id}
        g = requests.get(f"{API}/posts/{pid}", headers=_auth(aisha_token), timeout=30)
        assert g.status_code == 200
        gj = g.json()
        assert gj["overlay_text"] == "hello world overlay"
        assert gj["filter"] == "warm"

        # GET /posts feed - find and check
        feed = requests.get(f"{API}/posts?skip=0&limit=30", headers=_auth(aisha_token), timeout=30).json()["posts"]
        found = next((p for p in feed if p["id"] == pid), None)
        assert found is not None
        assert found["overlay_text"] == "hello world overlay"
        assert found["filter"] == "warm"


# ---------------------- AI ASSISTANT ----------------------
class TestAssistant:
    def test_chat_general_question(self, demo_token):
        r = requests.post(f"{API}/assistant/chat", headers=_auth(demo_token),
                          json={"message": "hi, what can you help me with?", "history": []}, timeout=90)
        assert r.status_code == 200, r.text
        j = r.json()
        assert "reply" in j and isinstance(j["reply"], str) and len(j["reply"].strip()) > 0
        assert "route" in j

    def test_chat_navigation_intent_wallet(self, demo_token):
        r = requests.post(f"{API}/assistant/chat", headers=_auth(demo_token),
                          json={"message": "open my wallet please", "history": []}, timeout=90)
        assert r.status_code == 200, r.text
        j = r.json()
        # Route must be one of whitelist OR null; for wallet intent expect wallet route
        VALID = {"/(tabs)/index", "/(tabs)/wallet", "/(tabs)/roast", "/(tabs)/profile", "/create-post",
                 "/search", "/marketplace", "/partner", "/premium", "/settings", "/edit-profile", "/messages"}
        assert j["route"] is None or j["route"] in VALID
        # Not strict on exact route (LLM may vary) but should be wallet-ish or None-acceptable.
        # However problem statement explicitly says 'open my wallet' should return /(tabs)/wallet
        assert j["route"] == "/(tabs)/wallet", f"expected wallet route, got {j['route']}. Reply: {j['reply']}"

    def test_tts_returns_playable_mp3(self, demo_token):
        for voice in ("male", "female"):
            r = requests.post(f"{API}/assistant/tts", headers=_auth(demo_token),
                              json={"text": "Hello from iteration five test", "voice": voice}, timeout=60)
            assert r.status_code == 200, f"tts {voice}: {r.text}"
            mp = r.json().get("media_path")
            assert mp and mp.endswith(".mp3")
            # Fetch via /api/files
            f = requests.get(f"{API}/files/{mp}?token={demo_token}", timeout=30)
            assert f.status_code == 200
            assert "audio/mpeg" in f.headers.get("content-type", ""), f.headers
            assert len(f.content) > 500  # non-trivial mp3

    def test_tts_empty_text_rejected(self, demo_token):
        r = requests.post(f"{API}/assistant/tts", headers=_auth(demo_token),
                          json={"text": "   ", "voice": "female"}, timeout=30)
        assert r.status_code == 400

    def test_stt_roundtrip(self, demo_token):
        # Generate TTS mp3 -> download -> post back to STT
        r = requests.post(f"{API}/assistant/tts", headers=_auth(demo_token),
                          json={"text": "Testing speech to text pipeline", "voice": "female"}, timeout=60)
        assert r.status_code == 200
        mp = r.json()["media_path"]
        f = requests.get(f"{API}/files/{mp}?token={demo_token}", timeout=30)
        assert f.status_code == 200
        audio_bytes = f.content

        stt = requests.post(
            f"{API}/assistant/stt",
            headers=_auth(demo_token),
            files={"file": ("clip.mp3", audio_bytes, "audio/mpeg")},
            timeout=90,
        )
        assert stt.status_code == 200, stt.text
        j = stt.json()
        assert "text" in j and isinstance(j["text"], str) and len(j["text"].strip()) > 0

    def test_assistant_endpoints_require_auth(self):
        assert requests.post(f"{API}/assistant/chat", json={"message": "hi"}, timeout=30).status_code in (401, 403)
        assert requests.post(f"{API}/assistant/tts", json={"text": "hi"}, timeout=30).status_code in (401, 403)


# ---------------------- REGRESSION SANITY ----------------------
class TestRegression:
    def test_translate_still_works(self, demo_token):
        r = requests.post(f"{API}/translate", headers=_auth(demo_token),
                          json={"text": "hello friend", "target_language": "hi"}, timeout=60)
        assert r.status_code == 200, r.text
        assert "translated" in r.json() or "text" in r.json()

    def test_razorpay_503_no_keys(self, demo_token):
        r = requests.post(f"{API}/payments/razorpay/order", headers=_auth(demo_token),
                          json={"amount": 199}, timeout=30)
        assert r.status_code in (503, 404), r.status_code

    def test_agora_503_no_keys(self, demo_token):
        r = requests.post(f"{API}/calls/token", headers=_auth(demo_token),
                          json={"channel": "test"}, timeout=30)
        assert r.status_code in (503, 404, 422), r.status_code
