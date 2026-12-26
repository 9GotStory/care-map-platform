import { Button } from '@/components/ui/button';

interface LoadErrorProps {
  message: string;
  isRetrying: boolean;
  onRetry: () => void;
}

/** In place of what could not be loaded, with a way to try again. */
export function LoadError({ message, isRetrying, onRetry }: LoadErrorProps) {
  return (
    <div className="space-y-3 text-sm">
      <p role="alert" className="text-destructive">
        {message}
      </p>
      <Button type="button" variant="outline" disabled={isRetrying} onClick={onRetry}>
        ลองอีกครั้ง
      </Button>
    </div>
  );
}
