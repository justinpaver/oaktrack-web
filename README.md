# Oaktrack Web

A Vercel-ready Oaktrack website. Visitors can look up a tracked Roblox username to see promotion progress and the points leaderboard. Staff can verify with Roblox and submit point additions or updates for admin approval, and admins can manage points directly or review requests. The site is also installable as a PWA.

## Features

- Public promotion estimator and points leaderboard.
- PWA install support with an app manifest and offline app shell.
- Roblox OAuth 2.0 sign-in so users can only submit points for their own Roblox account.
- User point requests for setting a total or adding points, with an optional note.
- Admin review queue with individual approve/reject actions and an **Approve all** button.
- Existing direct admin point management remains available.

## Deploy to Vercel

1. Upload this project to a GitHub repository.
2. Import the repository in Vercel.
3. Create an Upstash Redis database and connect its REST credentials to Vercel, or add these environment variables manually:
   - `UPSTASH_REDIS_REST_URL`
   - `UPSTASH_REDIS_REST_TOKEN`
   - `ADMIN_TOKEN` - a long secret token used to unlock point management and review requests.
   - `ROBLOX_CLIENT_ID` - from your Roblox OAuth 2.0 app.
   - `ROBLOX_CLIENT_SECRET` - from your Roblox OAuth 2.0 app.
   - `ROBLOX_REDIRECT_URI` - optional but recommended in production, for example `https://your-domain.com/api/auth/roblox/callback`. It must exactly match a redirect URL registered on the Roblox app.
   - `SESSION_SECRET` - optional long random secret used to sign user sessions. If unset, `ADMIN_TOKEN` is used.
4. Deploy. No build configuration changes are necessary.

The new features use the existing Upstash Redis database. No migration is required: profiles keep their current format, and pending requests are stored under a new `oaktrack:requests` key.

## Roblox OAuth setup

1. Open the [Roblox Creator Dashboard OAuth 2.0 Apps page](https://create.roblox.com/dashboard/credentials?activeTab=OAuthTab) and create an app.
2. Copy the **Client ID** and **Secret** into `ROBLOX_CLIENT_ID` and `ROBLOX_CLIENT_SECRET`.
3. Add the identity scopes `openid` and `profile`. The profile scope requires `openid`.
4. Add redirect URLs:
   - Local development: `http://localhost:3000/api/auth/roblox/callback`
   - Production: `https://your-domain.com/api/auth/roblox/callback`
5. If you set `ROBLOX_REDIRECT_URI`, use the same callback URL as the active deployment.

New Roblox OAuth apps start in **private mode**, which is limited to 10 unique users until the app is submitted for review and approved by Roblox. That is fine for a small staff team. To allow a larger user base, complete the Roblox app review process, including the required demo video and privacy/terms URLs.

Users are only signed in to Oaktrack after Roblox confirms their identity. Oaktrack stores the Roblox user ID, username, display name, and avatar URL in a signed HTTP-only session cookie; Roblox access and refresh tokens are not stored.

## PWA

- The manifest is served at `/manifest.webmanifest` and includes 192px, 512px, and maskable icons.
- The service worker is served from `/sw.js`, caches the app shell for offline use, and always lets API calls go to the network.
- The service worker only registers in production builds. Use `npm run build` and `npm start` to test installability locally; Vercel serves the app over HTTPS automatically.
- Browsers show an **Install app** button in the header when installation is available. On iOS, use Safari's Share menu and choose **Add to Home Screen**.

## Local run

- Install Node.js 20+
- `npm install`
- Copy `.env.example` to `.env.local` and fill in the values
- `npm run dev`

## Ranks

- Crew Member: 100
- Senior Crew Member: 500
- Team Leader: 1,000
- Assistant Manager: 2,000

## Estimate calculation

The site records a timestamp and points snapshot whenever points are changed by an admin or an approved request. Once two snapshots span at least 30 minutes and show a positive increase, the estimate uses the observed average points/hour to calculate remaining time. This is an estimate based on snapshots, not Roblox playtime.

## Notes

- Usernames are resolved against Roblox's public username lookup API; internal records use Roblox user IDs so renames don't duplicate profiles.
- Public leaderboard and lookup data are read-only. Point changes and request reviews require the admin token.
- A user can have one pending request at a time; submitting again replaces their pending request instead of creating a duplicate.
- Persistent data is stored in Upstash Redis. Vercel serverless filesystem storage is not used.
