# Hello App — PRD (now renamed to Olliqgram)

## Rename stage (done this iteration)
- Hello → **Olliqgram** (italic logo, larger red Q in header + loading splash + login). Assistant Hey → **Olliq** (flirty/charming, addresses users by @username). Videos play FULL-FRAME uncropped (FeedVideo contentFit=contain). app.json name=Olliqgram.
- Deferred by user choice (do-not-overuse-credits): Paddle (not viable for India UPI — kept owner-confirm premium), 18+ age-gated unfiltered roast, all-chats-disappear-after-1-min, dynamic-island bottom bar, yearly + NGN pricing, blue-tick monetization, Instagram-style in-app editing, subscription history + admin dashboard.


## Original problem statement
Hello App is a social-media + communication platform (inspired by TextUp + Snapchat) with:
social feed (photos, likes, comments, infinite scroll), private chat, a rewards system (₹/₦),
premium subscription (₹199 / ₦2760/month) with a 10-hour daily activity window, AI Camera Roast,
marketplace/advertising, Find Partner (premium matching), creator monetization at 10k followers,
and a rewards wallet with withdrawals (min ₹100/₦2800, max ₹500,000/₦1,000,000).
Design: modern glassy dark UI, floating tabs, premium feel.

## v1 decisions (defaults, user said "Ok")
- Auth: email + password (JWT, pwdlib/argon2). IDs are uuid hex strings.
- AI Camera Roast: OpenAI GPT-5.4 (vision) via emergentintegrations + EMERGENT_LLM_KEY.
- Currency: auto by country at signup (India→INR ₹, Nigeria→NGN ₦).
- Payments: manual mode — show UPI (9981699202@ptyes) / OPay (7015993544, IDOKO CHINEMEREM KINGSELY),
  user taps "I've Paid" → premium activates 30 days (gateway auto-verify is a production TODO).
- Media: Emergent Managed Object Storage; served via /api/files/{path}?token=.

## Architecture
- Backend: FastAPI (/app/backend/server.py), MongoDB (motor), JWT auth, object storage helpers.
- Frontend: Expo Router, react-query, dark "Glass/Luxe" theme (src/theme.ts), phosphor icons,
  floating glass tab bar, expo-blur/linear-gradient/image, expo-image-picker/camera.
- Tabs: Home (feed), Wallet, Roast, Profile. Modals/screens: create-post, premium, post/[id],
  user/[id], withdraw, search, marketplace, partner, messages, messages/[id].

## Core requirements (static)
- Free limits: 1 post/day, 15 likes/day, 15 comments/day. Premium+active window: 50/500/500.
- Rewards credited on eligible post/like/comment (like & comment only reward on others' posts).
- Premium 10-hour window: once per calendar day, live countdown timer.
- Withdrawals validate min/max + balance; created as "pending".

## Implemented (2026-06)
- [x] Auth: register/login/me/patch (country→currency, avatar upload)
- [x] Feed: infinite scroll, chips, like/comment/share, pull-to-refresh
- [x] Smart feed: MongoDB aggregation boosts followed users + liked-authors (deterministic pagination)
- [x] Video posts: photo OR video (≤60s); feed autoplay; profile play badge; in-app CAMERA capture (photo/video); MUSIC search (iTunes previews) attachable to videos + plays in feed with a music pill
- [x] Video editor: TRIM (cut unwanted start/end via start+end sliders — only the kept section plays everywhere), aspect-ratio CROP frames (4:5 / 1:1 / 9:16 reel / 16:9), filters (tint presets), text overlay — all render in feed via PostCard/FeedVideo
- [x] Profile editing (name/photo/bio/location/website via PATCH /auth/me); Followers/Following page (/connections); Settings page (private account, app language, AI assistant controls)
- [x] Media re-seed after fork: fork rotated object-storage key so all pre-fork media 404'd — fix_media.py re-uploaded every post/story/avatar
- [x] AI voice assistant "Hey": conversational app-aware chat (gpt-5.4) + navigation routing, OpenAI TTS reply (male=onyx/female=nova, toggle on/off), Whisper STT voice input (works on web + device); global FAB + sheet
- [x] Premium is backend-confirmed: /premium/subscribe creates a PENDING request; owner/admin confirms via /admin (Settings → Premium Requests) or verified Razorpay. Admin account admin@hello.app.
- [x] Permanent likes: unliking disabled to stop reward farming; like rewards once only
- [x] Voice input enabled on web too (removed Expo-Go-only block) for both AI assistant and chat voice notes; video upload verified (mp4 round-trip)
- [x] Story Highlights (24h): stories bar on feed + full-screen auto-advancing viewer + add-story
- [x] Post detail + comments (keyboard-aware)
- [x] Comment rewards gated: 7+ words AND AI sense-check (GPT-5.4), fail-closed on AI error
- [x] Profiles, follow/unfollow, posts grid, monetization progress to 10k
- [x] Wallet: balance, transactions, withdraw (min/max)
- [x] Premium: paywall (UPI/OPay) + 10-hour window + live countdown; Razorpay button when keys present
- [x] AI Camera Roast (GPT-5.4 vision)
- [x] Search + history
- [x] Rich chat: text, photo/video, voice notes, emoji reactions, PRESENCE (online/last-seen) + TYPING, tap-to-TRANSLATE (GPT-5.4)
- [x] Find Partner (premium-gated matching)
- [x] Marketplace/Ads — now REQUIRE active premium to post
- [x] Working share button (native share + web clipboard fallback)
- [x] Payments: Razorpay backend-verified endpoints (/payments/order|verify|webhook) — premium activates ONLY on backend verification (keys pending)
- [x] Calls: Agora RTC token endpoint (/calls/token) — voice/video wiring (keys + native build pending)
- [x] Branded bubbly-H red icon + splash + animated Hello boot screen
- [x] Backend tested 49/49 pytest; frontend E2E verified

## Pending user input / native build
- Razorpay keys: RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET (test mode from Razorpay Dashboard) → enables real backend-verified premium/ads. NGN needs international payments enabled on the account.
- Agora keys: AGORA_APP_ID, AGORA_APP_CERTIFICATE (Agora Console) → enables 1-to-1 voice/video calls. Calls + voice notes + camera only run on a real device build, not Expo Go/web.
- E2E encryption (full, device-managed keys) — DEFERRED to a dedicated iteration (tweetnacl keypairs per device; note it conflicts with server-side translate, so translate would move client-side).

## Backlog / next (P1/P2)
- P1: Wire Razorpay frontend once keys added; Agora CallScreen (native) + ringing via push/websocket
- P1: Full E2E message encryption
- P2: Ad packages (duration/placement/reach), analytics; creator payout after 10k
- P2: Push notifications (deploy + native build + google-services.json)
- Cleanup: split server.py (1200+ LOC) into routers; RN-web deprecation warnings

## Test credentials
demo@hello.app / secret123 (India). aisha@/chidi@/maya@hello.app / secret123 (premium creators).
