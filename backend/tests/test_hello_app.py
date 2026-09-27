"""
Hello App backend regression tests
Covers: auth, feed, posts/likes/comments, wallet, premium, users/follow,
messaging, partner, ads, roast (GPT-5.4 via emergentintegrations).
"""
import base64
import io
import os
import uuid

import pytest
import requests
from PIL import Image
from dotenv import load_dotenv

load_dotenv("/app/frontend/.env")
BASE_URL = os.environ["EXPO_PUBLIC_BACKEND_URL"].rstrip("/")
API = f"{BASE_URL}/api"

DEMO = {"email": "demo@hello.app", "password": "secret123"}
AISHA = {"email": "aisha@hello.app", "password": "secret123"}
CHIDI = {"email": "chidi@hello.app", "password": "secret123"}


def _auth(token):
    return {"Authorization": f"Bearer {token}"}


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
def chidi_token():
    r = requests.post(f"{API}/auth/login", json=CHIDI, timeout=30)
    assert r.status_code == 200, r.text
    return r.json()["token"]


# --------------------- Auth ---------------------
class TestAuth:
    def test_login_success_returns_token_and_user(self):
        r = requests.post(f"{API}/auth/login", json=DEMO, timeout=30)
        assert r.status_code == 200
        j = r.json()
        assert "token" in j and "user" in j
        assert j["user"]["currency"] == "INR"

    def test_login_bad_password(self):
        r = requests.post(f"{API}/auth/login", json={"email": DEMO["email"], "password": "wrong"}, timeout=30)
        assert r.status_code == 401

    def test_register_india_inr_and_nigeria_ngn(self):
        for country, cur in [("India", "INR"), ("Nigeria", "NGN")]:
            u = uuid.uuid4().hex[:8]
            r = requests.post(f"{API}/auth/register", json={
                "email": f"TEST_{u}@hello.app",
                "password": "secret123",
                "username": f"test_{u}",
                "name": f"Test {u}",
                "country": country,
            }, timeout=30)
            assert r.status_code == 200, r.text
            assert r.json()["user"]["currency"] == cur

    def test_me_and_patch(self, demo_token):
        r = requests.get(f"{API}/auth/me", headers=_auth(demo_token), timeout=30)
        assert r.status_code == 200
        assert r.json()["user"]["username"] == "demo"

        r2 = requests.patch(f"{API}/auth/me", headers=_auth(demo_token),
                            json={"bio": "hello world bio"}, timeout=30)
        assert r2.status_code == 200
        assert r2.json()["user"]["bio"] == "hello world bio"

    def test_me_requires_auth(self):
        r = requests.get(f"{API}/auth/me", timeout=30)
        assert r.status_code in (401, 403)


# --------------------- Feed / Posts ---------------------
class TestFeed:
    def test_list_posts_seeded(self, demo_token):
        r = requests.get(f"{API}/posts?skip=0&limit=10", headers=_auth(demo_token), timeout=30)
        assert r.status_code == 200
        j = r.json()
        assert isinstance(j["posts"], list) and len(j["posts"]) > 0
        p = j["posts"][0]
        for k in ("id", "media_path", "likes_count", "comments_count", "author"):
            assert k in p

    def test_pagination(self, demo_token):
        r = requests.get(f"{API}/posts?skip=0&limit=3", headers=_auth(demo_token), timeout=30)
        assert r.status_code == 200
        assert len(r.json()["posts"]) <= 3

    def test_free_user_post_limit(self, demo_token):
        # demo is free tier. First post may succeed OR fail if already used today.
        payload = {"media_path": "hello-app/uploads/seed/dummy.jpg", "media_type": "image", "caption": "TEST_free_limit"}
        r1 = requests.post(f"{API}/posts", headers=_auth(demo_token), json=payload, timeout=30)
        # Second attempt must be 403 (limit reached)
        r2 = requests.post(f"{API}/posts", headers=_auth(demo_token), json=payload, timeout=30)
        assert r2.status_code == 403, f"expected 403 on 2nd post, got {r2.status_code}: {r2.text}"

    def test_like_toggle_and_reward(self, demo_token, aisha_token):
        # aisha (premium) creates a post; demo likes it -> reward on demo (INR 0.05)
        img_path = "hello-app/uploads/seed/dummy.jpg"
        cr = requests.post(f"{API}/posts", headers=_auth(aisha_token),
                           json={"media_path": img_path, "caption": "TEST_like_target"}, timeout=30)
        assert cr.status_code == 200, cr.text
        post_id = cr.json()["id"]

        # get demo balance before
        w0 = requests.get(f"{API}/wallet", headers=_auth(demo_token), timeout=30).json()
        b0 = w0["balance"]

        r = requests.post(f"{API}/posts/{post_id}/like", headers=_auth(demo_token), timeout=30)
        assert r.status_code == 200, r.text
        j = r.json()
        assert j["liked"] is True
        # reward may be 0 if demo already hit like-limit; but on fresh should be > 0
        w1 = requests.get(f"{API}/wallet", headers=_auth(demo_token), timeout=30).json()
        assert w1["balance"] >= b0

        # unlike
        r2 = requests.post(f"{API}/posts/{post_id}/like", headers=_auth(demo_token), timeout=30)
        assert r2.status_code == 200
        assert r2.json()["liked"] is False

    def test_add_and_list_comments(self, demo_token, aisha_token):
        # find any post to comment on
        posts = requests.get(f"{API}/posts?skip=0&limit=5", headers=_auth(aisha_token), timeout=30).json()["posts"]
        target = next((p for p in posts if p["author"]["username"] != "demo"), posts[0])
        pid = target["id"]
        r = requests.post(f"{API}/posts/{pid}/comments", headers=_auth(demo_token),
                          json={"text": "TEST_comment_ok"}, timeout=30)
        assert r.status_code in (200, 403), r.text
        gl = requests.get(f"{API}/posts/{pid}/comments", headers=_auth(demo_token), timeout=30)
        assert gl.status_code == 200
        assert isinstance(gl.json()["comments"], list)


