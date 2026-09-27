import io
import requests

BASE = "http://localhost:8001/api"

IMAGES = [
    "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=800&q=80",
    "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=800&q=80",
    "https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=800&q=80",
    "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=800&q=80",
    "https://images.unsplash.com/photo-1502823403499-6ccfcf4fb453?w=800&q=80",
    "https://images.unsplash.com/photo-1517841905240-472988babdf9?w=800&q=80",
    "https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=800&q=80",
    "https://images.unsplash.com/photo-1488426862026-3ee34a7d66df?w=800&q=80",
]

USERS = [
    {"email": "aisha@hello.app", "password": "secret123", "username": "aisha", "name": "Aisha Khan", "country": "India",
     "bio": "Coffee, code & city lights ☕", "captions": ["Golden hour hits different ✨", "New drop coming soon 🔥", "Weekend vibes only"]},
    {"email": "chidi@hello.app", "password": "secret123", "username": "chidi", "name": "Chidi Okeke", "country": "Nigeria",
     "bio": "Lagos creator 🎬 | building things", "captions": ["Street style 🇳🇬", "Behind the scenes today", "Grateful for the journey 🙏"]},
    {"email": "maya@hello.app", "password": "secret123", "username": "maya", "name": "Maya Rao", "country": "India",
     "bio": "Travel • Design • Good energy 🌿", "captions": ["Mountains > everything ⛰️", "Slow mornings", "Chasing sunsets 🌅"]},
]


def register_or_login(u):
    r = requests.post(f"{BASE}/auth/register", json={k: u[k] for k in ("email", "password", "username", "name", "country")})
    if r.status_code == 200:
        return r.json()["token"]
    r = requests.post(f"{BASE}/auth/login", json={"email": u["email"], "password": u["password"]})
    return r.json()["token"]


def main():
    idx = 0
    tokens = {}
    for u in USERS:
        token = register_or_login(u)
        tokens[u["username"]] = token
        h = {"Authorization": f"Bearer {token}"}
        requests.patch(f"{BASE}/auth/me", json={"bio": u["bio"]}, headers=h)
        # premium + start window so seed users can post a full gallery
        requests.post(f"{BASE}/premium/subscribe", json={"method": "seed", "reference": "seed"}, headers=h)
        requests.post(f"{BASE}/premium/start-window", headers=h)
        # set avatar + posts
        avatar_img = requests.get(IMAGES[idx % len(IMAGES)], timeout=30).content
        av = requests.put_object if False else None
        files = {"file": (f"avatar{idx}.jpg", io.BytesIO(avatar_img), "image/jpeg")}
        ar = requests.post(f"{BASE}/upload", files=files, headers=h)
        if ar.status_code == 200:
            requests.patch(f"{BASE}/auth/me", json={"avatar_path": ar.json()["path"]}, headers=h)
        for cap in u["captions"]:
            img = requests.get(IMAGES[idx % len(IMAGES)], timeout=30).content
            idx += 1
            files = {"file": (f"post{idx}.jpg", io.BytesIO(img), "image/jpeg")}
            pr = requests.post(f"{BASE}/upload", files=files, headers=h)
            if pr.status_code != 200:
                print("upload failed", pr.status_code, pr.text[:120])
                continue
            path = pr.json()["path"]
            cr = requests.post(f"{BASE}/posts", json={"media_path": path, "media_type": "image", "caption": cap}, headers=h)
            print(u["username"], cr.status_code)

    # follows + likes + comments for liveliness
    demo = requests.post(f"{BASE}/auth/login", json={"email": "demo@hello.app", "password": "secret123"})
    if demo.status_code == 200:
        dtoken = demo.json()["token"]
        dh = {"Authorization": f"Bearer {dtoken}"}
        feed = requests.get(f"{BASE}/posts?skip=0&limit=20", headers=dh).json()["posts"]
        for p in feed[:5]:
            requests.post(f"{BASE}/posts/{p['id']}/like", headers=dh)
        if feed:
            requests.post(f"{BASE}/posts/{feed[0]['id']}/comments", json={"text": "This is 🔥🔥"}, headers=dh)
        # follow the seed users
        for uname, tok in tokens.items():
            me = requests.get(f"{BASE}/auth/me", headers={"Authorization": f"Bearer {tok}"}).json()["user"]
            requests.post(f"{BASE}/users/{me['id']}/follow", headers=dh)
    print("SEED DONE")


if __name__ == "__main__":
    main()
