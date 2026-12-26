import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export function AdministratorsOnlyPage() {
  return (
    <Card className="mx-auto w-full max-w-md">
      <CardHeader>
        <CardTitle>หน้านี้สำหรับผู้ดูแลระบบเท่านั้น</CardTitle>
      </CardHeader>
      <CardContent>
        <Button asChild>
          <Link to="/">กลับหน้าหลัก</Link>
        </Button>
      </CardContent>
    </Card>
  );
}
