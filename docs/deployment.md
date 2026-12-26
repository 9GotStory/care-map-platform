# Deployment Guide: Base Template → Connected Project

This repository starts as a **Base Template**: `pnpm verify` and `pnpm dev` run 100% offline with zero Cloudflare credentials. Follow this guide to promote it into a **Connected Project** with separate Staging and Production environments on Cloudflare Workers + D1 (Free Tier).

## 1. Create Remote D1 Databases

Create separate D1 databases for Staging and Production:

```bash
pnpm exec cf auth login
pnpm exec cf d1 create --name my-app-db-staging
pnpm exec cf d1 create --name my-app-db-production
```

Each command prints the new database, including the ID you need in the next step.

> `cf` resource commands act on your **remote** Cloudflare account unless you pass `--local`.

## 2. Update `cloudflare.config.ts`

Keep the local entry pointed at the dummy ID (`00000000-0000-4000-8000-000000000000`) so local builds can never be deployed against a real database.

Update the `staging` and `prod` modes with your real Worker names, D1 database names, and D1 database IDs:

```ts
case 'staging':
  return worker('my-app-staging', 'staging', {
    name: 'my-app-db-staging',
    id: '<your-staging-d1-id>',
  });
case 'prod':
  return worker('my-app-production', 'production', {
    name: 'my-app-db-production',
    id: '<your-production-d1-id>',
  });
```

Verify that both environments build and pass `Deployment Preflight`:

```bash
pnpm preflight:staging
pnpm preflight:production
```

## 3. Configure GitHub Environments & Secrets

1. Create two GitHub Environments in repository settings:
   - `staging`
   - `production` (enable **Required reviewers** for manual approval)
2. In each environment, add:
   - Secret `CLOUDFLARE_API_TOKEN` (least-privilege token for Workers Scripts + D1)
   - Secret `CLOUDFLARE_ACCOUNT_ID`
   - Variable `APP_URL` (e.g., `https://my-app-staging.<subdomain>.workers.dev`) for post-deploy smoke checks, which require `/api/health` to respond and report the matching `environment`
3. Add repository variable `ENABLE_CLOUDFLARE_DEPLOY` = `true` to enable `.github/workflows/deploy-staging.yml` and `.github/workflows/deploy-production.yml`.

## 4. Promotion & Migration Safety

- **Staging**: deploys automatically on push to `main` (runs `pnpm verify` → `preflight:staging`, which builds and checks the output → remote D1 migrations → `cf deploy --prebuilt --mode staging` → `/api/health` smoke check).
- **Production**: deploys only via explicit `workflow_dispatch` or `v*` release tag with GitHub Environment approval. The workflow stops unless the commit is on `main`, then runs the same steps as Staging with `prod`.
- **Verification Gate before deploy**: both deploy workflows start without waiting for CI, so each runs `pnpm verify` itself and stops before touching Cloudflare when it fails.
- **Environment selection**: `--mode` selects the environment when building, and `cf deploy --prebuilt` refuses a build made with another mode. Use `prod` for Production: `production` is Vite's default build mode and selects the local configuration.
- **Migration safety**: follow expand-and-contract SQL migrations. Before running destructive schema changes on Production, record a D1 Time Travel bookmark so you can restore the database (7 days of history on the Free plan):

```bash
pnpm exec cf d1 time-travel get-bookmark <your-production-d1-id>
pnpm exec cf d1 time-travel restore <your-production-d1-id> --bookmark <bookmark>
```
