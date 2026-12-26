import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderApp, signedInAs, stubApi } from '@/test/render-app';

// No API response can crash a page, because responses are validated. Crash a page itself.
vi.mock('@/routes/not-found-page', () => ({
  NotFoundPage: () => {
    throw new Error('Page crashed');
  },
}));

describe('App when a page crashes', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    stubApi({ 'GET /api/session': signedInAs() });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows the error fallback and keeps the header', async () => {
    renderApp('/crashes');

    expect(await screen.findByRole('heading', { name: 'หน้านี้มีปัญหา' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'โหลดหน้าใหม่' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ออกจากระบบ' })).toBeInTheDocument();
  });

  it('recovers when navigating to another route', async () => {
    const user = userEvent.setup();
    renderApp('/crashes');

    expect(await screen.findByRole('heading', { name: 'หน้านี้มีปัญหา' })).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Care Map' }));

    expect(await screen.findByRole('heading', { name: /^สวัสดี/ })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'หน้านี้มีปัญหา' })).not.toBeInTheDocument();
  });
});
