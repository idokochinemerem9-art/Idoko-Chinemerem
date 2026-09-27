import os
import uuid
import logging
from pathlib import Path
from datetime import datetime, timedelta, timezone
from typing import List, Optional, Literal

import jwt
import requests
from dotenv import load_dotenv
from fastapi import FastAPI, APIRouter, HTTPException, Depends, UploadFile, File, Query, Response
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from starlette.middleware.cors import CORSMiddleware
from starlette.concurrency import run_in_threadpool
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, EmailStr, Field
from pwdlib import PasswordHash

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")
logger = logging.getLogger("hello_app")

# ---------------------------------------------------------------------------
# Database
# ---------------------------------------------------------------------------
mongo_url = os.environ["MONGO_URL"]
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ["DB_NAME"]]

# ---------------------------------------------------------------------------
# Auth helpers
# ---------------------------------------------------------------------------
JWT_SECRET = os.environ.get("JWT_SECRET", "dev-secret-change-me")
ALGORITHM = "HS256"
JWT_EXPIRE_DAYS = 30
password_hash = PasswordHash.recommended()
bearer_scheme = HTTPBearer(auto_error=False)

# ---------------------------------------------------------------------------
# Object storage
# ---------------------------------------------------------------------------
STORAGE_BASE = (os.environ.get("INTEGRATION_PROXY_URL") or "").strip() or "https://integrations.emergentagent.com"
STORAGE_URL = STORAGE_BASE.rstrip("/") + "/objstore/api/v1/storage"
EMERGENT_KEY = os.environ.get("EMERGENT_LLM_KEY")
APP_NAME = "hello-app"
_storage_key = None


def init_storage():
    global _storage_key
    if _storage_key:
        return _storage_key
    resp = requests.post(f"{STORAGE_URL}/init", json={"emergent_key": EMERGENT_KEY}, timeout=30)
    resp.raise_for_status()
    _storage_key = resp.json()["storage_key"]
    return _storage_key


def put_object(path: str, data: bytes, content_type: str) -> dict:
    key = init_storage()
    resp = requests.put(
        f"{STORAGE_URL}/objects/{path}",
        headers={"X-Storage-Key": key, "Content-Type": content_type},
        data=data,
        timeout=120,
    )
    resp.raise_for_status()
    return resp.json()


def get_object(path: str):
    global _storage_key
    key = init_storage()
    resp = requests.get(f"{STORAGE_URL}/objects/{path}", headers={"X-Storage-Key": key}, timeout=60)
    if resp.status_code == 503:
        _storage_key = None
        key = init_storage()
        resp = requests.get(f"{STORAGE_URL}/objects/{path}", headers={"X-Storage-Key": key}, timeout=60)
    resp.raise_for_status()
    return resp.content, resp.headers.get("Content-Type", "application/octet-stream")


# ---------------------------------------------------------------------------
# Business config
# ---------------------------------------------------------------------------
COUNTRY_CURRENCY = {"India": "INR", "Nigeria": "NGN"}
CURRENCY_SYMBOL = {"INR": "\u20b9", "NGN": "\u20a6"}

REWARDS = {
    "INR": {"like": 0.05, "comment": 0.10, "post": 0.55},
    "NGN": {"like": 0.70, "comment": 1.40, "post": 7.62},
}
FREE_LIMITS = {"post": 1, "like": 15, "comment": 15}
PREMIUM_LIMITS = {"post": 50, "like": 500, "comment": 500}
PREMIUM_PRICE = {"INR": 199, "NGN": 2760}
AD_PRICE = {"INR": 127, "NGN": 450}
WITHDRAW_MIN = {"INR": 100, "NGN": 2800}
WITHDRAW_MAX = {"INR": 500000, "NGN": 1000000}
PREMIUM_WINDOW_HOURS = 10

PAYMENT_DETAILS = {
    "INR": {"method": "UPI / Paytm", "upi_id": "9981699202@ptyes"},
    "NGN": {"method": "Bank Transfer (OPay)", "bank": "OPay", "account_number": "7015993544", "account_name": "IDOKO CHINEMEREM KINGSELY"},
}
MONETIZATION_FOLLOWERS = 10000


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def today_key() -> str:
    return now_utc().strftime("%Y-%m-%d")


# ---------------------------------------------------------------------------
# Models
# ---------------------------------------------------------------------------
class RegisterIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6, max_length=128)
    username: str = Field(min_length=2, max_length=30)
    name: str = Field(min_length=1, max_length=60)
    country: Literal["India", "Nigeria"]


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class PostIn(BaseModel):
    media_path: str
    media_type: Literal["image", "video"] = "image"
    caption: str = ""


