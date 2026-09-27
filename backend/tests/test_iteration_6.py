"""
Iteration 6 backend tests:
  - Premium PENDING flow (subscribe -> pending, admin confirm/reject, non-admin 403)
  - Permanent likes (idempotent, no unlike, reward only once)
  - Video upload (mp4) round-trip via /api/files
  - AI assistant regressions (chat, tts, stt, auth-required)
  - Music search regression
"""
import io
import os
import struct
import uuid

import pytest
import requests
from dotenv import load_dotenv

load_dotenv("/app/frontend/.env")
BASE_URL = os.environ["EXPO_PUBLIC_BACKEND_URL"].rstrip("/")
API = f"{BASE_URL}/api"

DEMO = {"email": "demo@hello.app", "password": "secret123"}
ADMIN = {"email": "admin@hello.app", "password": "admin123"}
AISHA = {"email": "aisha@hello.app", "password": "secret123"}


def _auth(t):
    return {"Authorization": f"Bearer {t}"}


def _login(creds):
    r = requests.post(f"{API}/auth/login", json=creds, timeout=30)
    assert r.status_code == 200, r.text
    return r.json()["token"]


def _register_throwaway():
    tag = uuid.uuid4().hex[:10]
    payload = {
        "email": f"test_pending_{tag}@hello.app",
        "password": "secret123",
        "username": f"tp_{tag}",
        "name": "TEST pending",
        "country": "India",
    }
    r = requests.post(f"{API}/auth/register", json=payload, timeout=30)
    assert r.status_code == 200, r.text
    return r.json()["token"], r.json().get("user", {})


@pytest.fixture(scope="session")
def demo_token():
    return _login(DEMO)


@pytest.fixture(scope="session")
def admin_token():
    return _login(ADMIN)


@pytest.fixture(scope="session")
def aisha_token():
    return _login(AISHA)


# --------------------------- PREMIUM PENDING FLOW ---------------------------
class TestPremiumPendingFlow:
    def test_subscribe_returns_pending_and_does_not_activate(self):
        token, _ = _register_throwaway()
        r = requests.post(f"{API}/premium/subscribe", headers=_auth(token),
                          json={"method": "UPI", "reference": "test"}, timeout=30)
        assert r.status_code == 200, r.text
        j = r.json()
        assert j.get("status") == "pending", j
        # verify status endpoint reports pending + not premium
        s = requests.get(f"{API}/premium/status", headers=_auth(token), timeout=30).json()
        assert s["is_premium"] is False
        assert s["pending"] is True

    def test_non_admin_cannot_list_premium_requests(self, demo_token):
        r = requests.get(f"{API}/admin/premium/requests", headers=_auth(demo_token), timeout=30)
        assert r.status_code == 403, r.text

    def test_admin_can_confirm_and_user_becomes_premium(self, admin_token):
        # 1) new throwaway subscribes
        u_token, _ = _register_throwaway()
        sub = requests.post(f"{API}/premium/subscribe", headers=_auth(u_token),
                            json={"method": "UPI", "reference": "confirm-test"}, timeout=30)
        assert sub.status_code == 200 and sub.json()["status"] == "pending"

        # 2) admin lists and finds this user's request
        lst = requests.get(f"{API}/admin/premium/requests", headers=_auth(admin_token), timeout=30)
        assert lst.status_code == 200
        reqs = lst.json()["requests"]
        assert len(reqs) > 0

        me = requests.get(f"{API}/auth/me", headers=_auth(u_token), timeout=30).json()["user"]
        target = next((r for r in reqs if r["user"] and r["user"]["id"] == me["id"]), None)
        assert target is not None, "our pending request not returned by admin endpoint"

        # 3) confirm
        ok = requests.post(f"{API}/admin/premium/{target['id']}/confirm",
                           headers=_auth(admin_token), timeout=30)
        assert ok.status_code == 200 and ok.json()["status"] == "active", ok.text

        # 4) user is now premium, pending false
        s = requests.get(f"{API}/premium/status", headers=_auth(u_token), timeout=30).json()
        assert s["is_premium"] is True
        assert s["pending"] is False

    def test_admin_can_reject(self, admin_token):
        u_token, _ = _register_throwaway()
        sub = requests.post(f"{API}/premium/subscribe", headers=_auth(u_token),
                            json={"method": "UPI", "reference": "reject-test"}, timeout=30)
        assert sub.status_code == 200
        me = requests.get(f"{API}/auth/me", headers=_auth(u_token), timeout=30).json()["user"]
        reqs = requests.get(f"{API}/admin/premium/requests", headers=_auth(admin_token), timeout=30).json()["requests"]
        target = next((r for r in reqs if r["user"] and r["user"]["id"] == me["id"]), None)
        assert target is not None
        rej = requests.post(f"{API}/admin/premium/{target['id']}/reject",
                            headers=_auth(admin_token), timeout=30)
        assert rej.status_code == 200 and rej.json()["status"] == "rejected"
        # user still not premium
        s = requests.get(f"{API}/premium/status", headers=_auth(u_token), timeout=30).json()
        assert s["is_premium"] is False
        assert s["pending"] is False


