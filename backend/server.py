import os
import re
import json
import hmac
import hashlib
import uuid
import logging
from pathlib import Path
from datetime import datetime, timedelta, timezone
from typing import List, Optional, Literal

import jwt
import requests
from dotenv import load_dotenv
from fastapi import FastAPI, APIRouter, HTTPException, Depends, UploadFile, File, Query, Response, Request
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
JWT_SECRET = os.environ.get("JWT_SECRET")
if not JWT_SECRET:
    raise RuntimeError("JWT_SECRET environment variable is required")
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


def storage_key() -> str:
    key = os.environ.get("EMERGENT_STORAGE_KEY")
    if not key:
        raise RuntimeError("EMERGENT_STORAGE_KEY is not set")
    return key


def init_storage():
    # Back-compat shim: new storage uses the key directly as X-Storage-Key (no /init).
    return storage_key()


def put_object(path: str, data: bytes, content_type: str) -> dict:
    resp = requests.put(
        f"{STORAGE_URL}/objects/{path}",
        headers={"X-Storage-Key": storage_key(), "Content-Type": content_type},
        data=data,
        timeout=120,
    )
    resp.raise_for_status()
    return resp.json()


def get_object(path: str):
    resp = requests.get(f"{STORAGE_URL}/objects/{path}", headers={"X-Storage-Key": storage_key()}, timeout=60)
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
PREMIUM_PRICE = {"INR": 199, "NGN": 2900}
PREMIUM_PRICE_YEAR = {"INR": 2388, "NGN": 34600}
AD_PRICE = {"INR": 127, "NGN": 1850}
AD_PRICE_YEAR = {"INR": 1524, "NGN": 22100}
WITHDRAW_MIN = {"INR": 100, "NGN": 1450}
WITHDRAW_MAX = {"INR": 500000, "NGN": 7250000}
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


class Music(BaseModel):
    id: str = ""
    title: str
    artist: str = ""
    artwork: str = ""
    preview_url: str = ""


class PostIn(BaseModel):
    media_path: str
    media_type: Literal["image", "video"] = "image"
    caption: str = ""
    music: Optional[Music] = None
    overlay_text: Optional[str] = None
    filter: Optional[str] = None
    crop: Optional[str] = None
    trim_start: Optional[float] = None
    trim_end: Optional[float] = None


class CommentIn(BaseModel):
    text: str = Field(min_length=1, max_length=500)


class WithdrawIn(BaseModel):
    amount: float
    account_name: str = Field(min_length=1)
    account_details: str = Field(min_length=1)


class SubscribeIn(BaseModel):
    method: str
    reference: str = ""
    plan: str = "monthly"


class RoastIn(BaseModel):
    image_base64: str


class ProfileUpdateIn(BaseModel):
    name: Optional[str] = None
    bio: Optional[str] = None
    avatar_path: Optional[str] = None
    location: Optional[str] = None
    website: Optional[str] = None
    is_private: Optional[bool] = None
    language: Optional[str] = None


class MessageIn(BaseModel):
    text: str = ""
    media_path: Optional[str] = None
    media_type: Optional[str] = None
    keep: bool = False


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
        "location": u.get("location", ""),
        "website": u.get("website", ""),
        "is_private": u.get("is_private", False),
        "language": u.get("language", "en"),
        "is_admin": u.get("is_admin", False),
        "country": u.get("country"),
        "currency": u.get("currency"),
        "followers_count": u.get("followers_count", 0),
        "following_count": u.get("following_count", 0),
        "posts_count": u.get("posts_count", 0),
        "is_premium": is_premium_active(u),
        "wallet_balance": round(u.get("wallet_balance", 0.0), 2),
        "monetization_eligible": u.get("followers_count", 0) >= MONETIZATION_FOLLOWERS,
        "verified": u.get("followers_count", 0) >= MONETIZATION_FOLLOWERS or bool(u.get("verified")),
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


async def bump_usage_and_reward(user: dict, action: str, give_reward: bool = True):
    key = today_key()
    await db.daily_usage.update_one(
        {"user_id": user["_id"], "date": key},
        {"$inc": {action: 1}},
        upsert=True,
    )
    if not give_reward:
        return 0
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


