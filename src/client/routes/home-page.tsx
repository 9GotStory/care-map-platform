import type { User } from '@shared/schemas/session';
import { Link } from 'react-router';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { roleLabels } from '@/features/session/role-labels';

export function HomePage({ user }: { user: User }) {
  return (
    <Card className="mx-auto w-full max-w-md">
      <CardHeader>
        <CardTitle>สวัสดี {user.name}</CardTitle>
        {user.serviceUnit && <CardDescription>{user.serviceUnit.name}</CardDescription>}
        <ul aria-label="บทบาท" className="flex flex-wrap gap-1">
          {roleLabels(user).map((label) => (
            <li key={label}>
              <Badge variant="secondary">{label}</Badge>
            </li>
          ))}
        </ul>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">แผนที่เมื่อเกิดเหตุกำลังสร้างใหม่ ยังไม่มีแผนที่ให้ดู</p>
        {user.isSystemAdministrator && (
          <Button asChild variant="outline">
            <Link to="/accounts">จัดการบัญชีผู้ใช้</Link>
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
