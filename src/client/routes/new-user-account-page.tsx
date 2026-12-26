import { useNavigate } from 'react-router';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useAddUserAccount } from '@/features/user-accounts/queries';
import { UserAccountForm } from '@/features/user-accounts/user-account-form';

export function NewUserAccountPage() {
  const navigate = useNavigate();
  const addAccount = useAddUserAccount();

  return (
    <Card className="mx-auto w-full max-w-md">
      <CardHeader>
        <CardTitle>เพิ่มบัญชี</CardTitle>
        <CardDescription>เจ้าของบัญชีเข้าใช้ได้ทันที อีเมลแก้ไขภายหลังไม่ได้</CardDescription>
      </CardHeader>
      <CardContent>
        <UserAccountForm
          submitLabel="เพิ่มบัญชี"
          isPending={addAccount.isPending}
          error={addAccount.error}
          onSubmit={(account) => {
            addAccount.mutate(account, { onSuccess: () => navigate('/accounts') });
          }}
        />
      </CardContent>
    </Card>
  );
}