async def llm_text(system: str, prompt: str, provider: str = "openai", model: str = "gpt-5.4") -> str:
    from emergentintegrations.llm.chat import LlmChat, UserMessage
    chat = LlmChat(api_key=EMERGENT_KEY, session_id=f"util-{uuid.uuid4().hex[:8]}", system_message=system).with_model(provider, model)
    resp = await chat.send_message(UserMessage(text=prompt))
    return resp if isinstance(resp, str) else str(resp)


COMMENT_MIN_WORDS = 7


async def comment_is_rewardable(text: str) -> bool:
    words = re.findall(r"[\w']+", text or "", flags=re.UNICODE)
    if len(words) < COMMENT_MIN_WORDS:
        return False
    try:
        ans = await llm_text(
            "You are a strict classifier. Answer with only 'YES' or 'NO'. "
            "Does the user's message read as a coherent, meaningful sentence in some language "
            "(not spam, gibberish, repeated words, or random characters)?",
            text,
        )
        return ans.strip().upper().startswith("Y")
    except Exception as e:
        logger.error(f"comment sense-check failed: {e}")
        return False  # fail closed: no reward if we cannot verify quality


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


@api.delete("/auth/me")
async def delete_account(user: dict = Depends(get_current_user)):
    uid = user["_id"]
    await db.posts.delete_many({"user_id": uid})
    await db.likes.delete_many({"user_id": uid})
    await db.comments.delete_many({"user_id": uid})
    await db.follows.delete_many({"$or": [{"follower_id": uid}, {"following_id": uid}]})
    await db.conversations.delete_many({"participants": uid})
    await db.messages.delete_many({"sender_id": uid})
    await db.stories.delete_many({"user_id": uid})
    await db.ads.delete_many({"user_id": uid})
    await db.payments.delete_many({"user_id": uid})
    await db.search_history.delete_many({"user_id": uid})
    await db.daily_usage.delete_many({"user_id": uid})
    await db.transactions.delete_many({"user_id": uid})
    await db.withdrawals.delete_many({"user_id": uid})
    await db.matches.delete_many({"$or": [{"user_id": uid}, {"target_id": uid}]})
    await db.partner_decisions.delete_many({"$or": [{"user_id": uid}, {"target_id": uid}]})
    await db.roasts.delete_many({"user_id": uid})
    await db.users.delete_one({"_id": uid})
    return {"ok": True}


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
        "views_count": p.get("views_count", 0),
        "created_at": p.get("created_at"),
        "liked_by_me": liked,
        "is_ad": p.get("is_ad", False),
        "music": p.get("music"),
        "overlay_text": p.get("overlay_text"),
        "filter": p.get("filter"),
        "crop": p.get("crop"),
        "trim_start": p.get("trim_start"),
        "trim_end": p.get("trim_end"),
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
        "music": data.music.dict() if (data.music and data.media_type == "video") else None,
        "overlay_text": (data.overlay_text or "").strip()[:120] or None,
        "filter": data.filter or None,
        "crop": data.crop if data.media_type == "video" else None,
        "trim_start": data.trim_start if data.media_type == "video" else None,
        "trim_end": data.trim_end if data.media_type == "video" else None,
        "likes_count": 0,
        "comments_count": 0,
        "views_count": 0,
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
async def list_posts(skip: int = 0, limit: int = 10, scope: str = "for_you", user: dict = Depends(get_current_user)):
    follows = await db.follows.find({"follower_id": user["_id"]}).to_list(length=2000)
    followed_ids = [f["following_id"] for f in follows]
    if scope == "following":
        # Following feed: only posts from people the user follows, newest first.
        posts = await db.posts.find({"deleted_at": None, "user_id": {"$in": followed_ids}}).sort("created_at", -1).skip(skip).limit(limit).to_list(length=limit)
        return {"posts": [await serialize_post(p, user["_id"]) for p in posts], "skip": skip, "limit": limit}
    # Smart feed: boost people you follow and creators whose posts you've liked.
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