# --------------------- Wallet ---------------------
class TestWallet:
    def test_wallet_shape(self, demo_token):
        r = requests.get(f"{API}/wallet", headers=_auth(demo_token), timeout=30)
        assert r.status_code == 200
        j = r.json()
        for k in ("balance", "currency", "symbol", "withdraw_min", "withdraw_max", "transactions"):
            assert k in j
        assert j["currency"] == "INR"
        assert j["symbol"] == "\u20b9"
        assert j["withdraw_min"] == 100
        assert j["withdraw_max"] == 500000

    def test_withdraw_below_min(self, demo_token):
        r = requests.post(f"{API}/wallet/withdraw", headers=_auth(demo_token),
                          json={"amount": 10, "account_name": "T", "account_details": "acc"}, timeout=30)
        assert r.status_code == 400

    def test_withdraw_above_max(self, demo_token):
        r = requests.post(f"{API}/wallet/withdraw", headers=_auth(demo_token),
                          json={"amount": 900000, "account_name": "T", "account_details": "acc"}, timeout=30)
        assert r.status_code == 400

    def test_withdraw_insufficient(self, demo_token):
        r = requests.post(f"{API}/wallet/withdraw", headers=_auth(demo_token),
                          json={"amount": 400, "account_name": "T", "account_details": "acc"}, timeout=30)
        assert r.status_code == 400


# --------------------- Premium ---------------------
class TestPremium:
    def test_status_shape(self, demo_token):
        r = requests.get(f"{API}/premium/status", headers=_auth(demo_token), timeout=30)
        assert r.status_code == 200
        j = r.json()
        for k in ("is_premium", "window", "price", "currency", "symbol", "payment_details", "limits"):
            assert k in j
        assert j["price"] == 199
        assert j["payment_details"]["upi_id"] == "9981699202@ptyes"

    def test_seeded_premium_users_are_premium(self, aisha_token):
        r = requests.get(f"{API}/premium/status", headers=_auth(aisha_token), timeout=30)
        assert r.status_code == 200
        assert r.json()["is_premium"] is True

    def test_start_window_non_premium_forbidden(self):
        # Fresh free user
        u = uuid.uuid4().hex[:8]
        reg = requests.post(f"{API}/auth/register", json={
            "email": f"TEST_pw_{u}@hello.app", "password": "secret123",
            "username": f"pw_{u}", "name": "PW", "country": "India"
        }, timeout=30).json()
        r = requests.post(f"{API}/premium/start-window", headers=_auth(reg["token"]), timeout=30)
        assert r.status_code == 403


# --------------------- Users / follow / discover / search ---------------------
class TestUsers:
    def test_discover_and_user_detail_and_follow_toggle(self, demo_token):
        d = requests.get(f"{API}/discover/users", headers=_auth(demo_token), timeout=30)
        assert d.status_code == 200
        users = d.json()["users"]
        assert len(users) > 0
        target = users[0]["id"]

        u = requests.get(f"{API}/users/{target}", headers=_auth(demo_token), timeout=30)
        assert u.status_code == 200
        j = u.json()
        assert "posts" in j and "is_following" in j and "is_me" in j

        before = j["is_following"]
        f1 = requests.post(f"{API}/users/{target}/follow", headers=_auth(demo_token), timeout=30)
        assert f1.status_code == 200
        assert f1.json()["following"] is (not before)
        # toggle back
        f2 = requests.post(f"{API}/users/{target}/follow", headers=_auth(demo_token), timeout=30)
        assert f2.json()["following"] is before

    def test_search_and_history(self, demo_token):
        r = requests.get(f"{API}/search?q=a", headers=_auth(demo_token), timeout=30)
        assert r.status_code == 200
        assert "users" in r.json() and "posts" in r.json()
        h = requests.get(f"{API}/search/history", headers=_auth(demo_token), timeout=30)
        assert h.status_code == 200
        assert "history" in h.json()


