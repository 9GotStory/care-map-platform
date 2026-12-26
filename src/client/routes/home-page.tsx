import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export function HomePage() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>แผนที่เมื่อเกิดเหตุ</CardTitle>
        <CardDescription>ระบบกำลังสร้างใหม่ ยังไม่มีแผนที่ให้ดู</CardDescription>
      </CardHeader>
    </Card>
  );
}
