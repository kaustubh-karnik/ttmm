import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { LogoMark } from '@/components/Logo';
import { useAuth } from './AuthProvider';

/** Sends signed-out visitors to /signin and brings them back afterwards. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const location = useLocation();
  if (status === 'loading') {
    return (
      <div className="grid min-h-dvh place-items-center" role="status">
        <LogoMark className="size-16 motion-safe:animate-pulse" />
        <span className="sr-only">Loading TTMM</span>
      </div>
    );
  }
  if (status === 'signedOut') {
    return <Navigate to="/signin" replace state={{ from: location.pathname + location.search }} />;
  }
  return <>{children}</>;
}
