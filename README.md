# Oaktrack Web

A Vercel-ready Oaktrack website. Visitors can look up a tracked Roblox username to see promotion progress and the points leaderboard. Staff can verify with Roblox to see their own promotion estimate, submit point additions or updates for admin approval, and set their point multiplier. Admins can manage points directly or review requests. The site is also installable as a PWA.

## Features

- Public promotion estimator and points leaderboard.
- PWA install support with an app manifest and offline app shell.
- Roblox OAuth 2.0 sign-in so users can only submit points for their own Roblox account.
- A signed-in user sees their own current promotion estimate without having to search for their username.
- Point multiplier support: 2x Point Saturdays and the permanent 2x Points gamepass, with automatic gamepass detection when the Roblox inventory is public. The two multipliers do not stack.
- Admin access is verified with Roblox, not an admin password. General Managers and above (rank 230+) in [The Oak & Ivy](https://www.roblox.com/groups/392370097) are admins. The Roblox user ID `8786943535` also always has admin access.
- User point requests for setting a total or adding points, with an optional note.
- Admin review queue with individual approve/reject actions and an **Approve all** button.
- Existing direct admin point management remains available.

## Deploy to Vercel

1. Upload this project to a GitHub repository.
2. Import the repository in Vercel.
3. Create an Upstash Redis database and connect its REST credentials to Vercel, or add these environment variables manually:
   - `UPSTASH_REDIS_REST_URL`
   - `UPSTASH_REDIS_REST_TOKEN`
   - `SESSION_SECRET` - a long random secret used to sign user sessions. Required. The old `ADMIN_TOKEN` is no longer used at all. After upgrading from the admin-password version, set a new `SESSION_SECRET` and existing sessions will need to verify with Roblox again.
   - `ROBLOX_CLIENT_ID` - from your Roblox OAuth 2.0 app.
   - `ROBLOX_CLIENT_SECRET` - from your Roblox OAuth 2.0 app.
   - `ROBLOX_REDIRECT_URI` - optional but recommended in production, for example `https://your-domain.com/api/auth/roblox/callback`. It must exactly match a redirect URL registered on the Roblox app.
4. Deploy. No build configuration changes are necessary.

The new features use the existing Upstash Redis database. No migration is required: profiles keep their current format, and `gamepassSince` is an optional new profile field.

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

## Admin access

Admin access is checked live on every admin request using the public Roblox groups API:

- A role of **General Manager** (rank 230) or higher in group `392370097` (The Oak & Ivy) grants access.
- Roblox user ID `8786943535` always grants access.
- There is no admin password or admin token any more. Signing in with an eligible Roblox account is the only way to unlock admin tools.
- Because the role check is live, a demoted admin loses access as soon as their Roblox role changes.
- If Roblox is unavailable, admin actions fail closed and the site asks the user to try again.

The group ID, minimum rank, and always-admin user IDs are in `lib/admin-config.ts`.

## Estimate calculation

The site records a timestamp and points snapshot whenever points are changed by an admin or an approved request. The estimator:

- Uses each recorded point addition, not just the first and last snapshot.
- Prefers point additions from the last 28 days, then falls back to older history if there is not enough recent data.
- Weights recent additions more heavily so the estimate follows a user's current pace.
- Spreads each recorded addition across the interval it covers and applies the time-weighted multiplier for that interval, so weekends and approval batches are handled fairly. It then projects future time using the multiplier calendar.
- Includes 2x points on Saturdays (treated as all-day Saturday in `Europe/London`).
- Includes the permanent 2x Points gamepass, without stacking it on top of Saturday 2x.
- Uses the date the user got the gamepass, so a newly acquired gamepass speeds up future projections without double-counting old points.
- Checks the signed-in user's Roblox inventory for gamepass `1883471213`. A public inventory is verified automatically: the API's empty array means the account does not own it. If the inventory is private, the check returns `unknown` and the user can set the gamepass manually.

Users confirm their gamepass start date in the **Your points** section. Roblox does not expose the purchase date, so the date is still user-provided. The estimate is informational and does not guarantee a promotion. To change the timezone used for Saturday detection, edit `POINTS_TIMEZONE` in `lib/progress.ts`.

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

## Notes

- Usernames are resolved against Roblox's public username lookup API; internal records use Roblox user IDs so renames don't duplicate profiles.
- Public leaderboard and lookup data are read-only. Point changes and request reviews require an eligible Roblox admin session.
- A user can have one pending request at a time; submitting again replaces their pending request instead of creating a duplicate.
- Gamepass ownership is automatically verified when the user's Roblox inventory is public, with a manual fallback for private inventories. It only affects the estimate, not points, ranks, or promotion decisions.
- Persistent data is stored in Upstash Redis. Vercel serverless filesystem storage is not used.