class CommentIn(BaseModel):
    text: str = Field(min_length=1, max_length=500)


class WithdrawIn(BaseModel):
    amount: float
    account_name: str = Field(min_length=1)
    account_details: str = Field(min_length=1)


class SubscribeIn(BaseModel):
    method: str
    reference: str = ""


class RoastIn(BaseModel):
    image_base64: str


class ProfileUpdateIn(BaseModel):
    name: Optional[str] = None
    bio: Optional[str] = None
    avatar_path: Optional[str] = None


class MessageIn(BaseModel):
    text: str = ""
    media_path: Optional[str] = None
    media_type: Optional[str] = None


class ReactIn(BaseModel):
    emoji: str = Field(min_length=1, max_length=8)


class AdIn(BaseModel):
    title: str = Field(min_length=1, max_length=80)
    description: str = Field(max_length=300, default="")
    media_path: str
    link: str = ""


# ---------------------------------------------------------------------------
# App
# ---------------------------------------------------------------------------
app = FastAPI(title="Hello App API")
api = APIRouter(prefix="/api")


def make_token(user_id: str) -> str:
    payload = {"sub": user_id, "iat": now_utc(), "exp": now_utc() + timedelta(days=JWT_EXPIRE_DAYS)}
    return jwt.encode(payload, JWT_SECRET, algorithm=ALGORITHM)


def decode_token(token: str) -> Optional[str]:
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[ALGORITHM])
        return payload.get("sub")
    except Exception:
        return None


async def get_current_user(creds: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme)) -> dict:
    if not creds:
        raise HTTPException(401, "Not authenticated")
    user_id = decode_token(creds.credentials)
    if not user_id:
        raise HTTPException(401, "Invalid or expired token")
    user = await db.users.find_one({"_id": user_id})
    if not user:
        raise HTTPException(401, "User not found")
    return user


def is_premium_active(u: dict) -> bool:
    until = u.get("premium_until")
    if not until:
        return False
    try:
        return datetime.fromisoformat(until) > now_utc()
    except Exception:
        return False


def premium_window_state(u: dict) -> dict:
    start = u.get("window_start")
    remaining = 0
    active = False
    if start:
        try:
            start_dt = datetime.fromisoformat(start)
            elapsed = (now_utc() - start_dt).total_seconds()
            total = PREMIUM_WINDOW_HOURS * 3600
            if elapsed < total:
                active = True
                remaining = int(total - elapsed)
        except Exception:
            pass
    started_today = bool(start) and start[:10] == today_key()
    return {"active": active, "remaining_seconds": remaining, "started_today": started_today}


def public_user(u: dict) -> dict:
    return {
        "id": u["_id"],
        "username": u.get("username"),
        "name": u.get("name"),
        "bio": u.get("bio", ""),
        "avatar_path": u.get("avatar_path"),
        "country": u.get("country"),
        "currency": u.get("currency"),
        "followers_count": u.get("followers_count", 0),
        "following_count": u.get("following_count", 0),
        "posts_count": u.get("posts_count", 0),
        "is_premium": is_premium_active(u),
        "wallet_balance": round(u.get("wallet_balance", 0.0), 2),
        "monetization_eligible": u.get("followers_count", 0) >= MONETIZATION_FOLLOWERS,
    }


def effective_limits(u: dict) -> dict:
    if is_premium_active(u) and premium_window_state(u)["active"]:
        return PREMIUM_LIMITS
    return FREE_LIMITS


async def get_usage(user_id: str) -> dict:
    key = today_key()
    doc = await db.daily_usage.find_one({"user_id": user_id, "date": key})
    if not doc:
        return {"post": 0, "like": 0, "comment": 0}
    return {"post": doc.get("post", 0), "like": doc.get("like", 0), "comment": doc.get("comment", 0)}


async def check_limit(user: dict, action: str):
    limits = effective_limits(user)
    usage = await get_usage(user["_id"])
    if usage.get(action, 0) >= limits[action]:
        if is_premium_active(user) and not premium_window_state(user)["active"]:
            raise HTTPException(403, "Start your daily Premium activity window to continue.")
        raise HTTPException(403, f"Daily {action} limit reached ({limits[action]}). Go Premium for expanded access.")


async def bump_usage_and_reward(user: dict, action: str):
    key = today_key()
    await db.daily_usage.update_one(
        {"user_id": user["_id"], "date": key},
        {"$inc": {action: 1}},
        upsert=True,
    )
    currency = user.get("currency", "INR")
    reward = REWARDS[currency][action]
    await db.users.update_one({"_id": user["_id"]}, {"$inc": {"wallet_balance": reward}})
    await db.transactions.insert_one({
        "_id": uuid.uuid4().hex,
        "user_id": user["_id"],
        "kind": "reward",
        "action": action,
        "amount": reward,
        "currency": currency,
        "description": f"Reward for {action}",
        "status": "completed",
        "created_at": now_utc().isoformat(),
    })
    return reward


