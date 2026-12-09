import { useState } from 'react';
import { createBrowserRouter, Outlet, RouterProvider, type RouteObject } from 'react-router';
import { AppLayout } from '@/components/layouts/app-layout';
import { paths } from '@/config/paths';
import { ProtectedRoute } from '@/lib/auth';
import { LoginRoute } from './routes/login';
import { NotFoundRoute } from './routes/not-found';
import { VideoRoute } from './routes/app/video';
import { VideosRoute } from './routes/app/videos';

export const routes: RouteObject[] = [
  { path: paths.login.path, element: <LoginRoute /> },
  {
    element: (
      <ProtectedRoute>
        <AppLayout>
          <Outlet />
        </AppLayout>
      </ProtectedRoute>
    ),
    children: [
      { path: paths.videos.path, element: <VideosRoute /> },
      { path: paths.video.path, element: <VideoRoute /> },
    ],
  },
  { path: '*', element: <NotFoundRoute /> },
];

export function AppRouter() {
  const [router] = useState(() => createBrowserRouter(routes));
  return <RouterProvider router={router} />;
}
