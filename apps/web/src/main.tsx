import { StrictMode, type ComponentType } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { AuthProvider } from '@/auth/AuthProvider';
import { RequireAuth } from '@/auth/RequireAuth';
import { AppShell } from '@/components/AppShell';
import { UpdatePrompt } from '@/components/UpdatePrompt';
import { HomePage } from '@/routes/Home';
import { GroupExpenses } from '@/routes/groups/GroupExpenses';
import { GroupLayout } from '@/routes/groups/GroupLayout';
import { SignInPage } from '@/routes/SignIn';
import './index.css';
import '@/lib/install';

/**
 * Pages load on first visit, so the first screen appears sooner. The service worker precaches
 * every chunk, so they still open offline.
 */
function page<K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) {
  return async () => ({ Component: (await load())[name] });
}

const router = createBrowserRouter([
  // Public pages
  { path: '/pay', lazy: page(() => import('@/pay/PayPage'), 'PayPage') },
  { path: '/signin', element: <SignInPage /> },
  { path: '/design', element: <AppShell />, children: [{ index: true, lazy: page(() => import('@/design/DesignPage'), 'DesignPage') }] },
  // Signed-in app
  {
    element: (
      <RequireAuth>
        <AppShell />
      </RequireAuth>
    ),
    children: [
      { index: true, element: <HomePage /> },
      { path: 'groups', lazy: page(() => import('@/routes/groups/GroupsPage'), 'GroupsPage') },
      { path: 'groups/new', lazy: page(() => import('@/routes/groups/GroupForm'), 'GroupForm') },
      {
        path: 'groups/:groupId',
        element: <GroupLayout />,
        children: [
          { index: true, element: <GroupExpenses /> },
          { path: 'balances', lazy: page(() => import('@/routes/groups/GroupBalances'), 'GroupBalances') },
          { path: 'people', lazy: page(() => import('@/routes/groups/GroupPeople'), 'GroupPeople') },
          { path: 'settings', lazy: page(() => import('@/routes/groups/GroupSettings'), 'GroupSettings') },
          { path: 'expenses/new', lazy: page(() => import('@/routes/groups/ExpenseEditor'), 'ExpenseEditorPage') },
          { path: 'expenses/:expenseId', lazy: page(() => import('@/routes/groups/ExpenseDetail'), 'ExpenseDetail') },
          { path: 'expenses/:expenseId/edit', lazy: page(() => import('@/routes/groups/ExpenseEditor'), 'ExpenseEditorPage') },
        ],
      },
      { path: 'join/:code', lazy: page(() => import('@/routes/JoinPage'), 'JoinPage') },
      { path: 'add', lazy: page(() => import('@/routes/AddPage'), 'AddPage') },
      { path: 'activity', lazy: page(() => import('@/routes/ActivityPage'), 'ActivityPage') },
      { path: 'me', lazy: page(() => import('@/routes/Me'), 'MePage') },
      { path: 'sync', lazy: page(() => import('@/routes/SyncPage'), 'SyncPage') },
    ],
  },
]);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <RouterProvider router={router} />
      <UpdatePrompt />
    </AuthProvider>
  </StrictMode>,
);
