# Docker API on Vercel

This repository selects the Vercel Container runtime in `vercel.json` and builds the root `Dockerfile`. The final image runs the existing Next.js standalone API as the non-root `node` user.

Production project: `ray-atelier-backend`. Configure `PORT=4000`, `APP_URL=https://ray-atelier-lake.vercel.app` and retain the existing secret `DATABASE_URL`. Do not pass database credentials as Docker build arguments. The frontend uses the API's existing HTTPS domain `https://ray-atelier-backend.vercel.app`.

Deploy production with `--skip-domain`, check `/api/health`, then promote. Data, sessions and uploaded images remain in the existing Neon database. Do not run the local demo initializer, migrations or seed against that existing database during a hosting switch.

The Container runtime follows Vercel Functions limits and scales down while idle. Its availability is Beta on all Vercel plans; this configuration does not purchase a plan or add-on.

References:
- https://vercel.com/docs/functions/runtimes/container
- https://vercel.com/kb/guide/migrate-render-to-vercel