# ---------------------------------------------------------------------------
# Auth routes
# ---------------------------------------------------------------------------
@api.get("/")
async def root():
    return {"message": "Hello App API"}


@api.post("/auth/register")
async def register(data: RegisterIn):
    email = data.email.lower()
    if await db.users.find_one({"email": email}):
        raise HTTPException(409, "Email already registered")
    if await db.users.find_one({"username": data.username.lower()}):
        raise HTTPException(409, "Username already taken")
    currency = COUNTRY_CURRENCY[data.country]
    user = {
        "_id": uuid.uuid4().hex,
        "email": email,
        "username": data.username.lower(),
        "name": data.name,
        "bio": "",
        "avatar_path": None,
        "hashed_password": password_hash.hash(data.password),
        "country": data.country,
        "currency": currency,
        "wallet_balance": 0.0,
        "followers_count": 0,
        "following_count": 0,
        "posts_count": 0,
        "premium_until": None,
        "window_start": None,
        "created_at": now_utc().isoformat(),
    }
    await db.users.insert_one(user)
    token = make_token(user["_id"])
    return {"token": token, "user": public_user(user)}


@api.post("/auth/login")
async def login(data: LoginIn):
    user = await db.users.find_one({"email": data.email.lower()})
    if not user or not password_hash.verify(data.password, user["hashed_password"]):
        raise HTTPException(401, "Incorrect email or password")
    token = make_token(user["_id"])
    return {"token": token, "user": public_user(user)}


@api.get("/auth/me")
async def me(user: dict = Depends(get_current_user)):
    return {"user": public_user(user)}


@api.patch("/auth/me")
async def update_me(data: ProfileUpdateIn, user: dict = Depends(get_current_user)):
    update = {k: v for k, v in data.dict().items() if v is not None}
    if update:
        await db.users.update_one({"_id": user["_id"]}, {"$set": update})
    fresh = await db.users.find_one({"_id": user["_id"]})
    return {"user": public_user(fresh)}


# ---------------------------------------------------------------------------
# Upload / file serving
# ---------------------------------------------------------------------------
@api.post("/upload")
async def upload(file: UploadFile = File(...), user: dict = Depends(get_current_user)):
    data = await file.read()
    ext = (file.filename or "file").split(".")[-1].lower()
    if ext not in ("jpg", "jpeg", "png", "webp", "gif", "mp4", "mov", "heic"):
        ext = "jpg"
    path = f"{APP_NAME}/uploads/{user['_id']}/{uuid.uuid4().hex}.{ext}"
    content_type = file.content_type or "application/octet-stream"
    result = await run_in_threadpool(put_object, path, data, content_type)
    return {"path": result["path"], "size": result.get("size")}


@api.get("/files/{path:path}")
async def serve_file(path: str, token: Optional[str] = Query(None), creds: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme)):
    auth = token or (creds.credentials if creds else None)
    if not auth or not decode_token(auth):
        raise HTTPException(401, "Not authenticated")
    try:
        content, content_type = await run_in_threadpool(get_object, path)
    except Exception as e:
        logger.error(f"file fetch failed: {e}")
        raise HTTPException(404, "File not found")
    return Response(content=content, media_type=content_type, headers={"Cache-Control": "public, max-age=86400"})


# ---------------------------------------------------------------------------
# Posts / feed
# ---------------------------------------------------------------------------
async def serialize_post(p: dict, viewer_id: str) -> dict:
    author = await db.users.find_one({"_id": p["user_id"]})
    liked = await db.likes.find_one({"post_id": p["_id"], "user_id": viewer_id}) is not None
    return {
        "id": p["_id"],
        "media_path": p["media_path"],
        "media_type": p.get("media_type", "image"),
        "caption": p.get("caption", ""),
        "likes_count": p.get("likes_count", 0),
        "comments_count": p.get("comments_count", 0),
        "created_at": p.get("created_at"),
        "liked_by_me": liked,
        "is_ad": p.get("is_ad", False),
        "author": {
            "id": author["_id"],
            "username": author.get("username"),
            "name": author.get("name"),
            "avatar_path": author.get("avatar_path"),
            "is_premium": is_premium_active(author),
        } if author else None,
    }


