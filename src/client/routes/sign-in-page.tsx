import { lazy, Suspense } from 'react';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

// False in every build, which then leaves the page out (ADR-0050, scripts/check-no-test-identity.mjs).
const TestIdentityPage = import.meta.env.DEV
  ? lazy(async () => {
      const { TestIdentityPage } = await import('@/routes/test-identity-page');
      return { default: TestIdentityPage };
    })
  : null;

export function SignInPage() {
  if (TestIdentityPage) {
    return (
      <Suspense>
        <TestIdentityPage />
      </Suspense>
    );
  }

  return (
    <Card className="mx-auto w-full max-w-md">
      <CardHeader>
        <CardTitle>ยังไม่เปิดให้ใช้งาน</CardTitle>
        <CardDescription>Care Map ยังไม่มีช่องทางเข้าสู่ระบบ</CardDescription>
      </CardHeader>
    </Card>
  );
}
