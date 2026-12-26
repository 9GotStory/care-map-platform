import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export function NotFoundPage() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>ไม่พบหน้านี้</CardTitle>
        <CardDescription>ที่อยู่นี้ไม่มีหน้าในระบบ</CardDescription>
      </CardHeader>
      <CardContent>
        <Button asChild>
          <Link to="/">กลับหน้าหลัก</Link>
        </Button>
      </CardContent>
    </Card>
  );
}