# --------------------------- PERMANENT LIKES ---------------------------
class TestPermanentLikes:
    def test_like_is_permanent_and_reward_only_once(self, demo_token, aisha_token):
        # find a post owned by aisha that demo has not liked yet
        posts = requests.get(f"{API}/posts?skip=0&limit=30", headers=_auth(demo_token), timeout=30).json()["posts"]
        aisha_me = requests.get(f"{API}/auth/me", headers=_auth(aisha_token), timeout=30).json()["user"]
        target = next((p for p in posts if p["author"]["id"] == aisha_me["id"] and not p["liked_by_me"]), None)
        if not target:
            # unlike-friendly: use any non-owned post that's not already liked; else skip
            demo_me = requests.get(f"{API}/auth/me", headers=_auth(demo_token), timeout=30).json()["user"]
            target = next((p for p in posts if p["author"]["id"] != demo_me["id"] and not p["liked_by_me"]), None)
        if not target:
            pytest.skip("no unliked non-owned post available for demo")

        pid = target["id"]
        initial_count = target["likes_count"]

        # wallet before
        w0 = requests.get(f"{API}/wallet", headers=_auth(demo_token), timeout=30).json()
        bal0 = w0.get("balance", 0)

        r1 = requests.post(f"{API}/posts/{pid}/like", headers=_auth(demo_token), timeout=30)
        assert r1.status_code == 200, r1.text
        j1 = r1.json()
        assert j1["liked"] is True
        assert j1["likes_count"] == initial_count + 1
        assert j1["reward"] > 0, "first like should give a reward"

        # second call — no unlike, no reward
        r2 = requests.post(f"{API}/posts/{pid}/like", headers=_auth(demo_token), timeout=30)
        assert r2.status_code == 200
        j2 = r2.json()
        assert j2["liked"] is True
        assert j2["reward"] == 0
        assert j2["likes_count"] == j1["likes_count"], "unlike should not decrement count"

        # third call to be sure
        r3 = requests.post(f"{API}/posts/{pid}/like", headers=_auth(demo_token), timeout=30)
        assert r3.status_code == 200
        j3 = r3.json()
        assert j3["reward"] == 0
        assert j3["likes_count"] == j1["likes_count"]

        # wallet increased by exactly j1["reward"] (only once)
        w1 = requests.get(f"{API}/wallet", headers=_auth(demo_token), timeout=30).json()
        bal1 = w1.get("balance", 0)
        assert abs((bal1 - bal0) - j1["reward"]) < 1e-6, f"balance delta {bal1 - bal0} != reward {j1['reward']}"


# --------------------------- VIDEO UPLOAD ---------------------------
def _tiny_mp4_bytes() -> bytes:
    """Return a minimal (invalid but plausibly-shaped) mp4 blob: ftyp box + free box."""
    def box(tag: bytes, payload: bytes) -> bytes:
        size = 8 + len(payload)
        return struct.pack(">I", size) + tag + payload
    ftyp = box(b"ftyp", b"isom" + struct.pack(">I", 0x200) + b"isomiso2mp41")
    free = box(b"free", b"\x00" * 128)
    return ftyp + free