@api.post("/posts/{post_id}/view")
async def view_post(post_id: str, user: dict = Depends(get_current_user)):
    p = await db.posts.find_one({"_id": post_id, "deleted_at": None})
    if not p:
        raise HTTPException(404, "Post not found")
    if p["user_id"] != user["_id"]:
        await db.posts.update_one({"_id": post_id}, {"$inc": {"views_count": 1}})
        return {"ok": True, "views_count": p.get("views_count", 0) + 1}
    return {"ok": True, "views_count": p.get("views_count", 0)}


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
        # Likes are permanent — unliking is disabled to prevent reward farming.
        return {"liked": True, "likes_count": p.get("likes_count", 0), "reward": 0}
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
    rewardable = p["user_id"] != user["_id"] and await comment_is_rewardable(data.text)
    reward = await bump_usage_and_reward(user, "comment", give_reward=rewardable)
    return {"id": comment["_id"], "text": comment["text"], "created_at": comment["created_at"], "reward": reward,
            "reward_hint": None if rewardable else "Write a meaningful comment of 7+ words to earn a reward.",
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


async def _people(ids: list, viewer_id: str) -> list:
    if not ids:
        return []
    users = await db.users.find({"_id": {"$in": ids}}).to_list(length=1000)
    by_id = {u["_id"]: u for u in users}
    my_follows = await db.follows.find({"follower_id": viewer_id}).to_list(length=5000)
    following_ids = {f["following_id"] for f in my_follows}
    out = []
    for uid in ids:
        u = by_id.get(uid)
        if not u:
            continue
        d = public_user(u)
        d["is_following"] = uid in following_ids
        d["is_me"] = uid == viewer_id
        out.append(d)
    return out


@api.get("/users/{user_id}/followers")
async def list_followers(user_id: str, user: dict = Depends(get_current_user)):
    rels = await db.follows.find({"following_id": user_id}).sort("created_at", -1).to_list(length=1000)
    return {"users": await _people([r["follower_id"] for r in rels], user["_id"])}


@api.get("/users/{user_id}/following")
async def list_following(user_id: str, user: dict = Depends(get_current_user)):
    rels = await db.follows.find({"follower_id": user_id}).sort("created_at", -1).to_list(length=1000)
    return {"users": await _people([r["following_id"] for r in rels], user["_id"])}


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
    pending = await db.payments.find_one({"user_id": user["_id"], "type": "premium", "status": "pending"})
    return {
        "is_premium": is_premium_active(user),
        "premium_until": user.get("premium_until"),
        "window": win,
        "pending": bool(pending),
        "window_hours": PREMIUM_WINDOW_HOURS,
        "price": PREMIUM_PRICE[currency],
        "price_year": PREMIUM_PRICE_YEAR[currency],
        "ad_price": AD_PRICE[currency],
        "ad_price_year": AD_PRICE_YEAR[currency],
        "currency": currency,
        "symbol": CURRENCY_SYMBOL[currency],
        "payment_details": PAYMENT_DETAILS[currency],
        "limits": {"free": FREE_LIMITS, "premium": PREMIUM_LIMITS},
    }


@api.post("/premium/subscribe")
async def subscribe(data: SubscribeIn, user: dict = Depends(get_current_user)):
    currency = user.get("currency", "INR")
    plan = "yearly" if data.plan == "yearly" else "monthly"
    amount = PREMIUM_PRICE_YEAR[currency] if plan == "yearly" else PREMIUM_PRICE[currency]
    existing = await db.payments.find_one({"user_id": user["_id"], "type": "premium", "status": "pending"})
    if existing:
        return {"ok": True, "status": "pending", "message": "Your request is already pending confirmation."}
    await db.payments.insert_one({
        "_id": uuid.uuid4().hex, "user_id": user["_id"], "type": "premium", "amount": amount, "plan": plan,
        "currency": currency, "method": data.method, "reference": data.reference, "status": "pending",
        "created_at": now_utc().isoformat(),
    })
    return {"ok": True, "status": "pending", "message": "Payment submitted. Premium activates once we confirm it."}


async def require_admin(user: dict = Depends(get_current_user)) -> dict:
    if not user.get("is_admin"):
        raise HTTPException(403, "Admin access required")
    return user


@api.get("/admin/premium/requests")
async def admin_premium_requests(admin: dict = Depends(require_admin)):
    pend = await db.payments.find({"type": "premium", "status": "pending"}).sort("created_at", -1).to_list(length=500)
    out = []
    for p in pend:
        u = await db.users.find_one({"_id": p["user_id"]})
        out.append({
            "id": p["_id"],
            "user": public_user(u) if u else None,
            "amount": p["amount"],
            "currency": p["currency"],
            "symbol": CURRENCY_SYMBOL.get(p["currency"], ""),
            "method": p.get("method"),
            "reference": p.get("reference"),
            "created_at": p["created_at"],
        })
    return {"requests": out}


@api.post("/admin/premium/{payment_id}/confirm")
async def admin_premium_confirm(payment_id: str, admin: dict = Depends(require_admin)):
    rec = await db.payments.find_one({"_id": payment_id, "type": "premium"})
    if not rec:
        raise HTTPException(404, "Request not found")
    if rec["status"] == "active":
        return {"ok": True, "status": "active"}
    until = await _activate_premium(rec["user_id"], 365 if rec.get("plan") == "yearly" else 30)
    await db.payments.update_one({"_id": payment_id}, {"$set": {"status": "active", "activated_at": now_utc().isoformat(), "confirmed_by": admin["_id"]}})
    return {"ok": True, "status": "active", "premium_until": until}


@api.post("/admin/premium/{payment_id}/reject")
async def admin_premium_reject(payment_id: str, admin: dict = Depends(require_admin)):
    rec = await db.payments.find_one({"_id": payment_id, "type": "premium"})
    if not rec:
        raise HTTPException(404, "Request not found")
    await db.payments.update_one({"_id": payment_id}, {"$set": {"status": "rejected", "rejected_at": now_utc().isoformat()}})
    return {"ok": True, "status": "rejected"}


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
        "reactions": counts, "my_reaction": reactions.get(viewer_id), "keep": bool(m.get("keep")),
    }