@api.post("/posts")
async def create_post(data: PostIn, user: dict = Depends(get_current_user)):
    await check_limit(user, "post")
    post = {
        "_id": uuid.uuid4().hex,
        "user_id": user["_id"],
        "media_path": data.media_path,
        "media_type": data.media_type,
        "caption": data.caption,
        "likes_count": 0,
        "comments_count": 0,
        "is_ad": False,
        "deleted_at": None,
        "created_at": now_utc().isoformat(),
    }
    await db.posts.insert_one(post)
    await db.users.update_one({"_id": user["_id"]}, {"$inc": {"posts_count": 1}})
    reward = await bump_usage_and_reward(user, "post")
    result = await serialize_post(post, user["_id"])
    result["reward"] = reward
    return result


@api.get("/posts")
async def list_posts(skip: int = 0, limit: int = 10, user: dict = Depends(get_current_user)):
    # Smart feed: boost people you follow and creators whose posts you've liked.
    follows = await db.follows.find({"follower_id": user["_id"]}).to_list(length=2000)
    followed_ids = [f["following_id"] for f in follows]
    my_likes = await db.likes.find({"user_id": user["_id"]}).limit(500).to_list(length=500)
    liked_post_ids = [l["post_id"] for l in my_likes]
    liked_author_ids = []
    if liked_post_ids:
        liked_posts = await db.posts.find({"_id": {"$in": liked_post_ids}}).to_list(length=500)
        liked_author_ids = list({p["user_id"] for p in liked_posts})
    pipeline = [
        {"$match": {"deleted_at": None}},
        {"$addFields": {"score": {"$add": [
            {"$cond": [{"$in": ["$user_id", followed_ids]}, 100, 0]},
            {"$cond": [{"$in": ["$user_id", liked_author_ids]}, 25, 0]},
        ]}}},
        {"$sort": {"score": -1, "created_at": -1}},
        {"$skip": skip},
        {"$limit": limit},
    ]
    posts = await db.posts.aggregate(pipeline).to_list(length=limit)
    return {"posts": [await serialize_post(p, user["_id"]) for p in posts], "skip": skip, "limit": limit}


@api.get("/posts/{post_id}")
async def get_post(post_id: str, user: dict = Depends(get_current_user)):
    p = await db.posts.find_one({"_id": post_id, "deleted_at": None})
    if not p:
        raise HTTPException(404, "Post not found")
    return await serialize_post(p, user["_id"])


@api.delete("/posts/{post_id}")
async def delete_post(post_id: str, user: dict = Depends(get_current_user)):
    p = await db.posts.find_one({"_id": post_id})
    if not p or p["user_id"] != user["_id"]:
        raise HTTPException(404, "Post not found")
    await db.posts.update_one({"_id": post_id}, {"$set": {"deleted_at": now_utc().isoformat()}})
    await db.users.update_one({"_id": user["_id"]}, {"$inc": {"posts_count": -1}})
    return {"ok": True}


@api.post("/posts/{post_id}/like")
async def toggle_like(post_id: str, user: dict = Depends(get_current_user)):
    p = await db.posts.find_one({"_id": post_id, "deleted_at": None})
    if not p:
        raise HTTPException(404, "Post not found")
    existing = await db.likes.find_one({"post_id": post_id, "user_id": user["_id"]})
    if existing:
        await db.likes.delete_one({"_id": existing["_id"]})
        await db.posts.update_one({"_id": post_id}, {"$inc": {"likes_count": -1}})
        return {"liked": False, "likes_count": max(0, p.get("likes_count", 0) - 1), "reward": 0}
    await check_limit(user, "like")
    await db.likes.insert_one({"_id": uuid.uuid4().hex, "post_id": post_id, "user_id": user["_id"], "created_at": now_utc().isoformat()})
    await db.posts.update_one({"_id": post_id}, {"$inc": {"likes_count": 1}})
    reward = 0
    if p["user_id"] != user["_id"]:
        reward = await bump_usage_and_reward(user, "like")
    return {"liked": True, "likes_count": p.get("likes_count", 0) + 1, "reward": reward}


@api.get("/posts/{post_id}/comments")
async def list_comments(post_id: str, user: dict = Depends(get_current_user)):
    comments = await db.comments.find({"post_id": post_id}).sort("created_at", -1).to_list(length=200)
    out = []
    for c in comments:
        author = await db.users.find_one({"_id": c["user_id"]})
        out.append({
            "id": c["_id"],
            "text": c["text"],
            "created_at": c["created_at"],
            "author": {"id": author["_id"], "username": author.get("username"), "name": author.get("name"), "avatar_path": author.get("avatar_path")} if author else None,
        })
    return {"comments": out}