class TestVideoUpload:
    def test_mp4_upload_roundtrip(self, demo_token):
        data = _tiny_mp4_bytes()
        files = {"file": (f"TEST_video_{uuid.uuid4().hex[:6]}.mp4", io.BytesIO(data), "video/mp4")}
        r = requests.post(f"{API}/upload", headers=_auth(demo_token), files=files, timeout=60)
        assert r.status_code == 200, r.text
        j = r.json()
        assert j.get("path", "").endswith(".mp4"), j
        assert j.get("size") == len(data)

        get = requests.get(f"{API}/files/{j['path']}?token={demo_token}", timeout=30)
        assert get.status_code == 200, get.text
        assert get.content[:12] == data[:12]

    def test_video_post_create_or_daily_limit(self, demo_token):
        # demo is FREE — creating a video post may hit the 1-post/day cap; that's OK
        data = _tiny_mp4_bytes()
        up = requests.post(f"{API}/upload", headers=_auth(demo_token),
                           files={"file": ("TEST_v.mp4", io.BytesIO(data), "video/mp4")}, timeout=30)
        assert up.status_code == 200
        payload = {
            "media_path": up.json()["path"],
            "media_type": "video",
            "caption": f"TEST_video_iter6 {uuid.uuid4().hex[:6]}",
            "music": {"title": "Love", "artist": "Someone", "preview_url": "https://x/y.mp3"},
            "filter": "warm",
            "overlay_text": "hello video",
        }
        r = requests.post(f"{API}/posts", headers=_auth(demo_token), json=payload, timeout=30)
        if r.status_code == 403:
            # daily limit is acceptable for free tier
            assert "limit" in r.text.lower() or "daily" in r.text.lower(), r.text
            return
        assert r.status_code == 200, r.text
        j = r.json()
        assert j["media_type"] == "video"
        assert j.get("music", {}).get("title") == "Love"
        assert j.get("filter") == "warm"
        assert j.get("overlay_text") == "hello video"


# --------------------------- AI ASSISTANT ---------------------------
class TestAssistantRegression:
    def test_chat_requires_auth(self):
        r = requests.post(f"{API}/assistant/chat", json={"message": "hi", "history": []}, timeout=30)
        assert r.status_code in (401, 403)

    def test_chat_returns_reply_and_route_field(self, demo_token):
        r = requests.post(f"{API}/assistant/chat",
                          headers=_auth(demo_token),
                          json={"message": "open my wallet", "history": []},
                          timeout=60)
        assert r.status_code == 200, r.text
        j = r.json()
        assert isinstance(j.get("reply"), str) and len(j["reply"]) > 0
        assert "route" in j  # may be null

    def test_tts_returns_media_path(self, demo_token):
        r = requests.post(f"{API}/assistant/tts",
                          headers=_auth(demo_token),
                          json={"text": "hello world", "voice": "female"},
                          timeout=60)
        assert r.status_code == 200, r.text
        j = r.json()
        assert isinstance(j.get("media_path"), str) and j["media_path"].endswith(".mp3")
        get = requests.get(f"{API}/files/{j['media_path']}?token={demo_token}", timeout=30)
        assert get.status_code == 200

    def test_stt_returns_transcript(self, demo_token):
        # 1) synthesize a short mp3 via TTS
        tts = requests.post(f"{API}/assistant/tts",
                            headers=_auth(demo_token),
                            json={"text": "testing speech to text", "voice": "male"},
                            timeout=60).json()
        audio = requests.get(f"{API}/files/{tts['media_path']}?token={demo_token}", timeout=30).content
        assert len(audio) > 100

        files = {"file": ("clip.mp3", io.BytesIO(audio), "audio/mpeg")}
        r = requests.post(f"{API}/assistant/stt", headers=_auth(demo_token), files=files, timeout=60)
        assert r.status_code == 200, r.text
        j = r.json()
        # Backend contract returns {"text": "..."} (frontend transcribeAudio reads body.text)
        transcript = j.get("text") or j.get("transcript")
        assert isinstance(transcript, str) and len(transcript) > 0, j


# --------------------------- MUSIC REGRESSION ---------------------------
class TestMusicSearch:
    def test_music_search_returns_tracks_with_preview_url(self, demo_token):
        r = requests.get(f"{API}/music/search?q=love", headers=_auth(demo_token), timeout=30)
        assert r.status_code == 200
        j = r.json()
        tracks = j.get("tracks") or j.get("results") or []
        assert isinstance(tracks, list) and len(tracks) > 0
        has_preview = any(t.get("preview_url") for t in tracks)
        assert has_preview, f"no track had preview_url: {tracks[:2]}"