@api.get("/conversations/{other_id}/messages")
async def get_messages(other_id: str, user: dict = Depends(get_current_user)):
    cid = conv_id(user["_id"], other_id)
    now = now_utc()
    # Disappearing messages: expire seen ones whose minute is up (unless kept).
    await db.messages.delete_many({"conversation_id": cid, "keep": {"$ne": True}, "expire_at": {"$ne": None, "$lt": now.isoformat()}})
    # Mark the other person's messages as seen now and schedule their expiry.
    await db.messages.update_many(
        {"conversation_id": cid, "sender_id": other_id, "seen_at": None, "keep": {"$ne": True}},
        {"$set": {"seen_at": now.isoformat(), "expire_at": (now + timedelta(seconds=60)).isoformat()}},
    )
    msgs = await db.messages.find({"conversation_id": cid}).sort("created_at", 1).limit(200).to_list(length=200)
    other = await db.users.find_one({"_id": other_id})
    online, other_typing, last_seen = False, False, None
    if other:
        last_seen = other.get("last_seen")
        if last_seen:
            try:
                online = (now_utc() - datetime.fromisoformat(last_seen)).total_seconds() < 60
            except Exception:
                online = False
        td = await db.typing.find_one({"conversation_id": cid, "user_id": other_id})
        if td and td.get("until"):
            try:
                other_typing = datetime.fromisoformat(td["until"]) > now_utc()
            except Exception:
                other_typing = False
    return {
        "messages": [serialize_message(m, user["_id"]) for m in msgs],
        "other": {"id": other["_id"], "username": other.get("username"), "name": other.get("name"), "avatar_path": other.get("avatar_path")} if other else None,
        "other_online": online, "other_typing": other_typing, "other_last_seen": last_seen,
    }


@api.post("/presence/ping")
async def presence_ping(user: dict = Depends(get_current_user)):
    await db.users.update_one({"_id": user["_id"]}, {"$set": {"last_seen": now_utc().isoformat()}})
    return {"ok": True}


@api.post("/conversations/{other_id}/typing")
async def set_typing(other_id: str, user: dict = Depends(get_current_user)):
    cid = conv_id(user["_id"], other_id)
    await db.typing.update_one(
        {"conversation_id": cid, "user_id": user["_id"]},
        {"$set": {"until": (now_utc() + timedelta(seconds=6)).isoformat()}},
        upsert=True,
    )
    return {"ok": True}


