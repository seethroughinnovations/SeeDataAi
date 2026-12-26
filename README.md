# See Through

See Through is a single Vinext application with a React dashboard, public questionnaires, integrated API routes, SQLite persistence, and server-side Gemini generation.

## Local development

Install Node.js 24 and npm, then run

```sh
npm ci
cp .env.example .env
npm run dev
```

Set a strong `ADMIN_PASSWORD` in `.env` before signing in. Open the address printed by Vinext. Development seeds the prototype surveys, forms, and responses once per database. Set `GEMINI_API_KEY` to enable AI form generation, synthetic responses, and reports. The model can be changed with `GEMINI_MODEL`. Manual form editing and exports work without a Gemini key.

## Cloudflare Workers

The Cloudflare deployment uses the Worker `formsight-ai` and the D1 database `formsight-ai`, bound as `DB`. The schema is in `migrations/0001_initial.sql`.

```sh
npm run dev:vinext
npm run db:migrate
npm run deploy:vinext
```

`npm run deploy:vinext` applies pending D1 migrations and deploys the Worker. `ADMIN_PASSWORD` and `GEMINI_API_KEY` are Worker secrets. Cloudflare Workers Builds can run `npm run deploy:vinext` on each push to `main` after the GitHub repository `seethroughinnovations/SeeDataAi` is connected to the Worker. Leave the Workers Builds build command empty, because the deploy command builds the application.

The Node.js server below continues to use the local SQLite file at `DATABASE_PATH`.

## Production

Use a persistent, writable directory for `DATABASE_PATH`. Keep `.env` private and configure `ADMIN_PASSWORD` and `GEMINI_API_KEY` through the deployment environment. Set `COOKIE_SECURE=true` when serving over HTTPS.

```sh
npm ci
npm run typecheck
npm run build
npm run start -- --port 3000
```

Run one Node process with a persistent SQLite volume. Place an HTTPS reverse proxy in front of it. The dashboard uses an HTTP-only, same-site session cookie. Published forms are accessible without signing in. The health endpoint is `/api/health`. Production starts with an empty database on first use.

## Application structure

- `app/` contains the dashboard, public form route, split stylesheets, and a thin `/api/[...path]` dispatcher.
- `components/` is grouped by domain: `ui`, `auth`, `workspace`, `forms`, `import`, `analytics`, `reports`, `documents`, and `charts`.
- `server/` contains authentication, validation, SQLite access, HTTP helpers, per-resource API handlers, repositories, Gemini integration, and analytics.
- `lib/` contains shared types, the browser API client, routing, form flow, CSV parse/samples, report helpers, inferential briefs, and export utilities.

Form edits use version checks to prevent overwriting concurrent changes. Responses retain the question definitions used at submission. Survey and form deletion removes related records. CSV exports stream in pages. Reports use the latest 500 rows across the selection. CSV uploads may bring each form or data source to at most 500 rows. Review generated reports before sharing them.

## Backup and restore

Use SQLite's online backup command to capture the database consistently while the app is running. Replace the example paths with your configured database and backup locations.

```sh
sqlite3 ./data/formsight.sqlite ".backup './formsight-backup.sqlite'"
```

To restore, stop the app, move the current database and its WAL and SHM files aside together, copy the backup to the configured database path, and restart. Restrict access to database files and backups because responses can contain personal information.