@api.post("/posts/{post_id}/comments")
async def add_comment(post_id: str, data: CommentIn, user: dict = Depends(get_current_user)):
    p = await db.posts.find_one({"_id": post_id, "deleted_at": None})
    if not p:
        raise HTTPException(404, "Post not found")
    await check_limit(user, "comment")
    comment = {
        "_id": uuid.uuid4().hex,
        "post_id": post_id,
        "user_id": user["_id"],
        "text": data.text,
        "created_at": now_utc().isoformat(),
    }
    await db.comments.insert_one(comment)
    await db.posts.update_one({"_id": post_id}, {"$inc": {"comments_count": 1}})
    reward = 0
    if p["user_id"] != user["_id"]:
        reward = await bump_usage_and_reward(user, "comment")
    return {"id": comment["_id"], "text": comment["text"], "created_at": comment["created_at"], "reward": reward,
            "author": {"id": user["_id"], "username": user.get("username"), "name": user.get("name"), "avatar_path": user.get("avatar_path")}}


# ---------------------------------------------------------------------------
# Users / follow / discovery
# ---------------------------------------------------------------------------
@api.get("/users/{user_id}")
async def get_user(user_id: str, user: dict = Depends(get_current_user)):
    target = await db.users.find_one({"_id": user_id})
    if not target:
        raise HTTPException(404, "User not found")
    posts = await db.posts.find({"user_id": user_id, "deleted_at": None}).sort("created_at", -1).to_list(length=60)
    following = await db.follows.find_one({"follower_id": user["_id"], "following_id": user_id}) is not None
    data = public_user(target)
    data["is_following"] = following
    data["is_me"] = user_id == user["_id"]
    data["posts"] = [await serialize_post(p, user["_id"]) for p in posts]
    return data


@api.post("/users/{user_id}/follow")
async def toggle_follow(user_id: str, user: dict = Depends(get_current_user)):
    if user_id == user["_id"]:
        raise HTTPException(400, "Cannot follow yourself")
    target = await db.users.find_one({"_id": user_id})
    if not target:
        raise HTTPException(404, "User not found")
    existing = await db.follows.find_one({"follower_id": user["_id"], "following_id": user_id})
    if existing:
        await db.follows.delete_one({"_id": existing["_id"]})
        await db.users.update_one({"_id": user_id}, {"$inc": {"followers_count": -1}})
        await db.users.update_one({"_id": user["_id"]}, {"$inc": {"following_count": -1}})
        return {"following": False}
    await db.follows.insert_one({"_id": uuid.uuid4().hex, "follower_id": user["_id"], "following_id": user_id, "created_at": now_utc().isoformat()})
    await db.users.update_one({"_id": user_id}, {"$inc": {"followers_count": 1}})
    await db.users.update_one({"_id": user["_id"]}, {"$inc": {"following_count": 1}})
    return {"following": True}


@api.get("/discover/users")
async def discover_users(user: dict = Depends(get_current_user)):
    cursor = db.users.find({"_id": {"$ne": user["_id"]}}).sort("followers_count", -1).limit(30)
    users = await cursor.to_list(length=30)
    return {"users": [public_user(u) for u in users]}


@api.get("/search")
async def search(q: str = Query(""), user: dict = Depends(get_current_user)):
    users, posts = [], []
    if q.strip():
        uc = db.users.find({"$or": [{"username": {"$regex": q, "$options": "i"}}, {"name": {"$regex": q, "$options": "i"}}], "_id": {"$ne": user["_id"]}}).limit(20)
        users = [public_user(u) for u in await uc.to_list(length=20)]
        pc = db.posts.find({"caption": {"$regex": q, "$options": "i"}, "deleted_at": None}).sort("created_at", -1).limit(20)
        posts = [await serialize_post(p, user["_id"]) for p in await pc.to_list(length=20)]
        await db.search_history.insert_one({"_id": uuid.uuid4().hex, "user_id": user["_id"], "query": q, "created_at": now_utc().isoformat()})
    return {"users": users, "posts": posts}


@api.get("/search/history")
async def search_history(user: dict = Depends(get_current_user)):
    hist = await db.search_history.find({"user_id": user["_id"]}).sort("created_at", -1).limit(30).to_list(length=30)
    seen, out = set(), []
    for h in hist:
        if h["query"] in seen:
            continue
        seen.add(h["query"])
        out.append({"id": h["_id"], "query": h["query"]})
        if len(out) >= 12:
            break
    return {"history": out}


