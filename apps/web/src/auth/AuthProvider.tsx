import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { syncEngine } from '@/data/sync';
import { api, ApiError, apiDelete, apiPatch, apiPost } from '@/lib/api';

export interface User {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  upiId: string | null;
  defaultCurrency: string;
}

type Status = 'loading' | 'signedIn' | 'signedOut';

interface AuthState {
  status: Status;
  user: User | null;
  signInWithGoogle: (credential: string) => Promise<void>;
  signOut: () => Promise<void>;
  updateProfile: (patch: Partial<Pick<User, 'name' | 'upiId' | 'defaultCurrency'>>) => Promise<User>;
  deleteAccount: () => Promise<void>;
}

const CACHE_KEY = 'ttmm-user';
const AuthContext = createContext<AuthState | null>(null);

function readCache(): User | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

/**
 * Session state. The signed-in user is cached on the device, so the app opens instantly and
 * keeps working offline; the server is asked to confirm whenever it can be reached.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<User | null>(readCache);
  const [status, setStatus] = useState<Status>(() => (readCache() ? 'signedIn' : 'loading'));

  const setUser = useCallback((u: User | null) => {
    if (u) localStorage.setItem(CACHE_KEY, JSON.stringify(u));
    else {
      localStorage.removeItem(CACHE_KEY);
      // Signed out (or the session ended): this device keeps no one's data.
      void syncEngine.reset();
    }
    setUserState(u);
    setStatus(u ? 'signedIn' : 'signedOut');
  }, []);

  // Confirm the session with the server (and pick up profile changes from other devices).
  useEffect(() => {
    let cancelled = false;
    const check = () =>
      api<{ user: User }>('/api/me')
        .then(({ user }) => !cancelled && setUser(user))
        .catch((e) => {
          if (cancelled) return;
          if (e instanceof ApiError && e.status === 401) setUser(null);
          // Offline or server down: keep the cached user; if there is none, show sign-in.
          else if (!readCache()) setStatus('signedOut');
        });
    check();
    addEventListener('online', check);
    return () => {
      cancelled = true;
      removeEventListener('online', check);
    };
  }, [setUser]);

  // Keep this device in sync while someone is signed in.
  const userId = status === 'signedIn' ? user?.id : undefined;
  useEffect(() => {
    if (!userId) return;
    void syncEngine.start(userId);
    return () => syncEngine.stop();
  }, [userId]);

  const value = useMemo<AuthState>(
    () => ({
      status,
      user,
      signInWithGoogle: async (credential) => {
        const { user } = await apiPost<{ user: User }>('/api/auth/google', { credential });
        setUser(user);
      },
      signOut: async () => {
        await apiPost('/api/auth/logout').catch(() => undefined);
        (window as { google?: GoogleAccounts }).google?.accounts.id.disableAutoSelect();
        setUser(null);
      },
      updateProfile: async (patch) => {
        const { user } = await apiPatch<{ user: User }>('/api/me', patch);
        setUser(user);
        return user;
      },
      deleteAccount: async () => {
        await apiDelete('/api/me');
        setUser(null);
      },
    }),
    [status, user, setUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

/** Minimal typing for Google Identity Services (https://accounts.google.com/gsi/client). */
export interface GoogleAccounts {
  accounts: {
    id: {
      initialize(config: {
        client_id: string;
        callback: (r: { credential: string }) => void;
        ux_mode?: 'popup' | 'redirect';
        auto_select?: boolean;
        itp_support?: boolean;
        use_fedcm_for_button?: boolean;
      }): void;
      renderButton(
        el: HTMLElement,
        options: { theme?: string; size?: string; text?: string; shape?: string; width?: number; logo_alignment?: string },
      ): void;
      disableAutoSelect(): void;
    };
  };
}
