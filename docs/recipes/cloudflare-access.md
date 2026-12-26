# Sign-in with Cloudflare Access

Restrict a deployed app to named people without building a login system. [Cloudflare Access](https://developers.cloudflare.com/workers/configuration/cloudflare-access/) handles sign-in in front of the Worker, and the Worker verifies the token that Access attaches to every request.

## 1. Turn on Access for each deployed Worker

In the Cloudflare dashboard, open **Workers & Pages** > your Worker > **Access** > **Protect this Worker behind Access**. Choose **All traffic**, choose who can sign in, and select **Apply Access**. Do this for both the Staging and the Production Worker.

Access then covers every address of that Worker: its `workers.dev` hostname, custom domains, and previews.

## 2. Collect two values

- **Team domain**: `https://<your-team-name>.cloudflareaccess.com`.
- **AUD tag** of each Worker's Access application: **Zero Trust** > **Access controls** > **Applications** > **Edit** > **Additional settings** > **Application Audience (AUD) Tag**. Staging and Production have different tags.

## 3. Add them to `cloudflare.config.ts`

```ts
function worker(
  name: string,
  appEnv: string,
  database: { name: string; id: string },
  accessAud = '',
) {
  return {
    worker: {
      // ...existing settings
      env: {
        APP_ENV: bindings.text(appEnv),
        DB: bindings.d1(database),
        ACCESS_TEAM_DOMAIN: bindings.text('https://<your-team-name>.cloudflareaccess.com'),
        ACCESS_AUD: bindings.text(accessAud),
      },
    },
  };
}
```

Pass each environment's AUD tag as the fourth argument in the `staging` and `prod` cases. The local case needs none.

## 4. Verify the token in the Worker

Workers that serve static assets, as this template does, do not receive `ctx.access`. Verify the `Cf-Access-Jwt-Assertion` header instead ([Validate JWTs](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/)).

```bash
pnpm add jose
```

Create `src/worker/middleware/require-access.ts`:

```ts
import { createMiddleware } from 'hono/factory';
import { createRemoteJWKSet, jwtVerify } from 'jose';

interface AccessEnv {
  Bindings: Cloudflare.Env;
  Variables: { userEmail: string };
}

let keys: ReturnType<typeof createRemoteJWKSet> | undefined;

export const requireAccess = createMiddleware<AccessEnv>(async (c, next) => {
  // Access does not run in local development, so use a fixed identity there.
  if (c.env.APP_ENV === 'local') {
    c.set('userEmail', 'dev@example.com');
    return next();
  }

  const unauthenticated = () =>
    c.json({ error: { code: 'UNAUTHENTICATED', message: 'Sign-in required' } }, 401);

  const token = c.req.header('Cf-Access-Jwt-Assertion');
  if (!token) {
    return unauthenticated();
  }

  try {
    keys ??= createRemoteJWKSet(new URL(`${c.env.ACCESS_TEAM_DOMAIN}/cdn-cgi/access/certs`));
    const { payload } = await jwtVerify(token, keys, {
      issuer: c.env.ACCESS_TEAM_DOMAIN,
      audience: c.env.ACCESS_AUD,
    });
    c.set('userEmail', typeof payload.email === 'string' ? payload.email : '');
  } catch (error) {
    console.error('Access token rejected', error);
    return unauthenticated();
  }

  return next();
});
```

Apply it in `src/worker/app.ts`, and add `Variables` to both `Hono` type parameters so routes can read the signed-in user with `c.get('userEmail')`:

```ts
import { except } from 'hono/combine';
import { requireAccess } from './middleware/require-access';

type WorkerVariables = { userEmail: string };

const baseApp = new Hono<{ Bindings: WorkerBindings; Variables: WorkerVariables }>();

baseApp.use('/api/*', secureHeaders());
baseApp.use('/api/*', except('/api/health', requireAccess));
```

## Things to know

- **Local development and tests** use the local configuration, so they need no token and the existing Worker tests keep passing. `Deployment Preflight` refuses to deploy the local configuration.
- **The deploy smoke check** calls `/api/health` without signing in, so Access blocks it once it covers the Worker. Either give the workflow an Access service token and send its `CF-Access-Client-Id` and `CF-Access-Client-Secret` headers from the smoke check step, or remove the `APP_URL` variable to skip the check.
- **Who may sign in** is an [Access policy](https://developers.cloudflare.com/cloudflare-one/access-controls/policies/), managed in the dashboard. This code only proves that a request passed that policy.
