import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';

// No API response can crash a page, because responses are validated. Crash the Items page itself.
vi.mock('@/routes/home-page', () => ({
  HomePage: () => {
    throw new Error('Items page crashed');
  },
}));

function renderApp(initialEntries: string[]) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={initialEntries}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('App when a page crashes', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      Response.json({ status: 'ok', environment: 'local', database: 'connected' }),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows the error fallback and keeps the primary navigation', () => {
    renderApp(['/']);

    expect(screen.getByRole('heading', { name: 'Something went wrong' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Primary' })).toBeInTheDocument();
  });

  it('recovers when navigating to another route', async () => {
    const user = userEvent.setup();
    renderApp(['/']);

    expect(screen.getByRole('heading', { name: 'Something went wrong' })).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Health' }));

    expect(await screen.findByText('connected')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Something went wrong' })).not.toBeInTheDocument();
  });
});