# ---------------------------------------------------------------------------
# Wallet
# ---------------------------------------------------------------------------
@api.get("/wallet")
async def wallet(user: dict = Depends(get_current_user)):
    txns = await db.transactions.find({"user_id": user["_id"]}).sort("created_at", -1).limit(100).to_list(length=100)
    currency = user.get("currency", "INR")
    return {
        "balance": round(user.get("wallet_balance", 0.0), 2),
        "currency": currency,
        "symbol": CURRENCY_SYMBOL[currency],
        "withdraw_min": WITHDRAW_MIN[currency],
        "withdraw_max": WITHDRAW_MAX[currency],
        "transactions": [{
            "id": t["_id"], "kind": t["kind"], "amount": round(t["amount"], 2),
            "description": t.get("description", ""), "status": t.get("status", "completed"),
            "created_at": t.get("created_at"),
        } for t in txns],
    }


@api.post("/wallet/withdraw")
async def withdraw(data: WithdrawIn, user: dict = Depends(get_current_user)):
    currency = user.get("currency", "INR")
    balance = user.get("wallet_balance", 0.0)
    if data.amount < WITHDRAW_MIN[currency]:
        raise HTTPException(400, f"Minimum withdrawal is {CURRENCY_SYMBOL[currency]}{WITHDRAW_MIN[currency]}")
    if data.amount > WITHDRAW_MAX[currency]:
        raise HTTPException(400, f"Maximum withdrawal is {CURRENCY_SYMBOL[currency]}{WITHDRAW_MAX[currency]}")
    if data.amount > balance:
        raise HTTPException(400, "Insufficient balance")
    await db.users.update_one({"_id": user["_id"]}, {"$inc": {"wallet_balance": -data.amount}})
    wd = {
        "_id": uuid.uuid4().hex, "user_id": user["_id"], "amount": data.amount, "currency": currency,
        "account_name": data.account_name, "account_details": data.account_details,
        "status": "pending", "created_at": now_utc().isoformat(),
    }
    await db.withdrawals.insert_one(wd)
    await db.transactions.insert_one({
        "_id": uuid.uuid4().hex, "user_id": user["_id"], "kind": "withdrawal", "amount": -data.amount,
        "currency": currency, "description": f"Withdrawal to {data.account_details}", "status": "pending",
        "created_at": now_utc().isoformat(),
    })
    return {"ok": True, "status": "pending", "withdrawal_id": wd["_id"]}


# ---------------------------------------------------------------------------
# Premium
# ---------------------------------------------------------------------------
@api.get("/premium/status")
async def premium_status(user: dict = Depends(get_current_user)):
    currency = user.get("currency", "INR")
    win = premium_window_state(user)
    return {
        "is_premium": is_premium_active(user),
        "premium_until": user.get("premium_until"),
        "window": win,
        "window_hours": PREMIUM_WINDOW_HOURS,
        "price": PREMIUM_PRICE[currency],
        "currency": currency,
        "symbol": CURRENCY_SYMBOL[currency],
        "payment_details": PAYMENT_DETAILS[currency],
        "limits": {"free": FREE_LIMITS, "premium": PREMIUM_LIMITS},
    }


@api.post("/premium/subscribe")
async def subscribe(data: SubscribeIn, user: dict = Depends(get_current_user)):
    currency = user.get("currency", "INR")
    until = (now_utc() + timedelta(days=30)).isoformat()
    await db.users.update_one({"_id": user["_id"]}, {"$set": {"premium_until": until}})
    await db.payments.insert_one({
        "_id": uuid.uuid4().hex, "user_id": user["_id"], "type": "premium", "amount": PREMIUM_PRICE[currency],
        "currency": currency, "method": data.method, "reference": data.reference, "status": "verified",
        "created_at": now_utc().isoformat(),
    })
    fresh = await db.users.find_one({"_id": user["_id"]})
    return {"ok": True, "premium_until": until, "user": public_user(fresh)}


@api.post("/premium/start-window")
async def start_window(user: dict = Depends(get_current_user)):
    if not is_premium_active(user):
        raise HTTPException(403, "Premium subscription required")
    win = premium_window_state(user)
    if win["active"]:
        return {"ok": True, "window": win}
    if win["started_today"]:
        raise HTTPException(400, "Today's premium window is already used. Come back tomorrow.")
    await db.users.update_one({"_id": user["_id"]}, {"$set": {"window_start": now_utc().isoformat()}})
    fresh = await db.users.find_one({"_id": user["_id"]})
    return {"ok": True, "window": premium_window_state(fresh)}


# ---------------------------------------------------------------------------
# Find Partner (premium)
# ---------------------------------------------------------------------------
@api.get("/partner/suggestions")
async def partner_suggestions(user: dict = Depends(get_current_user)):
    if not is_premium_active(user):
        raise HTTPException(403, "Find Partner is a Premium feature")
    decided = await db.partner_decisions.find({"user_id": user["_id"]}).to_list(length=1000)
    decided_ids = {d["target_id"] for d in decided}
    decided_ids.add(user["_id"])
    cursor = db.users.find({"_id": {"$nin": list(decided_ids)}}).limit(20)
    users = await cursor.to_list(length=20)
    return {"suggestions": [public_user(u) for u in users]}


