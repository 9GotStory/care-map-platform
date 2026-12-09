import { useQuery } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { healthQueryOptions } from '@/features/health/queries';

export function HealthPage() {
  const healthQuery = useQuery(healthQueryOptions);

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <div>
            <CardTitle>Runtime Health</CardTitle>
            <CardDescription>
              Live check against <code>/api/health</code> and the bound D1 database.
            </CardDescription>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void healthQuery.refetch();
            }}
            disabled={healthQuery.isFetching}
          >
            <RefreshCw className="size-3.5" />
            Refresh
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {healthQuery.isPending && (
          <p className="text-muted-foreground">Checking Worker health...</p>
        )}
        {healthQuery.isError && (
          <p role="alert" className="text-destructive">
            Health check failed: {healthQuery.error.message}
          </p>
        )}
        {healthQuery.isSuccess && (
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-md border p-3">
              <dt className="text-xs text-muted-foreground">API Status</dt>
              <dd className="mt-1">
                <Badge>{healthQuery.data.status}</Badge>
              </dd>
            </div>
            <div className="rounded-md border p-3">
              <dt className="text-xs text-muted-foreground">Environment</dt>
              <dd className="mt-1 font-medium">{healthQuery.data.environment}</dd>
            </div>
            <div className="rounded-md border p-3">
              <dt className="text-xs text-muted-foreground">D1 Database</dt>
              <dd className="mt-1 font-medium">{healthQuery.data.database}</dd>
            </div>
          </dl>
        )}
      </CardContent>
    </Card>
  );
}
