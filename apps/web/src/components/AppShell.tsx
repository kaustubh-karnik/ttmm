import { Activity, Home, Palette, Plus, User, Users, WifiOff } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, NavLink, Outlet, useMatch } from 'react-router';
import { useAuth } from '@/auth/AuthProvider';
import { Logo, LogoMark } from '@/components/Logo';
import { SyncBadge } from '@/components/SyncBadge';
import { UserAvatar } from '@/components/UserAvatar';
import { usePendingCount } from '@/data/hooks';
import { useOnline } from '@/lib/online';
import { cn } from '@/lib/utils';

const NAV = [
  { to: '/', label: 'Home', Icon: Home, end: true },
  { to: '/groups', label: 'Groups', Icon: Users },
  { to: '/activity', label: 'Activity', Icon: Activity },
  { to: '/me', label: 'Me', Icon: User },
] as const;

export function OfflineBanner({ pending: pendingProp, forceOffline = false }: { pending?: number; forceOffline?: boolean }) {
  const online = useOnline();
  const queued = usePendingCount();
  const pending = pendingProp ?? queued;
  if (online && !forceOffline) return null;
  return (
    <div role="status" className="flex items-center gap-2 border-b-2 border-border bg-info px-4 py-2 text-sm font-bold text-status-foreground">
      <WifiOff className="size-4 shrink-0" aria-hidden="true" strokeWidth={2.5} />
      <span>
        {pending
          ? `You’re offline. ${pending} change${pending === 1 ? '' : 's'} saved here will sync when you’re back.`
          : 'You’re offline. Anything you add is saved on this device.'}
      </span>
    </div>
  );
}

/** The saffron coin that adds an expense. */
function AddCoin({ size = 'md' }: { size?: 'md' | 'lg' }) {
  return (
    <span
      className={cn(
        'press grid place-items-center rounded-full border-2 border-border bg-main text-main-foreground shadow-shadow',
        size === 'lg' ? 'size-16' : 'size-12',
      )}
    >
      <Plus className={size === 'lg' ? 'size-8' : 'size-6'} strokeWidth={3} aria-hidden="true" />
    </span>
  );
}

function useMe() {
  const { user } = useAuth();
  return user ? { name: user.name, avatarUrl: user.avatarUrl, email: user.email } : null;
}

/**
 * Responsive app frame:
 *  < 640px   top bar + bottom tab bar with the Add coin in the middle
 *  640–1023  slim rail with icons and labels
 *  ≥ 1024    white sidebar with the wordmark, Add button, nav and your account at the bottom
 */