@api.post("/partner/decide")
async def partner_decide(target_id: str = Query(...), decision: Literal["interested", "skip"] = Query(...), user: dict = Depends(get_current_user)):
    if not is_premium_active(user):
        raise HTTPException(403, "Find Partner is a Premium feature")
    await db.partner_decisions.update_one(
        {"user_id": user["_id"], "target_id": target_id},
        {"$set": {"decision": decision, "created_at": now_utc().isoformat()}},
        upsert=True,
    )
    matched = False
    if decision == "interested":
        reverse = await db.partner_decisions.find_one({"user_id": target_id, "target_id": user["_id"], "decision": "interested"})
        if reverse:
            matched = True
            pair = sorted([user["_id"], target_id])
            await db.matches.update_one(
                {"users": pair},
                {"$setOnInsert": {"_id": uuid.uuid4().hex, "users": pair, "created_at": now_utc().isoformat()}},
                upsert=True,
            )
    return {"ok": True, "matched": matched}


# ---------------------------------------------------------------------------
# Messaging
# ---------------------------------------------------------------------------
def conv_id(a: str, b: str) -> str:
    return "_".join(sorted([a, b]))


@api.get("/conversations")
async def conversations(user: dict = Depends(get_current_user)):
    convs = await db.conversations.find({"participants": user["_id"]}).sort("updated_at", -1).to_list(length=100)
    out = []
    for c in convs:
        others = [p for p in c["participants"] if p != user["_id"]]
        if not others:
            continue
        other = await db.users.find_one({"_id": others[0]})
        if not other:
            continue
        out.append({
            "id": c["_id"],
            "other": {"id": other["_id"], "username": other.get("username"), "name": other.get("name"), "avatar_path": other.get("avatar_path")},
            "last_message": c.get("last_message", ""),
            "updated_at": c.get("updated_at"),
        })
    return {"conversations": out}


def serialize_message(m: dict, viewer_id: str) -> dict:
    reactions = m.get("reactions") or {}
    counts: dict = {}
    for emoji in reactions.values():
        counts[emoji] = counts.get(emoji, 0) + 1
    return {
        "id": m["_id"], "text": m.get("text", ""), "media_path": m.get("media_path"),
        "media_type": m.get("media_type"), "sender_id": m["sender_id"], "created_at": m["created_at"],
        "reactions": counts, "my_reaction": reactions.get(viewer_id),
    }


@api.get("/conversations/{other_id}/messages")
async def get_messages(other_id: str, user: dict = Depends(get_current_user)):
    cid = conv_id(user["_id"], other_id)
    msgs = await db.messages.find({"conversation_id": cid}).sort("created_at", 1).limit(200).to_list(length=200)
    other = await db.users.find_one({"_id": other_id})
    return {
        "messages": [serialize_message(m, user["_id"]) for m in msgs],
        "other": {"id": other["_id"], "username": other.get("username"), "name": other.get("name"), "avatar_path": other.get("avatar_path")} if other else None,
    }


@api.post("/messages/{message_id}/react")
async def react_message(message_id: str, data: ReactIn, user: dict = Depends(get_current_user)):
    msg = await db.messages.find_one({"_id": message_id})
    if not msg:
        raise HTTPException(404, "Message not found")
    reactions = msg.get("reactions") or {}
    key = f"reactions.{user['_id']}"
    if reactions.get(user["_id"]) == data.emoji:
        await db.messages.update_one({"_id": message_id}, {"$unset": {key: ""}})
    else:
        await db.messages.update_one({"_id": message_id}, {"$set": {key: data.emoji}})
    fresh = await db.messages.find_one({"_id": message_id})
    return serialize_message(fresh, user["_id"])


@api.post("/conversations/{other_id}/messages")
async def send_message(other_id: str, data: MessageIn, user: dict = Depends(get_current_user)):
    if not data.text and not data.media_path:
        raise HTTPException(400, "Empty message")
    other = await db.users.find_one({"_id": other_id})
    if not other:
        raise HTTPException(404, "User not found")
    cid = conv_id(user["_id"], other_id)
    msg = {
        "_id": uuid.uuid4().hex, "conversation_id": cid, "sender_id": user["_id"],
        "text": data.text, "media_path": data.media_path, "media_type": data.media_type,
        "created_at": now_utc().isoformat(),
    }
    await db.messages.insert_one(msg)
    await db.conversations.update_one(
        {"_id": cid},
        {"$set": {"last_message": data.text or "\U0001F4CE Media", "updated_at": now_utc().isoformat(), "participants": sorted([user["_id"], other_id])},
         "$setOnInsert": {"_id": cid, "created_at": now_utc().isoformat()}},
        upsert=True,
    )
    return serialize_message(msg, user["_id"])


