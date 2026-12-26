import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import { fetchMe } from '@client/src/api/auth';
import { getToken, setToken } from '@client/src/lib/api-client';
import type { AuthUser } from '@shared/api.interface';

interface AuthContextValue {
  user: AuthUser | null;
  initializing: boolean;
  loginWithToken: (token: string, user: AuthUser) => void;
  logout: () => void;
  refreshUser: () => Promise<void>;
  setUser: (user: AuthUser | null) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [initializing, setInitializing] = useState<boolean>(() => Boolean(getToken()));

  const refreshUser = useCallback(async (): Promise<void> => {
    if (!getToken()) {
      setUser(null);
      return;
    }
    try {
      const me = await fetchMe();
      setUser(me);
    } catch {
      setToken('');
      setUser(null);
    }
  }, []);

  useEffect(() => {
    let active = true;
    if (!getToken()) {
      setInitializing(false);
      return;
    }
    fetchMe()
      .then((me) => {
        if (active) setUser(me);
      })
      .catch(() => {
        if (active) {
          setToken('');
          setUser(null);
        }
      })
      .finally(() => {
        if (active) setInitializing(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const handler = (): void => {
      setUser(null);
    };
    window.addEventListener('aiqa:unauthorized', handler);
    return () => window.removeEventListener('aiqa:unauthorized', handler);
  }, []);

  const loginWithToken = useCallback((token: string, nextUser: AuthUser): void => {
    setToken(token);
    setUser(nextUser);
  }, []);

  const logout = useCallback((): void => {
    setToken('');
    setUser(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ user, initializing, loginWithToken, logout, refreshUser, setUser }),
    [user, initializing, loginWithToken, logout, refreshUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth 必须在 AuthProvider 内使用');
  return ctx;
}
