# Deploying ORBIT to Render

ORBIT runs as a **single Node.js web service**: Express serves both the built React/Vite frontend (`dist/`) and the backend API (`/api/*`) on the same origin, with **zero Google AI Studio proxy, auth bridge, or security-cookie requirements**.

## 1. Build & Start Configuration

- **Runtime:** Node (`>=22.18.0`, set in `package.json` `engines.node` and `render.yaml`)
- **Build Command:** `npm install --include=dev && npm run build`
  - `--include=dev` is required because `NODE_ENV=production` skips Vite/TypeScript dev dependencies during `npm install`.
  - Uses `npm install` (not `npm ci`) because this repository does not contain a `package-lock.json`.
- **Start Command:** `npm start` (runs `node server.ts`, binding to `0.0.0.0` and `process.env.PORT`)
- **Health Check Path:** `/api/health`

A ready-to-use `render.yaml` Blueprint is included at the repository root.

## 2. Environment Variables

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | Yes (for live Gemini responses) | — | Server-side API key used by `/api/ai/chat`, `/api/ai/research`, and `/api/ai/focus-plan`. Without it, ORBIT runs in Demo Mode fallback. |
| `NODE_ENV` | Yes | `development` | Must be `production` so Express serves the built `dist/` bundle instead of Vite dev middleware. |
| `NODE_VERSION` | Recommended | `22.18.0` | Ensures Node 22+ native TypeScript execution for `node server.ts`. |
| `PORT` | Automatic on Render | `3000` | Injected automatically by Render; Express binds to `0.0.0.0:${PORT}`. |
| `GEMINI_MODEL` | Optional | `gemini-helium` | Override the primary Gemini model ID if your standalone API key uses a different model alias (for example `gemini-3.5-flash-lite` or `gemini-2.5-flash`). |
| `GEMINI_FALLBACK_MODEL` | Optional | `gemini-3.5-flash-lite` | Override the fallback Gemini model ID. |

Never expose `GEMINI_API_KEY` in client code or commit `.env` files to Git.

## 3. Manual Deployment Steps on Render

1. Push your repository to GitHub/GitLab (excluding `.env*`, `node_modules/`, and `dist/` — already covered by `.gitignore`).
2. In the [Render Dashboard](https://dashboard.render.com/), select **New → Blueprint** (reads `render.yaml` automatically) or **New → Web Service**.
3. If creating manually, enter the Build Command, Start Command, and Health Check Path from Section 1.
4. Add `GEMINI_API_KEY` (and optionally `GEMINI_MODEL` / `GEMINI_FALLBACK_MODEL`) in Render’s **Environment** panel.
5. Deploy and open the generated `https://<your-service>.onrender.com` URL directly on iPhone Safari or Chrome.

## 4. Render Free Tier Limitations

Check Render’s current pricing page before relying on the free tier for production traffic:
- **RAM / CPU:** 512 MB RAM and shared (<1) vCPU.
- **Spin-down:** Free web services sleep after **15 minutes of inactivity**; the next request triggers a cold start (~50–60 seconds).
- **Instance hours:** 750 free instance hours per month.
- **Bandwidth:** 5 GB/month outbound bandwidth included on the Hobby ($0/mo) workspace plan (inbound is unmetered). Exceeding limits pauses services or incurs overages if a card is attached.
- **Filesystem:** Ephemeral (wiped on restart/sleep). This does not affect ORBIT because user data is stored client-side in each visitor's browser, not on server disk.

## 5. Existing Owner Data & Visitor Isolation

- ORBIT stores workspace data (chats, uploaded files, notes, tasks, research briefs) in each browser's `localStorage` and `IndexedDB`, scoped by origin.
- Your existing Development and Shared Preview data is **not deleted or modified**.
- Because the new Render URL is a separate browser origin, every visitor opening it automatically starts with a clean, isolated **Fresh User Session** (empty chats, files, notes, tasks, and briefs).
- To keep a copy of your existing workspace data before moving, click **Export Backup** inside ORBIT’s **Workspace** view on your current URL.