# ---------------------------------------------------------------------------
# AI Camera Roast
# ---------------------------------------------------------------------------
ROAST_SYSTEM = (
    "You are a witty, playful comedian for a fun social app. Look at the selfie and write ONE short, "
    "light-hearted, PG-rated roast (2-3 sentences max). Be clever and funny like a friend teasing a friend. "
    "Absolutely no cruelty, slurs, body-shaming, or genuinely hurtful remarks. Keep it warm and silly. "
    "End with a fun emoji."
)


@api.post("/roast")
async def roast(data: RoastIn, user: dict = Depends(get_current_user)):
    try:
        from emergentintegrations.llm.chat import LlmChat, UserMessage, ImageContent, TextDelta, StreamDone
    except Exception as e:
        logger.error(f"emergentintegrations import failed: {e}")
        raise HTTPException(500, "AI service unavailable")

    b64 = data.image_base64
    if "," in b64:
        b64 = b64.split(",", 1)[1]

    chat = LlmChat(
        api_key=EMERGENT_KEY,
        session_id=f"roast-{user['_id']}-{uuid.uuid4().hex[:8]}",
        system_message=ROAST_SYSTEM,
    ).with_model("openai", "gpt-5.4")

    text_parts = []
    try:
        message = UserMessage(text="Roast me based on this selfie! Keep it playful and funny.", file_contents=[ImageContent(image_base64=b64)])
        async for ev in chat.stream_message(message):
            if isinstance(ev, TextDelta):
                text_parts.append(ev.content)
            elif isinstance(ev, StreamDone):
                break
    except Exception as e:
        logger.error(f"roast generation failed: {e}")
        raise HTTPException(500, "Could not generate roast. Try again.")

    roast_text = "".join(text_parts).strip() or "You're so unique the AI ran out of words."
    await db.roasts.insert_one({"_id": uuid.uuid4().hex, "user_id": user["_id"], "roast": roast_text, "created_at": now_utc().isoformat()})
    return {"roast": roast_text}


# ---------------------------------------------------------------------------
# Marketplace / Ads
# ---------------------------------------------------------------------------
@api.get("/ads")
async def list_ads(user: dict = Depends(get_current_user)):
    ads = await db.ads.find({"status": "active", "deleted_at": None}).sort("created_at", -1).limit(50).to_list(length=50)
    out = []
    for a in ads:
        owner = await db.users.find_one({"_id": a["user_id"]})
        out.append({
            "id": a["_id"], "title": a["title"], "description": a.get("description", ""),
            "media_path": a["media_path"], "link": a.get("link", ""),
            "advertiser": {"username": owner.get("username"), "name": owner.get("name")} if owner else None,
            "created_at": a["created_at"],
        })
    currency = user.get("currency", "INR")
    return {"ads": out, "ad_price": AD_PRICE[currency], "currency": currency, "symbol": CURRENCY_SYMBOL[currency]}


@api.post("/ads")
async def create_ad(data: AdIn, user: dict = Depends(get_current_user)):
    currency = user.get("currency", "INR")
    ad = {
        "_id": uuid.uuid4().hex, "user_id": user["_id"], "title": data.title, "description": data.description,
        "media_path": data.media_path, "link": data.link, "status": "active",
        "amount": AD_PRICE[currency], "currency": currency, "deleted_at": None,
        "created_at": now_utc().isoformat(),
    }
    await db.ads.insert_one(ad)
    await db.payments.insert_one({
        "_id": uuid.uuid4().hex, "user_id": user["_id"], "type": "ad", "amount": AD_PRICE[currency],
        "currency": currency, "method": "manual", "reference": "", "status": "verified", "created_at": now_utc().isoformat(),
    })
    return {"ok": True, "id": ad["_id"]}


app.include_router(api)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
async def on_startup():
    try:
        await db.users.create_index("email", unique=True)
        await db.users.create_index("username")
        await db.posts.create_index([("created_at", -1)])
    except Exception as e:
        logger.error(f"index setup failed: {e}")
    try:
        await run_in_threadpool(init_storage)
        logger.info("storage initialized")
    except Exception as e:
        logger.error(f"storage init failed: {e}")


@app.on_event("shutdown")
async def on_shutdown():
    client.close()
