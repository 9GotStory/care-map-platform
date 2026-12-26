import { createItemSchema } from '@shared/schemas/item';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { itemsQueryOptions, useCreateItemMutation } from '@/features/items/queries';

export function HomePage() {
  const [title, setTitle] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  const itemsQuery = useQuery(itemsQueryOptions);
  const createItem = useCreateItemMutation();

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const parsed = createItemSchema.safeParse({ title });
    if (!parsed.success) {
      setValidationError(parsed.error.issues[0]?.message ?? 'Invalid input');
      return;
    }

    setValidationError(null);
    createItem.mutate(parsed.data, {
      onSuccess: () => {
        setTitle('');
      },
    });
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle>Items Vertical Slice</CardTitle>
              <CardDescription>
                End-to-end starter example: React + TanStack Query + Hono RPC + Zod + Cloudflare D1.
              </CardDescription>
            </div>
            <Badge variant="secondary">Offline-first</Badge>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="flex flex-col gap-3 sm:flex-row">
            <input
              type="text"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Add an item..."
              aria-label="Item title"
              className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <Button type="submit" disabled={createItem.isPending}>
              <Plus className="size-4" />
              {createItem.isPending ? 'Saving...' : 'Add Item'}
            </Button>
          </form>

          {validationError && (
            <p role="alert" className="mt-2 text-sm text-destructive">
              {validationError}
            </p>
          )}
          {createItem.isError && (
            <p role="alert" className="mt-2 text-sm text-destructive">
              {createItem.error.message}
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Stored Items</CardTitle>
          <CardDescription>Loaded directly from local or remote Cloudflare D1.</CardDescription>
        </CardHeader>
        <CardContent>
          {itemsQuery.isPending && (
            <p className="text-sm text-muted-foreground">Loading items...</p>
          )}
          {itemsQuery.isError && (
            <p role="alert" className="text-sm text-destructive">
              Failed to load items: {itemsQuery.error.message}
            </p>
          )}
          {itemsQuery.isSuccess && itemsQuery.data.length === 0 && (
            <p className="text-sm text-muted-foreground">
              No items yet. Add one above or run <code>pnpm db:seed:local</code>.
            </p>
          )}
          {itemsQuery.isSuccess && itemsQuery.data.length > 0 && (
            <ul className="divide-y divide-border">
              {itemsQuery.data.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-4 py-3">
                  <span className="text-sm font-medium">{item.title}</span>
                  <span className="text-xs text-muted-foreground">#{item.id}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
