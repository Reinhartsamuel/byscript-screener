'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';

const ADMIN_PASSWORD = process.env.NEXT_PUBLIC_ADMIN_PASSWORD ?? '';

export default function AdminLoginPage() {
  const router          = useRouter();
  const [password, set] = useState('');
  const [error, setErr] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (password === ADMIN_PASSWORD && ADMIN_PASSWORD !== '') {
      localStorage.setItem('admin_token', 'ok');
      router.replace('/admin/system');
    } else {
      setErr(true);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--bg)]">
      <div className="w-full max-w-sm space-y-6 px-4">
        <div className="text-center">
          <h1 className="text-xl font-bold text-[var(--text)]">Admin Access</h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">Enter admin password to continue</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <input
            type="password"
            placeholder="Password"
            value={password}
            onChange={(e) => { set(e.target.value); setErr(false); }}
            autoFocus
            className={`w-full px-4 py-2.5 rounded-lg bg-[var(--surface)] border text-sm text-[var(--text)] outline-none focus:border-indigo-500 transition-colors ${
              error ? 'border-red-500' : 'border-[var(--border)]'
            }`}
          />
          {error && <p className="text-xs text-red-400">Incorrect password</p>}
          <button
            type="submit"
            className="w-full py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-sm font-semibold text-white transition-colors"
          >
            Enter
          </button>
        </form>
      </div>
    </div>
  );
}
