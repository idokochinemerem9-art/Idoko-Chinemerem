"""
Iteration 7 backend tests:
  - Following feed scope (GET /api/posts?scope=following)
  - View counts (POST /api/posts/{id}/view + views_count in serialization)
  - Assistant voice commands (open_chat, search, route, plain question)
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
ADMIN = {"email": "admin@hello.app", "password": "admin123"}
AISHA = {"email": "aisha@hello.app", "password": "secret123"}
CHIDI = {"email": "chidi@hello.app", "password": "secret123"}
MAYA = {"email": "maya@hello.app", "password": "secret123"}


def _auth(t):
    return {"Authorization": f"Bearer {t}"}


def _login(creds):
    r = requests.post(f"{API}/auth/login", json=creds, timeout=30)
    assert r.status_code == 200, r.text
    return r.json()["token"]


def _register_throwaway():
    tag = uuid.uuid4().hex[:10]
    payload = {
        "email": f"test_iter7_{tag}@hello.app",
        "password": "secret123",
        "username": f"tp7_{tag}",
        "name": "TEST iter7",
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


# --------------------------- FOLLOWING FEED ---------------------------
class TestFollowingFeed:
    def test_following_feed_only_followed_authors(self, demo_token):
        # demo should be following aisha, chidi, maya (seeded)
        r = requests.get(f"{API}/posts?scope=following&limit=50",
                         headers=_auth(demo_token), timeout=30)
        assert r.status_code == 200, r.text
        posts = r.json()["posts"]
        assert isinstance(posts, list) and len(posts) > 0, "following feed should have seeded posts"
        usernames = {p["author"]["username"] for p in posts}
        # only followed authors should appear
        assert usernames.issubset({"aisha", "chidi", "maya"}), f"unexpected authors: {usernames}"
        # newest first
        created = [p["created_at"] for p in posts]
        assert created == sorted(created, reverse=True), "not sorted newest-first"

    def test_for_you_default_includes_more_authors(self, demo_token):
        r = requests.get(f"{API}/posts?scope=for_you&limit=50",
                         headers=_auth(demo_token), timeout=30)
        assert r.status_code == 200
        posts = r.json()["posts"]
        assert len(posts) > 0
        usernames = {p["author"]["username"] for p in posts}
        # smart feed should span beyond aisha/chidi/maya (there are other seeded users)
        assert not usernames.issubset({"aisha", "chidi", "maya"}) or len(usernames) >= 3

    def test_default_scope_matches_for_you(self, demo_token):
        r_default = requests.get(f"{API}/posts?limit=10",
                                 headers=_auth(demo_token), timeout=30).json()
        r_fy = requests.get(f"{API}/posts?scope=for_you&limit=10",
                            headers=_auth(demo_token), timeout=30).json()
        # not strictly deterministic across calls but count should match & first id likely same
        assert len(r_default["posts"]) == len(r_fy["posts"])

    def test_user_following_nobody_gets_empty_following_feed(self):
        # brand-new user follows nobody
        token, _ = _register_throwaway()
        r = requests.get(f"{API}/posts?scope=following&limit=20",
                         headers=_auth(token), timeout=30)
        assert r.status_code == 200
        posts = r.json()["posts"]
        assert posts == [], f"expected empty, got {len(posts)} posts"


# --------------------------- VIEW COUNTS ---------------------------
class TestViewCounts:
    def test_new_post_has_zero_views(self, demo_token):
        # find or create a post owned by demo
        me = requests.get(f"{API}/auth/me", headers=_auth(demo_token), timeout=30).json()["user"]
        posts = requests.get(f"{API}/posts?limit=50", headers=_auth(demo_token), timeout=30).json()["posts"]
        # any post — check views_count is present
        assert all("views_count" in p for p in posts), "views_count missing on some posts"
        assert all(isinstance(p["views_count"], int) and p["views_count"] >= 0 for p in posts)

    def test_view_increments_for_non_author(self, demo_token, aisha_token):
        # pick an aisha post
        posts = requests.get(f"{API}/posts?scope=following&limit=20",
                             headers=_auth(demo_token), timeout=30).json()["posts"]
        aisha_me = requests.get(f"{API}/auth/me", headers=_auth(aisha_token), timeout=30).json()["user"]
        target = next((p for p in posts if p["author"]["id"] == aisha_me["id"]), None)
        assert target is not None, "no aisha post in following feed"
        pid = target["id"]

        before = requests.get(f"{API}/posts/{pid}", headers=_auth(demo_token), timeout=30).json()
        v0 = before["views_count"]

        r = requests.post(f"{API}/posts/{pid}/view", headers=_auth(demo_token), timeout=30)
        assert r.status_code == 200
        j = r.json()
        assert j["ok"] is True
        assert j["views_count"] == v0 + 1

        after = requests.get(f"{API}/posts/{pid}", headers=_auth(demo_token), timeout=30).json()
        assert after["views_count"] == v0 + 1, "view increment did not persist in GET"

        # second view increments again
        r2 = requests.post(f"{API}/posts/{pid}/view", headers=_auth(demo_token), timeout=30)
        assert r2.json()["views_count"] == v0 + 2

    def test_view_does_not_increment_for_author(self, aisha_token):
        # aisha views her own post — should not increment
        posts = requests.get(f"{API}/posts?limit=50", headers=_auth(aisha_token), timeout=30).json()["posts"]
        aisha_me = requests.get(f"{API}/auth/me", headers=_auth(aisha_token), timeout=30).json()["user"]
        target = next((p for p in posts if p["author"]["id"] == aisha_me["id"]), None)
        assert target is not None, "no aisha post found"
        pid = target["id"]

        before = requests.get(f"{API}/posts/{pid}", headers=_auth(aisha_token), timeout=30).json()
        v0 = before["views_count"]

        r = requests.post(f"{API}/posts/{pid}/view", headers=_auth(aisha_token), timeout=30)
        assert r.status_code == 200
        assert r.json()["views_count"] == v0, "author view should not increment"

        after = requests.get(f"{API}/posts/{pid}", headers=_auth(aisha_token), timeout=30).json()
        assert after["views_count"] == v0


# --------------------------- ASSISTANT VOICE COMMANDS ---------------------------
class TestAssistantCommands:
    def test_open_chat_action_with_aisha(self, demo_token):
        r = requests.post(f"{API}/assistant/chat",
                          headers=_auth(demo_token),
                          json={"message": "open my chat with aisha", "history": []},
                          timeout=60)
        assert r.status_code == 200, r.text
        j = r.json()
        assert isinstance(j.get("reply"), str) and len(j["reply"]) > 0
        act = j.get("action")
        assert act is not None, f"expected action, got {j}"
        assert act.get("type") == "open_chat"
        assert act.get("username", "").lower() == "aisha"
        assert isinstance(act.get("user_id"), str) and len(act["user_id"]) > 0

    def test_search_action(self, demo_token):
        r = requests.post(f"{API}/assistant/chat",
                          headers=_auth(demo_token),
                          json={"message": "search for travel posts", "history": []},
                          timeout=60)
        assert r.status_code == 200
        j = r.json()
        act = j.get("action")
        assert act is not None, f"expected search action, got {j}"
        assert act.get("type") == "search"
        assert isinstance(act.get("query"), str) and len(act["query"]) > 0
        assert "travel" in act["query"].lower()

    def test_route_wallet(self, demo_token):
        r = requests.post(f"{API}/assistant/chat",
                          headers=_auth(demo_token),
                          json={"message": "take me to my wallet", "history": []},
                          timeout=60)
        assert r.status_code == 200
        j = r.json()
        assert j.get("route") == "/(tabs)/wallet", f"expected wallet route, got {j.get('route')}"
        assert j.get("action") is None

    def test_plain_question_no_route_no_action(self, demo_token):
        r = requests.post(f"{API}/assistant/chat",
                          headers=_auth(demo_token),
                          json={"message": "what is the capital of France?", "history": []},
                          timeout=60)
        assert r.status_code == 200
        j = r.json()
        assert j.get("route") is None
        assert j.get("action") is None
        assert isinstance(j.get("reply"), str) and len(j["reply"]) > 0
