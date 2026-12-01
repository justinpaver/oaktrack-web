# Oaktrack Web
A simple Vercel-ready Oaktrack website. Public visitors can look up a tracked Roblox username to view promotion progress and see the points leaderboard. Admins can set or add points.

## Deploy to Vercel
1. Upload this project to a GitHub repository.
2. Import the repository in Vercel.
3. Create an Upstash Redis database and connect its REST credentials to Vercel, or add these environment variables manually:
   - `UPSTASH_REDIS_REST_URL`
   - `UPSTASH_REDIS_REST_TOKEN`
   - `ADMIN_TOKEN` (a long secret token used to unlock point management)
4. Deploy. No build configuration changes should be necessary.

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
The site records a timestamp and points snapshot whenever an admin sets or adds points. Once two snapshots span at least 30 minutes and show a positive increase, the estimate uses the observed average points/hour to calculate remaining time. This is an estimate based on snapshots, not Roblox playtime.

## Notes
- Usernames are resolved against Roblox's public username lookup API; internal records use Roblox user IDs so renames don't duplicate profiles.
- Public leaderboard and lookup data are read-only. Point changes require the admin token.
- Persistent data is stored in Upstash Redis. Vercel serverless filesystem storage is not used.
