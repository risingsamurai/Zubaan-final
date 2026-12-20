# Deploying Zubaan (Render, free plan)

The Dockerfile builds one service: the web app, the API, customer links and live updates, all on one address.

## First time
1. dashboard.render.com → New → Web Service → pick this GitHub repo, branch `main`.
2. Runtime: Docker. Dockerfile path: `./Dockerfile`. Plan: Free. Health check path: `/api/config`.
3. Environment variables (or an Environment Group linked to the service):
   - `GEMINI_API_KEY`: your key (set it in Render only, never in the repo)
   - `PUBLIC_BASE_URL`: the service's own https address, so WhatsApp and design links point there
   - `TZ`: `Asia/Kolkata`
   - `NODE_ENV`: `production`
4. Create. Render builds the image and starts `node server/dist/index.js` on its own port.

An Environment Group does nothing until it is linked: open the group → Linked Services → link the Zubaan service, then redeploy.

## After that
- Every push to `main` redeploys by itself.
- Startup log line `Gemini warm-up: HTTP 200` means the key works.

## Free plan limits
- Sleeps after 15 minutes idle; the first visit after that takes about 50 seconds. Open it a minute before a demo.
- No permanent disk: saved orders reset on each restart or redeploy, and the starter data comes back.
