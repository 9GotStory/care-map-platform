import type { User } from '@shared/schemas/session';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { roleLabels } from '@/features/session/role-labels';

export function HomePage({ user }: { user: User }) {
  return (
    <Card className="mx-auto w-full max-w-md">
      <CardHeader>
        <CardTitle>สวัสดี {user.name}</CardTitle>
        <ul aria-label="บทบาท" className="flex flex-wrap gap-1">
          {roleLabels(user).map((label) => (
            <li key={label}>
              <Badge variant="secondary">{label}</Badge>
            </li>
          ))}
        </ul>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-muted-foreground">แผนที่เมื่อเกิดเหตุกำลังสร้างใหม่ ยังไม่มีแผนที่ให้ดู</p>
      </CardContent>
    </Card>
  );
}
