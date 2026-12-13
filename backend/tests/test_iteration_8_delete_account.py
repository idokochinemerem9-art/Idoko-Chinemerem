"""
Iteration 8 backend tests: In-app account deletion (DELETE /api/auth/me).

Scope:
  - Fresh throwaway registration -> create post/like/comment/follow -> DELETE /auth/me -> {ok:true}
  - After delete: GET /auth/me with same token -> 401
  - After delete: POST /auth/login with same creds -> 401
  - DELETE /auth/me without auth -> 401/403
  - Deleted user's posts no longer appear in GET /api/posts (for_you scope)
  - Regression: demo login still works; marketplace premium-gated ads 403 for non-premium.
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


def _auth(t):
    return {"Authorization": f"Bearer {t}"}


def _login(creds):
    r = requests.post(f"{API}/auth/login", json=creds, timeout=30)
    assert r.status_code == 200, r.text
    return r.json()["token"], r.json()["user"]


def _register_throwaway():
    tag = uuid.uuid4().hex[:10]
    payload = {
        "email": f"TEST_iter8_{tag}@hello.app",
        "password": "secret123",
        "username": f"tp8_{tag}",
        "name": "TEST iter8",
        "country": "India",
    }
    r = requests.post(f"{API}/auth/register", json=payload, timeout=30)
    assert r.status_code == 200, r.text
    return payload, r.json()["token"], r.json()["user"]


# ---------------------------------------------------------------------------
# Account deletion
# ---------------------------------------------------------------------------
class TestAccountDeletion:
    def test_delete_requires_auth(self):
        """DELETE /auth/me without token -> 401 or 403."""
        r = requests.delete(f"{API}/auth/me", timeout=30)
        assert r.status_code in (401, 403), r.text

    def test_delete_requires_valid_token(self):
        r = requests.delete(f"{API}/auth/me", headers=_auth("bogus.token.here"), timeout=30)
        assert r.status_code in (401, 403), r.text

    def test_full_delete_flow_cascades_and_invalidates_token(self):
        # 1) Register throwaway user
        creds, token, user = _register_throwaway()
        uid = user["id"]
        h = _auth(token)

        # 2) Verify me works
        me = requests.get(f"{API}/auth/me", headers=h, timeout=30)
        assert me.status_code == 200, me.text
        assert me.json()["user"]["id"] == uid

        # 3) Create a post
        post_resp = requests.post(
            f"{API}/posts",
            headers=h,
            json={
                "media_path": f"hello/uploads/{uid}/dummy.jpg",
                "media_type": "image",
                "caption": "TEST iter8 post",
            },
            timeout=30,
        )
        assert post_resp.status_code == 200, post_resp.text
        post_id = post_resp.json()["id"]

        # 4) Follow aisha (a seeded user)
        aisha_login = requests.post(f"{API}/auth/login", json=AISHA, timeout=30)
        assert aisha_login.status_code == 200
        aisha_id = aisha_login.json()["user"]["id"]
        f_resp = requests.post(f"{API}/users/{aisha_id}/follow", headers=h, timeout=30)
        assert f_resp.status_code == 200, f_resp.text

        # 5) Like own post (self-like allowed by API)
        l_resp = requests.post(f"{API}/posts/{post_id}/like", headers=h, timeout=30)
        assert l_resp.status_code == 200, l_resp.text

        # 6) Comment on own post
        c_resp = requests.post(
            f"{API}/posts/{post_id}/comments",
            headers=h,
            json={"text": "TEST iter8 comment"},
            timeout=30,
        )
        assert c_resp.status_code == 200, c_resp.text

        # 7) DELETE /auth/me -> {ok: true}
        d = requests.delete(f"{API}/auth/me", headers=h, timeout=30)
        assert d.status_code == 200, d.text
        assert d.json() == {"ok": True}

        # 8) GET /auth/me with the same token -> 401
        me2 = requests.get(f"{API}/auth/me", headers=h, timeout=30)
        assert me2.status_code == 401, f"Expected 401 got {me2.status_code}: {me2.text}"

        # 9) Login with same credentials -> 401 (user no longer exists)
        login_after = requests.post(
            f"{API}/auth/login",
            json={"email": creds["email"], "password": creds["password"]},
            timeout=30,
        )
        assert login_after.status_code == 401, login_after.text

        # 10) Deleted user's post is gone from /api/posts (for_you feed).
        # Use demo to verify — search across paginated feed.
        demo_token, _ = _login(DEMO)
        found = False
        for skip in range(0, 100, 10):
            fr = requests.get(f"{API}/posts", headers=_auth(demo_token), params={"skip": skip, "limit": 10, "scope": "for_you"}, timeout=30)
            assert fr.status_code == 200, fr.text
            items = fr.json().get("posts", fr.json()) if isinstance(fr.json(), dict) else fr.json()
            # Some versions return list directly, others {posts: [...]}. Handle both.
            if isinstance(items, dict) and "posts" in items:
                items = items["posts"]
            if not items:
                break
            for p in items:
                if p.get("id") == post_id:
                    found = True
                    break
            if found or len(items) < 10:
                break
        assert not found, f"Deleted user's post {post_id} still appears in /api/posts"


# ---------------------------------------------------------------------------
# Regression: existing seeded accounts must still work
# ---------------------------------------------------------------------------
class TestRegression:
    def test_demo_login_still_works(self):
        r = requests.post(f"{API}/auth/login", json=DEMO, timeout=30)
        assert r.status_code == 200, r.text
        body = r.json()
        assert "token" in body and "user" in body
        # public_user may not expose email; check username instead.
        assert body["user"].get("username") == "demo"

    def test_admin_login_still_works(self):
        r = requests.post(f"{API}/auth/login", json=ADMIN, timeout=30)
        assert r.status_code == 200, r.text
        assert r.json()["user"].get("is_admin") is True

    def test_marketplace_free_ad_gated_for_non_premium(self):
        """Non-premium demo user cannot create a free ad -> 403."""
        token, user = _login(DEMO)
        # If demo happens to be premium (should not be), skip.
        if user.get("is_premium"):
            pytest.skip("demo is premium; free-ad gate not applicable")
        r = requests.post(
            f"{API}/ads",
            headers=_auth(token),
            json={
                "title": "TEST iter8 ad",
                "description": "test",
                "media_path": f"hello/uploads/{user['id']}/ad.jpg",
                "media_type": "image",
                "budget": 0,
            },
            timeout=30,
        )
        # Accept either 403 (premium-gated) or 402/400 depending on impl.
        assert r.status_code in (400, 402, 403), f"Expected premium gate, got {r.status_code}: {r.text}"
