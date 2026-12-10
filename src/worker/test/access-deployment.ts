/** A synthetic staging deployment behind Cloudflare Access, for API tests. */
export const TEAM_DOMAIN = 'caremap-test.cloudflareaccess.com';
export const AUDIENCE = 'synthetic-audience-0001';

export const accessDeployment = {
  APP_ENV: 'staging',
  AUTH_MODE: 'access',
  ACCESS_TEAM_DOMAIN: TEAM_DOMAIN,
  ACCESS_AUD: AUDIENCE,
};
