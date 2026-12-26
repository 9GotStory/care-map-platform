import { useQuery } from '@tanstack/react-query';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { accountLabels } from '@/features/session/role-labels';
import { testAccountsQueryOptions, useTestSignIn } from '@/features/test-identity/queries';

interface Choice {
  email: string;
  name: string;
  unit?: string;
  labels: string[];
  isUsable: boolean;
}

const NO_ACCOUNT: Choice = {
  email: 'no-account@example.com',
  name: 'คนที่ยังไม่ได้เพิ่มในระบบ',
  labels: ['ไม่มีบัญชี'],
  isUsable: false,
};

export function TestIdentityPage() {
  const accountsQuery = useQuery(testAccountsQueryOptions);
  const signIn = useTestSignIn();

  const choices: Choice[] = [
    ...(accountsQuery.data ?? []).map((account) => ({
      email: account.email,
      name: account.name,
      unit: account.serviceUnit?.name,
      labels: accountLabels(account),
      isUsable: account.status === 'open',
    })),
    NO_ACCOUNT,
  ];

  return (
    <Card className="mx-auto w-full max-w-md">
      <CardHeader>
        <CardTitle>เลือกบัญชีทดสอบ</CardTitle>
        <CardDescription>หน้านี้ใช้ได้เฉพาะบนเครื่องของนักพัฒนา ทุกบัญชีเป็นข้อมูลสมมติ</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {signIn.isError && (
          <p role="alert" className="text-sm text-destructive">
            เข้าสู่ระบบไม่สำเร็จ: {signIn.error.message}
          </p>
        )}
        {accountsQuery.isPending && (
          <p role="status" className="text-sm text-muted-foreground">
            กำลังโหลดบัญชีทดสอบ...
          </p>
        )}
        {accountsQuery.isError && (
          <p role="alert" className="text-sm text-destructive">
            โหลดบัญชีทดสอบไม่สำเร็จ: {accountsQuery.error.message}
          </p>
        )}
        {!accountsQuery.isPending && (
          <ul className="space-y-2">
            {choices.map(({ email, name, unit, labels, isUsable }) => (
              <li key={email}>
                <Button
                  variant="outline"
                  className="h-auto min-h-11 w-full flex-wrap justify-between whitespace-normal py-3 text-left leading-normal"
                  disabled={signIn.isPending}
                  onClick={() => {
                    signIn.mutate(email);
                  }}
                >
                  <span className="min-w-0 break-words">
                    {name}
                    {unit && <span className="block text-muted-foreground">{unit}</span>}
                  </span>
                  <span className="flex flex-wrap gap-1">
                    {labels.map((label) => (
                      <Badge key={label} variant={isUsable ? 'secondary' : 'outline'}>
                        {label}
                      </Badge>
                    ))}
                  </span>
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
