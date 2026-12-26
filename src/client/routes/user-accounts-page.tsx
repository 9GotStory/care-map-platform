import type { UserAccount } from '@shared/schemas/user-account';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { LoadError } from '@/components/load-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { accountLabels } from '@/features/session/role-labels';
import { userAccountsQueryOptions } from '@/features/user-accounts/queries';

/** By name, the closed ones after all the open ones. */
function inOrder(accounts: UserAccount[]): UserAccount[] {
  return accounts.toSorted(
    (a, b) =>
      Number(a.status === 'closed') - Number(b.status === 'closed') ||
      a.name.localeCompare(b.name, 'th'),
  );
}

export function UserAccountsPage() {
  const {
    data: accounts,
    isPending,
    error,
    isFetching,
    refetch,
  } = useQuery(userAccountsQueryOptions);

  return (
    <Card className="mx-auto w-full max-w-xl">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1.5">
            <CardTitle>บัญชีผู้ใช้</CardTitle>
            <CardDescription>เลือกบัญชีเพื่อแก้ไขหรือปิด</CardDescription>
          </div>
          <Button asChild>
            <Link to="/accounts/new">เพิ่มบัญชี</Link>
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {isPending && (
          <p role="status" className="text-sm text-muted-foreground">
            กำลังโหลดบัญชี...
          </p>
        )}
        {error && (
          <LoadError
            message={`โหลดบัญชีไม่สำเร็จ: ${error.message}`}
            isRetrying={isFetching}
            onRetry={() => {
              void refetch();
            }}
          />
        )}
        {accounts && (
          <ul aria-label="บัญชีผู้ใช้" className="-mx-3 divide-y">
            {inOrder(accounts).map((account) => (
              <li key={account.id}>
                <AccountRow account={account} />
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function AccountRow({ account }: { account: UserAccount }) {
  const isOpen = account.status === 'open';

  return (
    <Link
      to={`/accounts/${account.id}`}
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-md px-3 py-3 text-sm transition-colors hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="min-w-0 max-w-full">
        <span className="block break-words font-medium">{account.name}</span>
        {account.serviceUnit && (
          <span className="block break-words">{account.serviceUnit.name}</span>
        )}
        <span className="block break-words text-muted-foreground">{account.email}</span>
      </span>
      <span className="flex flex-wrap gap-1">
        {accountLabels(account).map((label) => (
          <Badge key={label} variant={isOpen ? 'secondary' : 'outline'}>
            {label}
          </Badge>
        ))}
      </span>
    </Link>
  );
}
