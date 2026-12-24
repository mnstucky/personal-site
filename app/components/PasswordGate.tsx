'use client';

import { useEffect, useState, type FormEvent, type ReactNode } from 'react';

type GateStatus = 'loading' | 'setup' | 'locked' | 'unlocked' | 'error';

export default function PasswordGate({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<GateStatus>('loading');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function checkStatus(resetToLoading = true) {
    if (resetToLoading) {
      setStatus('loading');
      setError('');
    }
    try {
      const res = await fetch('/api/auth', { cache: 'no-store' });
      const data = (await res.json()) as {
        configured?: boolean;
        unlocked?: boolean;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || 'Failed to check lock status.');
        setStatus('error');
        return;
      }
      if (data.unlocked) {
        setStatus('unlocked');
      } else if (!data.configured) {
        setStatus('setup');
      } else {
        setStatus('locked');
      }
    } catch {
      setError('Could not reach the server.');
      setStatus('error');
    }
  }

  useEffect(() => {
    let active = true;
    fetch('/api/auth', { cache: 'no-store' })
      .then(async (res) => {
        const data = (await res.json()) as {
          configured?: boolean;
          unlocked?: boolean;
          error?: string;
        };
        if (!active) return;
        if (!res.ok) {
          setError(data.error || 'Failed to check lock status.');
          setStatus('error');
        } else if (data.unlocked) {
          setStatus('unlocked');
        } else if (!data.configured) {
          setStatus('setup');
        } else {
          setStatus('locked');
        }
      })
      .catch(() => {
        if (!active) return;
        setError('Could not reach the server.');
        setStatus('error');
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');

    if (!password) {
      setError('Please enter a password.');
      return;
    }

    if (status === 'setup' && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: status === 'setup' ? 'setup' : 'unlock',
          password,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };

      if (!res.ok) {
        setError(data.error || 'Authentication failed.');
        if (res.status === 409) {
          void checkStatus();
        }
        return;
      }

      setPassword('');
      setConfirmPassword('');
      setStatus('unlocked');
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  if (status === 'unlocked') {
    return <>{children}</>;
  }

  return (
    <div className='min-h-screen bg-zinc-950 text-zinc-100 font-[family-name:var(--font-geist-mono)] flex items-center justify-center p-6'>
      <div className='w-full max-w-sm rounded-2xl border border-zinc-800 bg-zinc-900/70 backdrop-blur-md p-8 shadow-2xl'>
        {status === 'loading' ? (
          <p className='text-sm text-zinc-400 text-center'>Checking lock status…</p>
        ) : status === 'error' ? (
          <div className='space-y-4 text-center'>
            <h1 className='text-lg font-semibold'>Unable to load</h1>
            <p className='text-sm text-red-400'>{error}</p>
            <button
              type='button'
              onClick={() => void checkStatus()}
              className='w-full rounded-full bg-zinc-100 px-5 py-2.5 text-sm font-semibold text-zinc-950 hover:bg-white transition-colors'
            >
              Retry
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className='space-y-5'>
            <div className='space-y-1.5'>
              <h1 className='text-xl font-bold tracking-tight'>
                {status === 'setup' ? 'Set App Password' : 'Locked'}
              </h1>
              <p className='text-xs text-zinc-400 leading-relaxed'>
                {status === 'setup'
                  ? 'One-time setup. Choose a password to protect this site.'
                  : 'Enter the password to continue.'}
              </p>
            </div>

            <div className='space-y-3'>
              <input
                type='password'
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={status === 'setup' ? 'New password' : 'Password'}
                autoFocus
                autoComplete={status === 'setup' ? 'new-password' : 'current-password'}
                className='w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:border-zinc-400 transition-colors'
              />

              {status === 'setup' && (
                <input
                  type='password'
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder='Confirm password'
                  autoComplete='new-password'
                  className='w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:border-zinc-400 transition-colors'
                />
              )}
            </div>

            {error && <p className='text-xs text-red-400'>{error}</p>}

            <button
              type='submit'
              disabled={submitting}
              className='w-full rounded-full bg-zinc-100 px-5 py-2.5 text-sm font-semibold text-zinc-950 hover:bg-white disabled:opacity-50 transition-colors cursor-pointer'
            >
              {submitting
                ? status === 'setup'
                  ? 'Saving…'
                  : 'Unlocking…'
                : status === 'setup'
                  ? 'Set Password'
                  : 'Unlock'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