class TranslateIn(BaseModel):
    text: str
    target: str = "English"


@api.post("/translate")
async def translate(data: TranslateIn, user: dict = Depends(get_current_user)):
    if not data.text.strip():
        return {"translated": ""}
    try:
        out = await llm_text(
            f"You are a professional translator. Translate the user's text into {data.target}. "
            "Output ONLY the translated text with no quotes, labels, or explanations.",
            data.text,
        )
        return {"translated": out.strip()}
    except Exception as e:
        logger.error(f"translate failed: {e}")
        raise HTTPException(500, "Translation failed")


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
        "keep": data.keep, "seen_at": None, "expire_at": None,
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
    return {"ads": out, "ad_price": 0, "currency": currency, "symbol": CURRENCY_SYMBOL[currency], "is_premium": is_premium_active(user)}


@api.post("/ads")
async def create_ad(data: AdIn, user: dict = Depends(get_current_user)):
    if not is_premium_active(user):
        raise HTTPException(403, "Go Premium to promote your products on the Marketplace.")
    currency = user.get("currency", "INR")
    ad = {
        "_id": uuid.uuid4().hex, "user_id": user["_id"], "title": data.title, "description": data.description,
        "media_path": data.media_path, "link": data.link, "status": "active",
        "amount": 0, "currency": currency, "deleted_at": None,
        "created_at": now_utc().isoformat(),
    }
    await db.ads.insert_one(ad)
    return {"ok": True, "id": ad["_id"]}


# ---------------------------------------------------------------------------
# Stories (24h)
# ---------------------------------------------------------------------------
class StoryIn(BaseModel):
    media_path: str
    media_type: Literal["image", "video"] = "image"


@api.post("/stories")
async def create_story(data: StoryIn, user: dict = Depends(get_current_user)):
    s = {
        "_id": uuid.uuid4().hex, "user_id": user["_id"], "media_path": data.media_path,
        "media_type": data.media_type, "created_at": now_utc().isoformat(),
        "expires_at": (now_utc() + timedelta(hours=24)).isoformat(),
    }
    await db.stories.insert_one(s)
    return {"ok": True, "id": s["_id"]}


@api.get("/stories")
async def list_stories(user: dict = Depends(get_current_user)):
    follows = await db.follows.find({"follower_id": user["_id"]}).to_list(length=2000)
    ids = {f["following_id"] for f in follows}
    ids.add(user["_id"])
    now_iso = now_utc().isoformat()
    stories = await db.stories.find({"user_id": {"$in": list(ids)}, "expires_at": {"$gt": now_iso}}).sort("created_at", 1).to_list(length=500)
    grouped: dict = {}
    for st in stories:
        grouped.setdefault(st["user_id"], []).append({"id": st["_id"], "media_path": st["media_path"], "media_type": st.get("media_type", "image"), "created_at": st["created_at"]})
    out = []
    for uid, items in grouped.items():
        u = await db.users.find_one({"_id": uid})
        if not u:
            continue
        out.append({
            "user": {"id": u["_id"], "username": u.get("username"), "name": u.get("name"), "avatar_path": u.get("avatar_path")},
            "items": items, "is_me": uid == user["_id"],
        })
    out.sort(key=lambda g: (not g["is_me"]))  # self first
    return {"stories": out}


# ---------------------------------------------------------------------------
# Payments — Razorpay (backend-verified). Premium/ads activate only on verify.
# ---------------------------------------------------------------------------
PAYMENT_PRODUCTS = {"premium": {"amount": 19900, "currency": "INR", "label": "Hello Premium (monthly)"}}


def razorpay_client():
    kid = os.environ.get("RAZORPAY_KEY_ID")
    ks = os.environ.get("RAZORPAY_KEY_SECRET")
    if not kid or not ks:
        return None
    import razorpay
    return razorpay.Client(auth=(kid, ks))


@api.get("/payments/config")
async def payments_config(user: dict = Depends(get_current_user)):
    return {"enabled": bool(os.environ.get("RAZORPAY_KEY_ID")), "key_id": os.environ.get("RAZORPAY_KEY_ID", "")}


class OrderIn(BaseModel):
    product: Literal["premium"] = "premium"


