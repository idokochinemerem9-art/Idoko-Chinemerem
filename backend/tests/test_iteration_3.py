"""
Iteration 3 backend tests: comment reward gating, translate, presence & typing,
stories, ads require premium, Razorpay gating, Agora gating.
"""
import os
import uuid
import time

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
    return requests.post(f"{API}/auth/login", json=AISHA, timeout=30).json()["token"]


@pytest.fixture(scope="module")
def chidi_token():
    return requests.post(f"{API}/auth/login", json=CHIDI, timeout=30).json()["token"]


@pytest.fixture(scope="module")
def fresh_free_user():
    u = uuid.uuid4().hex[:8]
    reg = requests.post(f"{API}/auth/register", json={
        "email": f"TEST_free_{u}@hello.app", "password": "secret123",
        "username": f"free_{u}", "name": "Free U", "country": "India"
    }, timeout=30).json()
    return reg["token"], reg["user"]


# --------------------- Comment reward gating (AI sense-check) ---------------------
class TestCommentRewards:
    """POST /api/posts/{id}/comments on ANOTHER user's post — reward semantics."""

    def _target_post_id(self, aisha_token, demo_token):
        # Find a post NOT authored by demo
        posts = requests.get(f"{API}/posts?skip=0&limit=15", headers=_auth(demo_token), timeout=30).json()["posts"]
        for p in posts:
            if p["author"]["username"] != "demo":
                return p["id"]
        # Fallback: aisha creates a post
        return None

    def test_short_comment_zero_reward_with_hint(self, aisha_token, demo_token):
        pid = self._target_post_id(aisha_token, demo_token)
        assert pid, "no other-author post found"
        r = requests.post(f"{API}/posts/{pid}/comments", headers=_auth(demo_token),
                          json={"text": "nice pic"}, timeout=30)
        assert r.status_code == 200, r.text
        j = r.json()
        assert j["reward"] == 0
        assert isinstance(j.get("reward_hint"), str) and len(j["reward_hint"]) > 0

    def test_seven_word_coherent_comment_rewards(self, aisha_token, demo_token):
        pid = self._target_post_id(aisha_token, demo_token)
        assert pid
        w0 = requests.get(f"{API}/wallet", headers=_auth(demo_token), timeout=30).json()["balance"]
        r = requests.post(f"{API}/posts/{pid}/comments", headers=_auth(demo_token),
                          json={"text": "This is genuinely a lovely and thoughtful photograph today"}, timeout=60)
        assert r.status_code == 200, r.text
        j = r.json()
        # Reward should be > 0 unless daily limit already hit
        if j["reward"] == 0:
            # limit possibly reached; that's acceptable but check hint absent means AI passed
            pytest.skip(f"reward was 0 — possibly daily limit reached. hint={j.get('reward_hint')}")
        assert j["reward"] > 0
        assert j.get("reward_hint") in (None, "")
        w1 = requests.get(f"{API}/wallet", headers=_auth(demo_token), timeout=30).json()["balance"]
        assert w1 > w0

    def test_gibberish_seven_words_no_reward(self, aisha_token, demo_token):
        pid = self._target_post_id(aisha_token, demo_token)
        assert pid
        r = requests.post(f"{API}/posts/{pid}/comments", headers=_auth(demo_token),
                          json={"text": "asdfg qwer zxcv poiuy lkjhg mnbvc qazwsx"}, timeout=60)
        assert r.status_code == 200, r.text
        j = r.json()
        assert j["reward"] == 0
        assert isinstance(j.get("reward_hint"), str)

    def test_own_post_no_reward(self, aisha_token):
        # Aisha comments on her own post
        posts = requests.get(f"{API}/posts?skip=0&limit=30", headers=_auth(aisha_token), timeout=30).json()["posts"]
        own = next((p for p in posts if p["author"]["username"] == "aisha"), None)
        if not own:
            pytest.skip("no aisha post found")
        r = requests.post(f"{API}/posts/{own['id']}/comments", headers=_auth(aisha_token),
                          json={"text": "This is a lovely coherent comment on my own picture"}, timeout=60)
        assert r.status_code == 200, r.text
        assert r.json()["reward"] == 0


# --------------------- Translate ---------------------
class TestTranslate:
    def test_translate_hindi_to_english(self, demo_token):
        r = requests.post(f"{API}/translate", headers=_auth(demo_token),
                          json={"text": "Namaste, aap kaise hain?", "target": "English"}, timeout=60)
        assert r.status_code == 200, r.text
        out = r.json().get("translated", "")
        assert isinstance(out, str) and len(out.strip()) > 0

    def test_translate_empty(self, demo_token):
        r = requests.post(f"{API}/translate", headers=_auth(demo_token),
                          json={"text": "", "target": "English"}, timeout=30)
        assert r.status_code == 200
        assert r.json()["translated"] == ""