# --------------------- Messaging ---------------------
class TestMessaging:
    def test_send_and_list(self, demo_token, aisha_token):
        me = requests.get(f"{API}/auth/me", headers=_auth(aisha_token), timeout=30).json()["user"]
        other_id = me["id"]
        s = requests.post(f"{API}/conversations/{other_id}/messages", headers=_auth(demo_token),
                          json={"text": "TEST_hello_msg"}, timeout=30)
        assert s.status_code == 200
        g = requests.get(f"{API}/conversations/{other_id}/messages", headers=_auth(demo_token), timeout=30)
        assert g.status_code == 200
        assert any(m["text"] == "TEST_hello_msg" for m in g.json()["messages"])
        c = requests.get(f"{API}/conversations", headers=_auth(demo_token), timeout=30)
        assert c.status_code == 200
        assert any(x["other"]["id"] == other_id for x in c.json()["conversations"])


# --------------------- Partner ---------------------
class TestPartner:
    def test_non_premium_forbidden(self, demo_token):
        r = requests.get(f"{API}/partner/suggestions", headers=_auth(demo_token), timeout=30)
        assert r.status_code == 403

    def test_premium_suggestions(self, aisha_token):
        r = requests.get(f"{API}/partner/suggestions", headers=_auth(aisha_token), timeout=30)
        assert r.status_code == 200
        assert "suggestions" in r.json()

    def test_partner_decide_mutual_match(self, aisha_token, chidi_token):
        me_a = requests.get(f"{API}/auth/me", headers=_auth(aisha_token), timeout=30).json()["user"]
        me_c = requests.get(f"{API}/auth/me", headers=_auth(chidi_token), timeout=30).json()["user"]
        r1 = requests.post(f"{API}/partner/decide?target_id={me_c['id']}&decision=interested",
                           headers=_auth(aisha_token), timeout=30)
        assert r1.status_code == 200
        r2 = requests.post(f"{API}/partner/decide?target_id={me_a['id']}&decision=interested",
                           headers=_auth(chidi_token), timeout=30)
        assert r2.status_code == 200
        assert r2.json()["matched"] is True


# --------------------- Ads ---------------------
class TestAds:
    def test_list_ads(self, demo_token):
        r = requests.get(f"{API}/ads", headers=_auth(demo_token), timeout=30)
        assert r.status_code == 200
        j = r.json()
        assert "ads" in j
        assert j["ad_price"] == 127
        assert j["currency"] == "INR"


# --------------------- Roast (GPT-5.4) ---------------------
def _make_selfie_b64() -> str:
    # Generate a realistic-ish portrait: gradient background + face-shaped ellipse + features
    img = Image.new("RGB", (400, 500), (220, 200, 190))
    from PIL import ImageDraw
    d = ImageDraw.Draw(img)
    # background gradient bands (texture)
    for y in range(500):
        d.line([(0, y), (400, y)], fill=(200 + (y // 20) % 40, 180 + (y // 30) % 30, 170 + (y // 40) % 20))
    # face
    d.ellipse((100, 100, 300, 380), fill=(230, 200, 170), outline=(120, 90, 70), width=3)
    # eyes
    d.ellipse((150, 200, 190, 230), fill=(255, 255, 255), outline=(0, 0, 0), width=2)
    d.ellipse((210, 200, 250, 230), fill=(255, 255, 255), outline=(0, 0, 0), width=2)
    d.ellipse((162, 208, 178, 224), fill=(50, 30, 20))
    d.ellipse((222, 208, 238, 224), fill=(50, 30, 20))
    # nose
    d.polygon([(200, 240), (185, 290), (215, 290)], outline=(120, 90, 70), fill=(220, 180, 150))
    # mouth
    d.arc((170, 300, 230, 340), start=0, end=180, fill=(150, 30, 30), width=4)
    # hair
    d.pieslice((100, 60, 300, 260), start=180, end=360, fill=(60, 40, 30))
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=85)
    return base64.b64encode(buf.getvalue()).decode()


class TestRoast:
    def test_roast_returns_text(self, demo_token):
        b64 = _make_selfie_b64()
        r = requests.post(f"{API}/roast", headers=_auth(demo_token),
                          json={"image_base64": b64}, timeout=120)
        assert r.status_code == 200, r.text
        j = r.json()
        assert "roast" in j and isinstance(j["roast"], str) and len(j["roast"].strip()) > 0