@api.post("/payments/order")
async def create_order(body: OrderIn, user: dict = Depends(get_current_user)):
    client = razorpay_client()
    if not client:
        raise HTTPException(503, "Payments are not configured yet")
    p = PAYMENT_PRODUCTS[body.product]
    order = client.order.create(data={
        "amount": p["amount"], "currency": p["currency"],
        "receipt": f"{user['_id'][:20]}-{body.product}-{int(now_utc().timestamp())}"[:40],
        "notes": {"user_id": user["_id"], "product": body.product},
    })
    await db.payments.insert_one({
        "_id": uuid.uuid4().hex, "user_id": user["_id"], "type": body.product,
        "amount": p["amount"], "currency": p["currency"], "razorpay_order_id": order["id"],
        "status": "pending", "method": "razorpay", "created_at": now_utc().isoformat(),
    })
    return {"order_id": order["id"], "amount": p["amount"], "currency": p["currency"], "key_id": os.environ["RAZORPAY_KEY_ID"]}


class VerifyIn(BaseModel):
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str


async def _activate_premium(user_id: str, days: int = 30):
    until = (now_utc() + timedelta(days=days)).isoformat()
    await db.users.update_one({"_id": user_id}, {"$set": {"premium_until": until}})
    return until


@api.post("/payments/verify")
async def verify_payment(body: VerifyIn, user: dict = Depends(get_current_user)):
    client = razorpay_client()
    if not client:
        raise HTTPException(503, "Payments are not configured yet")
    record = await db.payments.find_one({"razorpay_order_id": body.razorpay_order_id, "user_id": user["_id"]})
    if not record:
        raise HTTPException(404, "Unknown order")
    try:
        client.utility.verify_payment_signature({
            "razorpay_order_id": body.razorpay_order_id,
            "razorpay_payment_id": body.razorpay_payment_id,
            "razorpay_signature": body.razorpay_signature,
        })
        payment = client.payment.fetch(body.razorpay_payment_id)
    except Exception:
        raise HTTPException(400, "Invalid payment signature")
    if payment.get("order_id") != record["razorpay_order_id"] or payment.get("amount") != record["amount"] or payment.get("status") != "captured":
        raise HTTPException(400, "Payment is not a captured match")
    await db.payments.update_one({"_id": record["_id"], "status": {"$ne": "active"}}, {"$set": {"status": "active", "razorpay_payment_id": body.razorpay_payment_id, "activated_at": now_utc().isoformat()}})
    if record["type"] == "premium":
        until = await _activate_premium(user["_id"])
        fresh = await db.users.find_one({"_id": user["_id"]})
        return {"status": "active", "premium_until": until, "user": public_user(fresh)}
    return {"status": "active"}


@api.post("/payments/razorpay/webhook")
async def razorpay_webhook(request: Request):
    secret = os.environ.get("RAZORPAY_WEBHOOK_SECRET")
    if not secret:
        raise HTTPException(503, "Webhook not configured")
    raw = await request.body()
    signature = request.headers.get("x-razorpay-signature", "")
    expected = hmac.new(secret.encode(), raw, hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, signature):
        raise HTTPException(400, "Invalid webhook signature")
    event = json.loads(raw)
    if event.get("event") in ("order.paid", "payment.captured"):
        entity = event.get("payload", {}).get("payment", {}).get("entity", {})
        order_id = entity.get("order_id")
        if order_id:
            record = await db.payments.find_one({"razorpay_order_id": order_id})
            if record and entity.get("amount") == record["amount"] and entity.get("status") == "captured":
                await db.payments.update_one({"razorpay_order_id": order_id}, {"$set": {"status": "active", "razorpay_payment_id": entity["id"], "activated_at": now_utc().isoformat()}})
                if record.get("type") == "premium":
                    await _activate_premium(record["user_id"])
    return {"ok": True}


# ---------------------------------------------------------------------------
# Calls — Agora RTC token (voice/video). Native build only.
# ---------------------------------------------------------------------------
def _uid_from_id(user_id: str) -> int:
    return (int(hashlib.sha256(user_id.encode()).hexdigest(), 16) % (2 ** 31 - 2)) + 1