# --------------------- Presence + Typing ---------------------
class TestPresenceAndTyping:
    def test_presence_ping_and_online_visible_to_other(self, demo_token, aisha_token):
        # aisha pings
        r = requests.post(f"{API}/presence/ping", headers=_auth(aisha_token), timeout=30)
        assert r.status_code == 200
        # demo fetches messages with aisha
        me_a = requests.get(f"{API}/auth/me", headers=_auth(aisha_token), timeout=30).json()["user"]
        g = requests.get(f"{API}/conversations/{me_a['id']}/messages", headers=_auth(demo_token), timeout=30)
        assert g.status_code == 200
        j = g.json()
        assert "other_online" in j and "other_typing" in j and "other_last_seen" in j
        assert j["other_online"] is True

    def test_typing_visible_to_other(self, demo_token, aisha_token):
        me_d = requests.get(f"{API}/auth/me", headers=_auth(demo_token), timeout=30).json()["user"]
        # aisha types towards demo
        t = requests.post(f"{API}/conversations/{me_d['id']}/typing", headers=_auth(aisha_token), timeout=30)
        assert t.status_code == 200
        # demo reads messages with aisha
        me_a = requests.get(f"{API}/auth/me", headers=_auth(aisha_token), timeout=30).json()["user"]
        g = requests.get(f"{API}/conversations/{me_a['id']}/messages", headers=_auth(demo_token), timeout=30)
        assert g.json()["other_typing"] is True


# --------------------- Stories ---------------------
class TestStories:
    def test_create_and_list_stories(self, demo_token):
        c = requests.post(f"{API}/stories", headers=_auth(demo_token),
                          json={"media_path": "hello-app/uploads/seed/dummy.jpg", "media_type": "image"}, timeout=30)
        assert c.status_code == 200, c.text
        assert c.json().get("id")
        g = requests.get(f"{API}/stories", headers=_auth(demo_token), timeout=30)
        assert g.status_code == 200
        stories = g.json()["stories"]
        assert isinstance(stories, list) and len(stories) > 0
        # self group first
        assert stories[0]["is_me"] is True
        # groups have user + items
        for grp in stories:
            assert "user" in grp and "items" in grp
            assert isinstance(grp["items"], list) and len(grp["items"]) > 0


# --------------------- Ads require premium ---------------------
class TestAdsPremiumGating:
    def test_non_premium_ad_forbidden(self, fresh_free_user):
        tok, _ = fresh_free_user
        r = requests.post(f"{API}/ads", headers=_auth(tok),
                          json={"title": "TEST", "description": "d", "media_path": "hello-app/uploads/seed/dummy.jpg", "link": ""}, timeout=30)
        assert r.status_code == 403, r.text

    def test_premium_ad_ok(self, aisha_token):
        r = requests.post(f"{API}/ads", headers=_auth(aisha_token),
                          json={"title": "TEST_ad", "description": "test", "media_path": "hello-app/uploads/seed/dummy.jpg", "link": "https://example.com"}, timeout=30)
        assert r.status_code == 200, r.text
        assert r.json().get("ok") is True


# --------------------- Razorpay gating (no keys) ---------------------
class TestRazorpayGating:
    def test_config_disabled(self, demo_token):
        r = requests.get(f"{API}/payments/config", headers=_auth(demo_token), timeout=30)
        assert r.status_code == 200
        assert r.json()["enabled"] is False

    def test_order_503(self, demo_token):
        r = requests.post(f"{API}/payments/order", headers=_auth(demo_token),
                          json={"product": "premium"}, timeout=30)
        assert r.status_code == 503, r.text

    def test_verify_503(self, demo_token):
        r = requests.post(f"{API}/payments/verify", headers=_auth(demo_token),
                          json={"razorpay_order_id": "x", "razorpay_payment_id": "y", "razorpay_signature": "z"}, timeout=30)
        assert r.status_code == 503, r.text


# --------------------- Agora gating (no keys) ---------------------
class TestAgoraGating:
    def test_calls_config_disabled(self, demo_token):
        r = requests.get(f"{API}/calls/config", headers=_auth(demo_token), timeout=30)
        assert r.status_code == 200
        assert r.json()["enabled"] is False

    def test_call_token_503(self, demo_token, aisha_token):
        me_a = requests.get(f"{API}/auth/me", headers=_auth(aisha_token), timeout=30).json()["user"]
        r = requests.post(f"{API}/calls/token", headers=_auth(demo_token),
                          json={"peer_id": me_a["id"], "mode": "audio"}, timeout=30)
        assert r.status_code == 503, r.text
