import { QueryClient } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { AppProvider } from '@/app/provider';
import { routes } from '@/app/router';
import { db } from './mocks/db';

function testQueryClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
}

/** Renders the full app (real routes + providers) at `url`, talking to the MSW mock API. */
export function renderApp(url = '/', { loggedIn = true } = {}) {
  db.loggedIn = loggedIn;
  const router = createMemoryRouter(routes, { initialEntries: [url] });
  const utils = render(
    <AppProvider queryClient={testQueryClient()}>
      <RouterProvider router={router} />
    </AppProvider>,
  );
  return { ...utils, router, user: userEvent.setup() };
}

/** Renders a single component with providers and a router context. */
export function renderWithProviders(ui: ReactElement, { loggedIn = true } = {}) {
  db.loggedIn = loggedIn;
  const router = createMemoryRouter([{ path: '*', element: ui }]);
  const utils = render(
    <AppProvider queryClient={testQueryClient()}>
      <RouterProvider router={router} />
    </AppProvider>,
  );
  return { ...utils, router, user: userEvent.setup() };
}

export * from '@testing-library/react';
