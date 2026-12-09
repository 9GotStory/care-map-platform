# Deployment Guide: Base Template → Connected Project

This repository starts as a **Base Template**: `pnpm verify` and `pnpm dev` run 100% offline with zero Cloudflare credentials. Follow this guide to promote it into a **Connected Project** with separate Staging and Production environments on Cloudflare Workers + D1 (Free Tier).

## 1. Create Remote D1 Databases

Create separate D1 databases for Staging and Production:

```bash
pnpm exec wrangler d1 create my-app-db-staging
pnpm exec wrangler d1 create my-app-db-production
```

## 2. Update `wrangler.jsonc`

Keep the top-level `d1_databases` entry pointed at the local dummy ID (`00000000-0000-0000-0000-000000000000`) so local commands can never accidentally hit remote environments.

Update `env.staging` and `env.production` with your real Worker names, D1 database names, and D1 database IDs:

```jsonc
"env": {
  "staging": {
    "name": "my-app-staging",
    "vars": { "APP_ENV": "staging" },
    "d1_databases": [
      {
        "binding": "DB",
        "database_name": "my-app-db-staging",
        "database_id": "<your-staging-d1-id>",
        "migrations_dir": "migrations"
      }
    ]
  },
  "production": {
    "name": "my-app-production",
    "vars": { "APP_ENV": "production" },
    "d1_databases": [
      {
        "binding": "DB",
        "database_name": "my-app-db-production",
        "database_id": "<your-production-d1-id>",
        "migrations_dir": "migrations"
      }
    ]
  }
}
```

Verify both environments pass `Deployment Preflight`:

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
   - Variable `APP_URL` (e.g., `https://my-app-staging.<subdomain>.workers.dev`) for post-deploy `/api/health` smoke checks
3. Add repository variable `ENABLE_CLOUDFLARE_DEPLOY` = `true` to enable `.github/workflows/deploy-staging.yml` and `.github/workflows/deploy-production.yml`.

## 4. Promotion & Migration Safety

- **Staging**: deploys automatically on push to `main` (runs `preflight:staging` → remote D1 migrations → `wrangler deploy --env staging` → `/api/health` smoke check).
- **Production**: deploys only via explicit `workflow_dispatch` or `v*` release tag with GitHub Environment approval.
- **Migration safety**: follow expand-and-contract SQL migrations. Before running destructive schema changes on Production, export a backup:

```bash
pnpm exec wrangler d1 export DB --remote --env production --output=backup.sql
```
