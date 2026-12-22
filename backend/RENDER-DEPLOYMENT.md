# ESNX $0 test deployment: Render + Neon

This configuration avoids Render's temporary Free Postgres database by using Neon's Free PostgreSQL plan. It is still a limited prototype setup, not a production guarantee.

## Services
- Render Free Docker web service: `esnx-api`.
- Neon Free PostgreSQL: create a project in the Frankfurt region if available.
- Render generates `JWT_SECRET` privately.
- `SUPER_ADMIN_EMAIL=haqaf24@gmail.com`.
- Website origin allowed by CORS: `https://wabi5656.github.io`.

## Deploy the database first
1. A responsible adult/project owner creates a Neon account and a Free PostgreSQL project.
2. Choose a Frankfurt/Europe region close to the Render service, if offered.
3. Copy the PostgreSQL connection string from Neon's dashboard. Keep it private; do not paste it into chat or commit it to GitHub.
4. In Neon's SQL Editor, apply `backend/db/schema.sql`, then apply numbered migration files in order if the project requires them. Review each migration before applying it. Do not apply the same migration twice unless it is explicitly safe to rerun.

## Deploy the API
1. Sign in to Render with the project owner or a parent/guardian supervising the account.
2. Create a new Blueprint and connect `wabi5656/ETHIOPIA-SMART-NATIONS-X`.
3. Select the repository root `render.yaml` and apply the Blueprint.
4. Render asks for the unsynced `DATABASE_URL` value. Paste the Neon connection string directly into Render's private environment-variable field only.
5. Wait for the Docker build and service deployment to finish. Review Events and Logs for errors.
6. Check `https://YOUR-SERVICE.onrender.com/api/health`. A healthy response must report `ok: true` and `database: connected`.

## Verify the admin account
The configured email gets the effective admin role only after an account with that exact email has registered and can sign in. This setting does not create an account or set a password. Keep the password private.

## Free-tier limits and important warnings
- Render Free web services sleep after 15 minutes without inbound traffic and can take about a minute to wake. Free service hours and bandwidth are limited.
- Neon Free currently includes 1 GB storage per project and 100 compute-hours per project per month; quotas and terms can change. Compute suspends after inactivity.
- If quotas are exceeded, the API/database may become unavailable until allowances reset or the plan changes.
- GitHub Pages is a static hosting service and GitHub says it is not intended for commercial transactions or hosting commercial SaaS. Use it only as a project/demo front end where permitted; it is not a substitute for a compliant production host.
- Do not store real student, health, identity, financial, or other sensitive records in this free prototype. Free tiers do not provide production-grade uptime, backups, or durable service guarantees.
- Local files on Render Free are ephemeral. Do not store permanent user uploads there.

No hosting account has been created and no deployment has been performed by this repository change. The owner must complete provider sign-up and secret entry in the provider dashboards.
