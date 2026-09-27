"""Re-seed media for existing posts/stories/avatars after a fork rotated the
object-storage namespace (all pre-fork uploads 404). Uploads fresh working
files and rewrites media_path/avatar_path in Mongo."""
import asyncio
import uuid

import requests

from server import APP_NAME, db, put_object

VIDEO_URLS = [
    "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/360/Big_Buck_Bunny_360_10s_1MB.mp4",
    "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4",
    "https://download.samplelib.com/mp4/sample-5s.mp4",
    "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/360/Big_Buck_Bunny_360_10s_2MB.mp4",
]


def fetch(url: str) -> bytes:
    r = requests.get(url, timeout=90)
    r.raise_for_status()
    return r.content


def img_bytes(seed: str, w: int = 700, h: int = 900) -> bytes:
    return fetch(f"https://picsum.photos/seed/{seed}/{w}/{h}")


def upload(data: bytes, ext: str, ct: str) -> str:
    path = f"{APP_NAME}/uploads/seed/{uuid.uuid4().hex}.{ext}"
    put_object(path, data, ct)
    return path


async def main():
    videos = []
    for u in VIDEO_URLS:
        try:
            videos.append(fetch(u))
            print("downloaded video", u.split("/")[-1], len(videos[-1]))
        except Exception as e:
            print("video download failed", u, e)
    if not videos:
        raise SystemExit("no videos downloaded")

    vi = 0
    # Posts
    posts = await db.posts.find({}).to_list(length=5000)
    for i, p in enumerate(posts):
        try:
            if p.get("media_type") == "video":
                data = videos[vi % len(videos)]
                vi += 1
                path = upload(data, "mp4", "video/mp4")
            else:
                path = upload(img_bytes(f"post{i}"), "jpg", "image/jpeg")
            await db.posts.update_one({"_id": p["_id"]}, {"$set": {"media_path": path}})
            print("post", p["_id"][:8], p.get("media_type"), "->", path.split("/")[-1])
        except Exception as e:
            print("post failed", p["_id"][:8], e)

    # Stories
    stories = await db.stories.find({}).to_list(length=5000)
    for i, s in enumerate(stories):
        try:
            if s.get("media_type") == "video":
                path = upload(videos[vi % len(videos)], "mp4", "video/mp4")
                vi += 1
            else:
                path = upload(img_bytes(f"story{i}", 720, 1280), "jpg", "image/jpeg")
            await db.stories.update_one({"_id": s["_id"]}, {"$set": {"media_path": path}})
            print("story", s["_id"][:8], "->", path.split("/")[-1])
        except Exception as e:
            print("story failed", s["_id"][:8], e)

    # Avatars
    users = await db.users.find({"avatar_path": {"$ne": None}}).to_list(length=5000)
    for i, u in enumerate(users):
        try:
            path = upload(img_bytes(f"face{i}-{u.get('username','x')}", 400, 400), "jpg", "image/jpeg")
            await db.users.update_one({"_id": u["_id"]}, {"$set": {"avatar_path": path}})
            print("avatar", u.get("username"), "->", path.split("/")[-1])
        except Exception as e:
            print("avatar failed", u.get("username"), e)

    print("DONE. posts:", len(posts), "stories:", len(stories), "avatars:", len(users))


if __name__ == "__main__":
    asyncio.run(main())
