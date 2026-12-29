# PetRescue Kerala

An AI-assisted animal rescue and welfare management platform for Kerala.

Built for St. Berchmans College (Autonomous), Department of Computer Science — SBU24CS6DSC300 Software Development Lab, 2026–2027.
Student: Jovino Jose (Reg. 12412750, BCA-A). Guide: Snehamol Selvaraj.

## Features

- **Rescue reporting** — report a stray or injured animal with photo, description and location on a map.
- **Volunteer coordination** — volunteers accept pending reports, post updates, and close cases.
- **Adoption management** — browse pets, publish adoption listings, apply for a pet, approve or reject applications.
- **Lost & found** — report lost or found pets, and mark them resolved.
- **Vet services and medical records** — view veterinary clinics and keep animal medical records.
- **AI helpers** — report photo analysis and categorisation, duplicate report detection, and location-based volunteer recommendations. These use simple rules (keyword scoring and distance), not a trained model.
- **Admin dashboard** — stats, all rescue reports, adoptions, applications and lost & found posts.
- **Location maps** — Leaflet.js with OpenStreetMap tiles.

The platform gives rescue and welfare information only. It does not replace professional veterinary advice.

## Live site

https://petrescue-kerala-nhvkpb.freebuff.site

## Tech stack

- Local build: Bun with `bun:sqlite` (SQLite database), one process, photos saved in `uploads/`
- Hosted copy: Cloudflare Workers with D1 (SQL database) and R2 (photo storage), in `worker/`
- Frontend: server-rendered HTML, Bootstrap 5.3.3, Leaflet 1.9.4 (loaded from CDN)
- AI: rule-based helpers in `src/ai.js` (hosted copy: `worker/ai.js`)

The original synopsis proposed Django. This build uses Bun instead because Python is not installed on the build machine. The data model and routes match the synopsis.

## Run locally

1. Install Bun: https://bun.sh
2. In the project folder, run:

   ```
   bun run src/server.js
   ```

3. Open http://127.0.0.1:3000

The database is created and filled with demo data on first start. To reset the demo data, delete `petrescue.sqlite*` and the files in `uploads/`, then start again. Uploaded photos are stored in `uploads/` and are not committed.

## Demo logins

| Role | Email | Password |
| --- | --- | --- |
| Admin | admin@petrescue.in | admin123 |
| Volunteer | anu@petrescue.in | vol123 |
| Vet | meera@petrescue.in | vet123 |
| User | jovino@petrescue.in | user123 |

## Project layout

- `src/server.js` — HTTP server and all routes
- `src/db.js` — database schema and helpers
- `src/ai.js` — rule-based AI helpers
- `src/seed.js` — demo data
- `src/ui.js` — shared HTML layout and helpers
- `public/style.css` — theme styles
- `worker/` — same app for Cloudflare Workers (D1 + R2), used by the live site
- `freebuff-site.json` — deploy manifest for the hosted copy

To rebuild the hosted copy: `bun run build:worker` (output goes to `dist/worker.js`).
