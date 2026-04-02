'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: 'admin' | 'user';
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => void;
}

const STORAGE_KEY = 'screener_user';

const MOCK_USERS: Array<AuthUser & { password: string }> = [
  { id: 1, name: 'Edwin',   email: 'admin@screener.app', role: 'admin', password: 'admin' },
  { id: 2, name: 'Alice',   email: 'alice@screener.app', role: 'user',  password: 'user'  },
  { id: 3, name: 'Bob',     email: 'bob@screener.app',   role: 'user',  password: 'user'  },
];

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser]       = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) setUser(JSON.parse(stored) as AuthUser);
    } catch {
      // ignore
    }
    setLoading(false);
  }, []);

  const login = async (email: string, password: string) => {
    const found = MOCK_USERS.find(
      (u) => u.email === email && u.password === password,
    );
    if (!found) return { success: false, error: 'Invalid email or password' };
    const { password: _pw, ...authUser } = found;
    void _pw;
    setUser(authUser);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(authUser));
    return { success: true };
  };

  const logout = () => {
    setUser(null);
    localStorage.removeItem(STORAGE_KEY);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within <AuthProvider>');
  return ctx;
}
