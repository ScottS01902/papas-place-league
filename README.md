# Papa's Place est. 2004 — Pool & Poker League Website

A full-stack sports-themed website for your Pool & Poker leagues with direct import support for **The Tournament Director** (HTML, CSV, TSV, XML, and JSON exports).

## What's Included
- `public/index.html` — Complete responsive frontend (Overview, Pool League, Poker League, Schedule & Rules, TD Stats Upload)
- `server.js` — Lightweight Node.js / Express backend that saves uploaded stats to `data/league.json` so all players see live updates
- `package.json` — Dependencies (`express`)

## Quick Deploy Online (Render.com Example)
1. Upload this folder to a GitHub repository.
2. Create a new **Web Service** on [Render](https://render.com) connected to your repo.
3. Set:
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Environment Variable:** `ADMIN_PIN` = your chosen secret PIN (defaults to `2004` if unset).
4. Open your live Render URL! Players can view standings anytime; when you upload stats from **The Tournament Director**, enter your Admin PIN to publish them live for everyone.

## Run Locally on Your Laptop
```bash
npm install
npm start
```
Then open `http://localhost:3000` in your browser.
