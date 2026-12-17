/**
 * What an address asks of a list, by the list's own schema: a value that means nothing there
 * is left out, not sent.
 */
export const askedIn = (
  search: URLSearchParams,
  shape: Partial<Record<string, { safeParse(value: unknown): { success: boolean } }>>,
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(shape).flatMap(([key, schema]) => {
      const value = search.get(key);
      return value !== null && schema?.safeParse(value).success ? [[key, value]] : [];
    }),
  );

/** The address once this is chosen, from the list's first page; an empty choice is let go. */
export function choosing(
  search: URLSearchParams,
  choice: Record<string, string | undefined>,
): URLSearchParams {
  const params = new URLSearchParams(search);
  for (const [key, value] of Object.entries(choice)) {
    if (value === '' || value === undefined) params.delete(key);
    else params.set(key, value);
  }
  params.delete('page');
  return params;
}
