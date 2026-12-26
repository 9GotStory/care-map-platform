import type { UserAccount } from '@shared/schemas/user-account';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { LoadError } from '@/components/load-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  userAccountsQueryOptions,
  useChangeUserAccount,
  useSetUserAccountStatus,
} from '@/features/user-accounts/queries';
import { UserAccountForm } from '@/features/user-accounts/user-account-form';
import { NotFoundPage } from '@/routes/not-found-page';

export function UserAccountPage() {
  const { id } = useParams();
  const { data: accounts, error, isFetching, refetch } = useQuery(userAccountsQueryOptions);

  if (error && !accounts) {
    return (
      <LoadError
        message={`โหลดบัญชีไม่สำเร็จ: ${error.message}`}
        isRetrying={isFetching}
        onRetry={() => {
          void refetch();
        }}
      />
    );
  }
  if (!accounts) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        กำลังโหลดบัญชี...
      </p>
    );
  }

  const account = accounts.find((each) => String(each.id) === id);
  return account ? <AccountCard account={account} /> : <NotFoundPage />;
}

function AccountCard({ account }: { account: UserAccount }) {
  const navigate = useNavigate();
  const changeAccount = useChangeUserAccount(account.id);

  return (
    <Card className="mx-auto w-full max-w-md">
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle>แก้ไขบัญชี</CardTitle>
          {account.status === 'closed' && <Badge variant="outline">บัญชีปิดแล้ว</Badge>}
        </div>
        <CardDescription className="break-words">{account.email}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <UserAccountForm
          account={account}
          submitLabel="บันทึก"
          isPending={changeAccount.isPending}
          error={changeAccount.error}
          onSubmit={({ name, role, isSystemAdministrator, serviceUnitCode }) => {
            changeAccount.mutate(
              { name, role, isSystemAdministrator, serviceUnitCode },
              { onSuccess: () => navigate('/accounts') },
            );
          }}
        />
        <AccountStatus account={account} />
      </CardContent>
    </Card>
  );
}

function AccountStatus({ account }: { account: UserAccount }) {
  // Undefined until the question is first asked: from then on, the button that takes its place gets
  // the focus back.
  const [isAsking, setIsAsking] = useState<boolean>();
  const setStatus = useSetUserAccountStatus(account.id);
  const isOpen = account.status === 'open';

  return (
    <div className="space-y-3 border-t pt-6">
      {isOpen && isAsking ? (
        <>
          <p id="close-question" className="text-sm">
            <span className="block font-medium">ปิดบัญชีของ {account.name}?</span>
            คนนี้จะใช้งานต่อไม่ได้ทันที
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="destructive"
              disabled={setStatus.isPending}
              onClick={() => {
                setStatus.mutate('closed', { onSuccess: () => setIsAsking(false) });
              }}
            >
              ยืนยันปิดบัญชี
            </Button>
            {/* Focused first, so that a second press of Enter does not close the account. */}
            <Button
              autoFocus
              variant="outline"
              aria-describedby="close-question"
              disabled={setStatus.isPending}
              onClick={() => {
                setIsAsking(false);
                setStatus.reset();
              }}
            >
              ยกเลิก
            </Button>
          </div>
        </>
      ) : (
        <Button
          key={account.status}
          autoFocus={isAsking !== undefined}
          variant="outline"
          disabled={setStatus.isPending}
          onClick={() => {
            if (isOpen) {
              setIsAsking(true);
            } else {
              setStatus.mutate('open');
            }
          }}
        >
          {isOpen ? 'ปิดบัญชี' : 'เปิดบัญชีอีกครั้ง'}
        </Button>
      )}
      {setStatus.error && (
        <p role="alert" className="text-sm text-destructive">
          {isOpen ? 'ปิด' : 'เปิด'}บัญชีไม่สำเร็จ: {setStatus.error.message}
        </p>
      )}
    </div>
  );
}
