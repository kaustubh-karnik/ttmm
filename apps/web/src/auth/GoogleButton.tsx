import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import type { GoogleAccounts } from './AuthProvider';

const GSI_SRC = 'https://accounts.google.com/gsi/client';
const CLIENT_ID_KEY = 'ttmm-google-client-id';

let scriptPromise: Promise<GoogleAccounts> | null = null;
function loadGsi(): Promise<GoogleAccounts> {
  scriptPromise ??= new Promise((resolve, reject) => {
    const w = window as { google?: GoogleAccounts };
    if (w.google?.accounts) return resolve(w.google);
    const s = document.createElement('script');
    s.src = GSI_SRC;
    s.async = true;
    s.onload = () => (w.google ? resolve(w.google) : reject(new Error('Google sign-in did not load')));
    s.onerror = () => {
      scriptPromise = null;
      reject(new Error('Google sign-in did not load'));
    };
    document.head.appendChild(s);
  });
  return scriptPromise;
}

/** The client ID comes from the server (one image works on any domain), cached for next time. */
async function getClientId(): Promise<string> {
  const cached = localStorage.getItem(CLIENT_ID_KEY);
  try {
    const { googleClientId } = await api<{ googleClientId: string | null }>('/api/auth/config');
    if (!googleClientId) throw new Error('Google sign-in isn’t set up on the server yet (GOOGLE_CLIENT_ID).');
    localStorage.setItem(CLIENT_ID_KEY, googleClientId);
    return googleClientId;
  } catch (e) {
    if (cached) return cached;
    throw e;
  }
}

/**
 * Google's own "Continue with Google" button (required by Google's branding rules),
 * framed in a TTMM card. Calls `onCredential` with the ID token.
 */
export function GoogleButton({ onCredential, onError }: { onCredential: (credential: string) => void; onError: (msg: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const cb = useRef(onCredential);
  cb.current = onCredential;

  useEffect(() => {
    let cancelled = false;
    Promise.all([getClientId(), loadGsi()])
      .then(([clientId, google]) => {
        if (cancelled || !ref.current) return;
        google.accounts.id.initialize({
          client_id: clientId,
          callback: (r) => cb.current(r.credential),
          ux_mode: 'popup',
          itp_support: true,
          use_fedcm_for_button: true,
        });
        const width = Math.min(400, Math.max(240, ref.current.parentElement?.clientWidth ?? 320));
        google.accounts.id.renderButton(ref.current, {
          theme: 'outline',
          size: 'large',
          text: 'continue_with',
          shape: 'rectangular',
          logo_alignment: 'left',
          width,
        });
        setReady(true);
      })
      .catch((e: Error) => !cancelled && onError(e.message));
    return () => {
      cancelled = true;
    };
  }, [onError]);

  return (
    <div className="flex min-h-[44px] w-full items-center justify-center">
      <div ref={ref} />
      {!ready && <div className="h-11 w-full max-w-[400px] animate-pulse rounded-base border-2 border-border bg-settled" aria-label="Loading Google sign-in" />}
    </div>
  );
}
