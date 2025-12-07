
# Ahmed Samir — Portfolio + IP Tracker (EN Final)

Ready-to-run English portfolio with backend tracking and contact form that emails details via Gmail SMTP.

## Quick start (Windows)
1. Open terminal in this folder.
2. (Already included) .env is pre-filled for local run. **Do NOT commit .env to GitHub.**
3. Install deps: `npm install`
4. Run: `npm start` → open `http://localhost:3000`

If Gmail auth fails, try removing spaces in EMAIL_APP_PASSWORD.

## Endpoints
- `POST /track` → sends visit email
- `POST /contact` → sends contact email
- `GET /health` → `{ ok: true }`
