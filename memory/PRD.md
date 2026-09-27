# Hello App — PRD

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
- [x] Feed: infinite scroll, chips (For You/Trending/Fresh), like/comment/share, pull-to-refresh
- [x] Create post (image upload) with daily-limit + reward
- [x] Post detail + comments (keyboard-aware)
- [x] Profiles (self + others), follow/unfollow, posts grid, monetization progress to 10k
- [x] Wallet: balance hero, transactions, withdraw flow (min/max)
- [x] Premium: paywall with UPI/OPay details, subscribe, 10-hour window + live countdown
- [x] AI Camera Roast (GPT-5.4 vision, selfie → playful roast, share)
- [x] Search (users + posts) + search history
- [x] Private messaging (conversations + 1-on-1 chat, polling)
- [x] Find Partner (premium-gated swipe interested/skip, mutual match)
- [x] Marketplace/Ads (list + post ad)
- [x] Seeded demo content (3 premium creators + demo user)
- [x] Backend tested 25/25 pytest; frontend flows verified

## Backlog / next (P1/P2)
- P1: Video posts + autoplay in feed (expo-video); voice/photo/video/reactions in chat
- P1: Real payment gateway (Razorpay/Stripe) to auto-verify premium & ad payments
- P1: Recommendation/learning for feed & partner suggestions
- P2: Advertising packages (duration/placement/reach/impressions); ad analytics
- P2: Creator monetization payout flow after 10k followers
- P2: Push notifications (requires deploy + native build + google-services.json)
- Cleanup: RN-web deprecation warnings (props.pointerEvents, shadow* props)

## Test credentials
demo@hello.app / secret123 (India). aisha@/chidi@/maya@hello.app / secret123 (premium creators).
