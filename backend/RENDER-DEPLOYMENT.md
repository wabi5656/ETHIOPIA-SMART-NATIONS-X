# ESNX on Render Free (test deployment)

## What the Blueprint creates
- A Docker web service named `esnx-api` on the Free plan.
- A Render Postgres database named `esnx-db` on the Free plan.
- A generated `JWT_SECRET`; it is not stored in this repository.
- `SUPER_ADMIN_EMAIL=haqaf24@gmail.com`.
- CORS access for the existing GitHub Pages origin.

## Deploy
1. Sign in to Render with the project owner or a parent/guardian supervising the account.
2. Create a new Blueprint and connect `wabi5656/ETHIOPIA-SMART-NATIONS-X`.
3. Select the repository's root `render.yaml` and apply the Blueprint.
4. Wait for the database and web service to finish provisioning.
5. Open the web service's Events/Logs and confirm the image builds and the service starts.
6. Check `https://YOUR-SERVICE.onrender.com/api/health`. A healthy response must report `ok: true` and `database: connected`.

## Database schema is a separate required step
The Blueprint provisions an empty database; it does not apply `db/schema.sql` or the numbered migrations automatically. Apply the repository's database schema/migrations through a trusted database client using the database's private connection details from Render. Never paste the connection string, password, or other secrets into chat or commit them to GitHub. Do not create real student or sensitive records until the schema, access controls, privacy, and backup plan have been reviewed.

## Free-tier limitations
- Render Free web services sleep after 15 minutes without traffic and can take about a minute to wake.
- Free services share 750 instance-hours per workspace per month.
- Render Free Postgres is limited to 1 GB and expires after 30 days; after its grace period, Render deletes the database and its data. This setup is for a temporary demo/test only, not durable production data.
- Local files on the web service are ephemeral. Do not use local disk for permanent uploads.

## Admin account
The configured email receives the effective admin role only after that account has registered and can sign in. Keep its password private. Do not share passwords, database URLs, JWT secrets, or signing keys in chat.
