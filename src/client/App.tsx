import { useQuery } from '@tanstack/react-query';
import { Link, Route, Routes, useLocation } from 'react-router';
import { ErrorBoundary } from '@/components/error-boundary';
import { Button } from '@/components/ui/button';
import { sessionQueryOptions, useSignOut } from '@/features/session/queries';
import { AdministratorsOnlyPage } from '@/routes/administrators-only-page';
import { HealthPage } from '@/routes/health-page';
import { HomePage } from '@/routes/home-page';
import { NewUserAccountPage } from '@/routes/new-user-account-page';
import { NotFoundPage } from '@/routes/not-found-page';
import { RefusedPage } from '@/routes/refused-page';
import { SignInPage } from '@/routes/sign-in-page';
import { UserAccountPage } from '@/routes/user-account-page';
import { UserAccountsPage } from '@/routes/user-accounts-page';

export function App() {
  const { pathname } = useLocation();
  const sessionQuery = useQuery(sessionQueryOptions);
  const isSignedIn = sessionQuery.data?.status === 'signed_in';

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b">
        <div className="mx-auto flex min-h-14 max-w-3xl items-center justify-between px-4 py-2">
          <Link to="/" className="text-sm font-semibold tracking-tight">
            Care Map
          </Link>
          {isSignedIn && <SignOutButton />}
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-8">
        {/* Keyed by path so navigating away from a crashed page clears the fallback. */}
        <ErrorBoundary key={pathname}>
          <Routes>
            <Route path="/health" element={<HealthPage />} />
            <Route path="*" element={<SignedInRoutes />} />
          </Routes>
        </ErrorBoundary>
      </main>
    </div>
  );
}

/** Every page that needs someone signed in; anyone else gets the sign-in or the refusal in its place. */
function SignedInRoutes() {
  const { data: session, isPending, error, isFetching, refetch } = useQuery(sessionQueryOptions);

  if (isPending) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        กำลังตรวจสอบบัญชี...
      </p>
    );
  }
  if (!session) {
    return (
      <div className="space-y-3 text-sm">
        <p role="alert" className="text-destructive">
          ตรวจสอบบัญชีไม่สำเร็จ: {error?.message}
        </p>
        <Button
          variant="outline"
          disabled={isFetching}
          onClick={() => {
            void refetch();
          }}
        >
          ลองอีกครั้ง
        </Button>
      </div>
    );
  }

  switch (session.status) {
    case 'signed_out':
      return <SignInPage />;
    case 'refused':
      return <RefusedPage />;
    case 'signed_in':
      return (
        <Routes>
          <Route path="/" element={<HomePage user={session.user} />} />
          {session.user.isSystemAdministrator ? (
            <>
              <Route path="/accounts" element={<UserAccountsPage />} />
              <Route path="/accounts/new" element={<NewUserAccountPage />} />
              <Route path="/accounts/:id" element={<UserAccountPage />} />
            </>
          ) : (
            <Route path="/accounts/*" element={<AdministratorsOnlyPage />} />
          )}
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      );
  }
}

function SignOutButton() {
  const signOut = useSignOut();

  return (
    <div className="flex items-center gap-3">
      {signOut.isError && (
        <p role="alert" className="text-sm text-destructive">
          ออกจากระบบไม่สำเร็จ
        </p>
      )}
      <Button
        variant="outline"
        disabled={signOut.isPending}
        onClick={() => {
          signOut.mutate();
        }}
      >
        ออกจากระบบ
      </Button>
    </div>
  );
}
