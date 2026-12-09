import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { Spinner } from '@/components/ui/spinner';
import { paths } from '@/config/paths';
import type { User } from '@/types/api';
import { api, ApiError } from './api-client';

/**
 * Auth state lives on the server (HttpOnly cookie). The client only asks "who am I?"
 * and caches the answer in React Query; nothing is written to localStorage/sessionStorage.
 */

export const userQueryKey = ['auth', 'user'] as const;

async function getUser(): Promise<User | null> {
  try {
    return (await api.get<{ user: User }>('/auth/me')).user;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

export function useUser() {
  return useQuery({ queryKey: userQueryKey, queryFn: getUser, staleTime: Infinity });
}

export type LoginInput = { username: string; password: string };

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: LoginInput) => api.post<{ user: User }>('/auth/login', input),
    onSuccess: ({ user }) => queryClient.setQueryData(userQueryKey, user),
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<void>('/auth/logout'),
    onSuccess: () => {
      queryClient.clear();
      queryClient.setQueryData(userQueryKey, null);
    },
  });
}

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const user = useUser();
  const location = useLocation();

  if (user.isPending) {
    return (
      <div className="flex h-screen items-center justify-center">
        <Spinner size="lg" />
      </div>
    );
  }
  if (!user.data) {
    return <Navigate to={paths.login.getHref(location.pathname + location.search)} replace />;
  }
  return children;
}