class CallTokenIn(BaseModel):
    peer_id: str
    mode: Literal["audio", "video"] = "video"
    channel: Optional[str] = None


@api.get("/calls/config")
async def calls_config(user: dict = Depends(get_current_user)):
    return {"enabled": bool(os.environ.get("AGORA_APP_ID")), "app_id": os.environ.get("AGORA_APP_ID", "")}


@api.post("/calls/token")
async def call_token(body: CallTokenIn, user: dict = Depends(get_current_user)):
    app_id = os.environ.get("AGORA_APP_ID")
    cert = os.environ.get("AGORA_APP_CERTIFICATE")
    if not app_id or not cert:
        raise HTTPException(503, "Calls are not configured yet")
    try:
        from agora_token_builder import RtcTokenBuilder
    except Exception:
        raise HTTPException(503, "Call token builder unavailable")
    channel = body.channel or ("call_" + conv_id(user["_id"], body.peer_id))
    uid = _uid_from_id(user["_id"])
    expires = int(now_utc().timestamp()) + 3600
    token = RtcTokenBuilder.buildTokenWithUid(app_id, cert, channel, uid, 1, expires)
    await db.calls.insert_one({
        "_id": uuid.uuid4().hex, "channel": channel, "caller_id": user["_id"],
        "peer_id": body.peer_id, "mode": body.mode, "created_at": now_utc().isoformat(),
    })
    return {"app_id": app_id, "channel": channel, "uid": uid, "token": token, "mode": body.mode, "expires_at": expires}


@api.get("/music/search")
async def music_search(q: str = Query(""), user: dict = Depends(get_current_user)):
    if not q.strip():
        return {"tracks": []}

    def fetch():
        r = requests.get("https://itunes.apple.com/search", params={"term": q, "media": "music", "limit": 25}, timeout=15)
        r.raise_for_status()
        return r.json().get("results", [])

    try:
        results = await run_in_threadpool(fetch)
    except Exception as e:
        logger.error(f"music search failed: {e}")
        return {"tracks": []}
    tracks = []
    for it in results:
        if not it.get("previewUrl"):
            continue
        tracks.append({
            "id": str(it.get("trackId", "")),
            "title": it.get("trackName", ""),
            "artist": it.get("artistName", ""),
            "artwork": (it.get("artworkUrl100") or "").replace("100x100bb", "200x200bb"),
            "preview_url": it.get("previewUrl"),
        })
    return {"tracks": tracks}


# ---------------------------------------------------------------------------
# AI voice assistant ("Hey")
# ---------------------------------------------------------------------------
class AssistantIn(BaseModel):
    message: str
    history: list = []


class TTSIn(BaseModel):
    text: str
    voice: str = "female"


VOICE_MAP = {"male": "onyx", "female": "nova"}

ASSISTANT_SYSTEM = (
    "You are Olliq, the charming, flirty and lovable in-app AI companion for the Olliqgram social app. "
    "Be warm, playful and a little flirty, and address the user by their @username sometimes so it feels personal. "
    "Keep replies short (1-4 sentences) because they are often read aloud. Help the user use the app and answer general questions. "
    "Screens you can guide users to: Feed/home, Wallet & earnings, AI Camera Roast, Profile, "
    "Create Post (photo/video with music, filters and text overlay), Search, Marketplace/Advertise "
    "(needs Premium), Find Partner (Premium), Messages/chat with translation, Stories, Premium upgrade, "
    "Settings, Edit Profile, and Followers/Following. "
    "Free users get 1 post, 15 likes and 15 comments a day; Premium unlocks more and rewards land in the wallet. "
    "If the user clearly wants to open a screen, append a final line exactly like ROUTE:/path using one of: "
    "/(tabs)/index, /(tabs)/wallet, /(tabs)/roast, /(tabs)/profile, /create-post, /search, /marketplace, "
    "/partner, /premium, /settings, /edit-profile, /messages. Use ROUTE:/create-post when the user wants to post. "
    "To open a direct chat with a specific person, instead append a final line CHAT:username (their @handle, no @). "
    "To run a search for people or posts, append a final line SEARCH:the query. "
    "Only append ONE directive (ROUTE, CHAT, or SEARCH) and only when the user intends that action."
)

