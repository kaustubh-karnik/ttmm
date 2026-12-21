import { AlertTriangle, Check, RotateCcw, WifiOff } from 'lucide-react';
import { useCallback, useState } from 'react';
import { Navigate, useLocation } from 'react-router';
import { useAuth } from '@/auth/AuthProvider';
import { GoogleButton } from '@/auth/GoogleButton';
import { Logo } from '@/components/Logo';
import { SampleBill } from '@/components/SampleBill';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ApiError, NetworkError } from '@/lib/api';
import { useOnline } from '@/lib/online';

const FACTS = ['Free for everyone, every feature', 'Works offline, syncs when you’re back', 'Settle up with any UPI app'];

export function SignInPage() {
  const { status, signInWithGoogle } = useAuth();
  const online = useOnline();
  const location = useLocation();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const onError = useCallback((msg: string) => setError(msg), []);
  const onCredential = useCallback(
    async (credential: string) => {
      setBusy(true);
      setError(null);
      try {
        await signInWithGoogle(credential);
      } catch (e) {
        setError(
          e instanceof NetworkError
            ? 'TTMM can’t be reached. Check your connection and try again.'
            : e instanceof ApiError
              ? e.message
              : 'Sign-in didn’t finish. Try again.',
        );
      } finally {
        setBusy(false);
      }
    },
    [signInWithGoogle],
  );

  if (status === 'signedIn') {
    const to = (location.state as { from?: string } | null)?.from ?? '/';
    return <Navigate to={to} replace />;
  }

  return (
    <div className="min-h-dvh pt-safe pb-safe">
      <header className="mx-auto flex w-full max-w-6xl items-center px-5 py-5 sm:px-8">
        <Logo tagline />
      </header>

      <main className="mx-auto grid w-full max-w-6xl items-center gap-12 px-5 pt-4 pb-16 sm:px-8 lg:grid-cols-[1fr_minmax(0,27rem)] lg:gap-20 lg:pt-10">
        <section className="flex flex-col gap-8">
          <div className="flex flex-col gap-4">
            <h1 className="text-[2.5rem] leading-[1.02] font-extrabold tracking-[-0.035em] xs:text-[2.75rem] sm:text-6xl lg:text-[3.4rem] xl:text-[4rem]">
              <span className="block">Split the bill.</span>
              <span className="block lg:whitespace-nowrap">Keep the friends.</span>
            </h1>
            <p className="max-w-[46ch] text-lg text-muted">
              Trips, flatmates, dinners. Add who had what, and TTMM works out who pays whom.
            </p>
          </div>

          <div className="panel flex max-w-md flex-col gap-4 p-5 sm:p-6" aria-labelledby="signin-title">
            <h2 id="signin-title" className="text-2xl">
              Sign in to start splitting
            </h2>

            {!online ? (
              <Alert variant="info">
                <WifiOff aria-hidden="true" />
                <AlertTitle>You’re offline</AlertTitle>
                <AlertDescription>Connect once to sign in. After that, TTMM works without internet.</AlertDescription>
              </Alert>
            ) : (
              <div aria-busy={busy} className={busy ? 'pointer-events-none opacity-60' : undefined}>
                <GoogleButton key={attempt} onCredential={onCredential} onError={onError} />
              </div>
            )}

            {busy && (
              <p role="status" className="text-sm font-semibold">
                Signing you in…
              </p>
            )}
            {error && (
              <Alert variant="warning">
                <AlertTriangle aria-hidden="true" />
                <AlertTitle>Sign-in didn’t work</AlertTitle>
                <AlertDescription className="flex flex-col items-start gap-3">
                  <span>{error}</span>
                  <Button
                    variant="neutral"
                    size="sm"
                    onClick={() => {
                      setError(null);
                      setAttempt((n) => n + 1);
                    }}
                  >
                    <RotateCcw aria-hidden="true" /> Try again
                  </Button>
                </AlertDescription>
              </Alert>
            )}

            <p className="text-sm text-muted">We only see your name, email and photo. Payments happen in your own UPI app.</p>
          </div>

          <ul className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:gap-x-6">
            {FACTS.map((f) => (
              <li key={f} className="flex items-center gap-2 font-semibold">
                <span className="grid size-5 place-items-center rounded-full border-2 border-border bg-owed">
                  <Check className="size-3" strokeWidth={4} aria-hidden="true" />
                </span>
                {f}
              </li>
            ))}
          </ul>
        </section>

        <SampleBill className="w-full max-w-md justify-self-center lg:max-w-none lg:-rotate-[1.5deg]" />
      </main>
    </div>
  );
}