export function AppShell({ children }: { children?: ReactNode }) {
  const me = useMe();
  // Inside a group, Add goes straight to that group's new expense.
  const inGroup = useMatch('/groups/:groupId/*');
  const gid = inGroup?.params.groupId;
  const addTo = gid && gid !== 'new' ? `/groups/${gid}/expenses/new` : '/add';

  return (
    <div className="flex min-h-dvh">
      {/* Rail (tablet) / sidebar (desktop) */}
      <aside className="sticky top-0 hidden h-dvh shrink-0 flex-col border-r-2 border-border bg-secondary-background pl-safe sm:flex sm:w-24 lg:w-64">
        <div className="flex h-18 items-center justify-center border-b-2 border-border px-4 lg:justify-start">
          <Link to="/" aria-label="TTMM home" className="rounded-base">
            <span className="lg:hidden">
              <LogoMark className="size-11" />
            </span>
            <span className="hidden lg:inline-flex">
              <Logo tagline />
            </span>
          </Link>
        </div>

        <nav aria-label="Main" className="flex flex-1 flex-col gap-1.5 p-3">
          <Link
            to={addTo}
            aria-label="Add expense"
            className="mb-3 flex flex-col items-center gap-1 rounded-base lg:press lg:flex-row lg:justify-center lg:gap-2 lg:border-2 lg:border-border lg:bg-main lg:px-4 lg:py-3 lg:font-heading lg:font-bold lg:shadow-shadow"
          >
            <span className="lg:hidden">
              <AddCoin />
            </span>
            <Plus className="hidden size-5 lg:block" strokeWidth={3} aria-hidden="true" />
            <span className="text-center text-xs leading-tight font-bold lg:text-base">Add expense</span>
          </Link>

          {NAV.map(({ to, label, Icon, ...rest }) => (
            <NavLink
              key={to}
              to={to}
              end={'end' in rest}
              className={({ isActive }) =>
                cn(
                  'tap flex flex-col items-center gap-1 rounded-base border-2 px-2 py-2 text-xs font-bold transition-colors',
                  'lg:flex-row lg:gap-3 lg:px-3 lg:py-2.5 lg:font-heading lg:text-base',
                  isActive ? 'border-border bg-accent shadow-sm' : 'border-transparent hover:border-border hover:bg-background',
                )
              }
            >
              <Icon className="size-5 shrink-0" aria-hidden="true" strokeWidth={2.5} />
              {label}
            </NavLink>
          ))}

          {import.meta.env.DEV && (
            <NavLink
              to="/design"
              className="tap mt-auto flex flex-col items-center gap-1 rounded-base border-2 border-transparent px-2 py-2 text-xs font-bold text-muted hover:border-border lg:flex-row lg:gap-3 lg:text-sm"
            >
              <Palette className="size-5" aria-hidden="true" /> Style guide
            </NavLink>
          )}
        </nav>

        <div className="flex justify-center border-t-2 border-border px-2 py-1.5 lg:justify-start lg:px-3">
          <SyncBadge compact className="lg:hidden" />
          <SyncBadge className="hidden lg:inline-flex" />
        </div>
        {me && (
          <Link
            to="/me"
            className="flex items-center justify-center gap-3 border-t-2 border-border p-3 hover:bg-background lg:justify-start lg:px-4"
          >
            <UserAvatar name={me.name} url={me.avatarUrl} />
            <span className="hidden min-w-0 leading-tight lg:block">
              <span className="block truncate font-heading font-bold">{me.name}</span>
              <span className="block truncate text-xs text-muted">{me.email}</span>
            </span>
          </Link>
        )}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Phone top bar */}
        <header className="sticky top-0 z-30 border-b-2 border-border bg-secondary-background pt-safe sm:hidden">
          <div className="flex h-14 items-center justify-between px-4">
            <Link to="/" aria-label="TTMM home" className="tap inline-flex items-center rounded-base">
              <Logo size="sm" />
            </Link>
            <span className="flex items-center gap-1">
            <SyncBadge />
            {me && (
              <Link to="/me" aria-label="Your profile" className="tap grid place-items-center rounded-full">
                <UserAvatar name={me.name} url={me.avatarUrl} size="sm" />
              </Link>
            )}
            </span>
          </div>
        </header>
        <OfflineBanner />
        <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 pt-5 pb-32 sm:px-6 sm:pt-8 sm:pb-10 lg:px-10">
          {children ?? <Outlet />}
        </main>
      </div>

      {/* Bottom tab bar (phones) */}
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-40 border-t-2 border-border bg-secondary-background pb-safe sm:hidden"
      >
        <div className="grid h-16 grid-cols-5 items-center px-1">
          {[NAV[0], NAV[1], null, NAV[2], NAV[3]].map((item) =>
            item === null ? (
              <Link key="add" to={addTo} aria-label="Add expense" className="-mt-7 flex justify-center">
                <AddCoin size="lg" />
              </Link>
            ) : (
              <NavLink
                key={item.to}
                to={item.to}
                end={'end' in item}
                className="tap group flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold"
              >
                {({ isActive }) => (
                  <>
                    <span
                      className={cn(
                        'grid h-7 w-12 place-items-center rounded-full border-2 transition-colors',
                        isActive ? 'border-border bg-accent' : 'border-transparent',
                      )}
                    >
                      <item.Icon className="size-5" aria-hidden="true" strokeWidth={2.5} />
                    </span>
                    {item.label}
                  </>
                )}
              </NavLink>
            ),
          )}
        </div>
      </nav>
    </div>
  );
}
