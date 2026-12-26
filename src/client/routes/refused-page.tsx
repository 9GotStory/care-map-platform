import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { sessionQueryOptions } from '@/features/session/queries';

export function RefusedPage() {
  const queryClient = useQueryClient();

  return (
    <Card className="mx-auto w-full max-w-md">
      <CardHeader role="alert">
        <CardTitle>เข้าใช้งานไม่ได้</CardTitle>
        <CardDescription>
          ที่อยู่อีเมลนี้ไม่มีบัญชีที่ใช้งาน Care Map ได้ กรุณาติดต่อผู้ดูแลระบบของสำนักงาน
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button
          onClick={() => {
            void queryClient.invalidateQueries({ queryKey: sessionQueryOptions.queryKey });
          }}
        >
          กลับไปหน้าเข้าสู่ระบบ
        </Button>
      </CardContent>
    </Card>
  );
}
