import type { Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { findSubdistrictsOutside } from './repositories/thaiphc-copy-repository';
import type { AppEnv } from './sign-in';

export function databaseUnavailable(c: Context<AppEnv>) {
  return c.json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'ติดต่อฐานข้อมูลไม่ได้' } }, 503);
}

/**
 * Refuses every request while Care Map holds a subdistrict of another district: the Deployment is
 * then misconfigured (ADR-0043). A scope that fits is remembered for the life of the isolate; one
 * that does not is looked at again on every request.
 */
export function requireGeographicScope() {
  let fits = false;

  return createMiddleware<AppEnv>(async (c, next) => {
    if (!fits) {
      const district = c.env.DISTRICT_CODE;
      let outside: string[];
      try {
        outside = await findSubdistrictsOutside(c.env.DB, district);
      } catch (error) {
        console.error('Geographic Scope check failed', error);
        return databaseUnavailable(c);
      }
      if (outside.length > 0) {
        const reference = crypto.randomUUID();
        console.error(
          `[${reference}] DISTRICT_CODE is ${district}, but subdistricts of another district are held: ${outside.join(', ')}`,
        );
        return c.json(
          {
            error: {
              code: 'INTERNAL_SERVER_ERROR',
              message: `ระบบใช้งานไม่ได้ในขณะนี้ กรุณาแจ้งผู้ปฏิบัติการ รหัสอ้างอิง ${reference}`,
            },
          },
          500,
        );
      }
      fits = true;
    }
    return next();
  });
}
