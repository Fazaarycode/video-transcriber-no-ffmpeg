import { useState, type FormEvent } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { errorMessage } from '@/lib/api-client';
import { useLogin } from '@/lib/auth';

export function LoginForm({ onSuccess }: { onSuccess: () => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const login = useLogin();

  function submit(event: FormEvent) {
    event.preventDefault();
    login.mutate({ username: username.trim(), password }, { onSuccess });
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Input
        label="Username"
        name="username"
        autoComplete="username"
        required
        value={username}
        onChange={(event) => setUsername(event.target.value)}
      />
      <Input
        label="Password"
        name="password"
        type="password"
        autoComplete="current-password"
        required
        value={password}
        onChange={(event) => setPassword(event.target.value)}
      />
      {login.isError && <Alert>{errorMessage(login.error)}</Alert>}
      <Button type="submit" className="w-full" isLoading={login.isPending}>
        Sign in
      </Button>
      <p className="text-center text-xs text-slate-500">
        Demo account: <code>demo</code> / <code>demo1234</code>
      </p>
    </form>
  );
}