VALID_ROUTES = {
    "/(tabs)/index", "/(tabs)/wallet", "/(tabs)/roast", "/(tabs)/profile", "/create-post",
    "/search", "/marketplace", "/partner", "/premium", "/settings", "/edit-profile", "/messages",
}


@api.post("/assistant/chat")
async def assistant_chat(data: AssistantIn, user: dict = Depends(get_current_user)):
    convo = ""
    for h in (data.history or [])[-6:]:
        role = h.get("role", "user")
        convo += f"{role}: {h.get('content', '')}\n"
    prompt = (f"The user's username is @{user.get('username', 'there')}; address them by it sometimes.\n" + convo + f"user: {data.message}").strip()
    try:
        text = await llm_text(ASSISTANT_SYSTEM, prompt)
    except Exception as e:
        logger.error(f"assistant chat failed: {e}")
        raise HTTPException(500, "Assistant is unavailable right now")
    route = None
    action = None
    if "ROUTE:" in text:
        head, _, tail = text.partition("ROUTE:")
        text = head.strip()
        candidate = tail.strip().split()[0].strip() if tail.strip() else ""
        if candidate in VALID_ROUTES:
            route = candidate
    elif "CHAT:" in text:
        head, _, tail = text.partition("CHAT:")
        text = head.strip()
        uname = tail.strip().split()[0].strip().lstrip("@") if tail.strip() else ""
        if uname:
            target = await db.users.find_one({"username": {"$regex": f"^{re.escape(uname)}$", "$options": "i"}})
            if target and target["_id"] != user["_id"]:
                action = {"type": "open_chat", "user_id": target["_id"], "username": target.get("username"), "name": target.get("name")}
                if not text:
                    text = f"Opening your chat with {target.get('name')}."
    elif "SEARCH:" in text:
        head, _, tail = text.partition("SEARCH:")
        text = head.strip()
        q = tail.strip()
        if q:
            action = {"type": "search", "query": q}
            if not text:
                text = f"Searching for \"{q}\"."
    return {"reply": text or "Sure!", "route": route, "action": action}


@api.post("/assistant/tts")
async def assistant_tts(data: TTSIn, user: dict = Depends(get_current_user)):
    from emergentintegrations.llm.openai import OpenAITextToSpeech
    txt = re.sub(r"https?://\S+", "", data.text or "")
    txt = re.sub(r"[*_#>~|`]", "", txt).strip()[:1000]
    if not txt:
        raise HTTPException(400, "Nothing to speak")
    voice = VOICE_MAP.get(data.voice, "nova")
    tts = OpenAITextToSpeech(api_key=EMERGENT_KEY)
    try:
        audio = await tts.generate_speech(text=txt, model="tts-1", voice=voice)
    except Exception as e:
        logger.error(f"tts failed: {e}")
        raise HTTPException(500, "Could not generate voice")
    path = f"{APP_NAME}/tts/{uuid.uuid4().hex}.mp3"
    await run_in_threadpool(put_object, path, audio, "audio/mpeg")
    return {"media_path": path}


@api.post("/assistant/stt")
async def assistant_stt(file: UploadFile = File(...), user: dict = Depends(get_current_user)):
    from emergentintegrations.llm.openai import OpenAISpeechToText
    import tempfile
    raw = await file.read()
    ext = (file.filename or "audio.m4a").split(".")[-1].lower()
    if ext not in ("mp3", "mp4", "mpeg", "mpga", "m4a", "wav", "webm"):
        ext = "m4a"
    tmp = tempfile.NamedTemporaryFile(delete=False, suffix=f".{ext}")
    tmp.write(raw)
    tmp.flush()
    tmp.close()
    stt = OpenAISpeechToText(api_key=EMERGENT_KEY)
    try:
        with open(tmp.name, "rb") as fh:
            result = await stt.transcribe(fh, model="whisper-1", response_format="json")
    except Exception as e:
        logger.error(f"stt failed: {e}")
        raise HTTPException(500, "Could not understand audio")
    finally:
        try:
            os.unlink(tmp.name)
        except OSError:
            pass
    text = getattr(result, "text", None)
    if text is None and isinstance(result, dict):
        text = result.get("text")
    return {"text": (text or "").strip()}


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
