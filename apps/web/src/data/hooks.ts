import { useLiveQuery } from 'dexie-react-hooks';
import { useSyncExternalStore } from 'react';
import { db } from './db';
import { syncEngine } from './sync';

export { useLiveQuery };

/** Sync engine status (syncing, offline, error, live connection). */
export function useSyncStatus() {
  return useSyncExternalStore(syncEngine.subscribe, syncEngine.getStatus);
}

/** Number of changes saved on this device that haven't reached the server yet. */
export function usePendingCount() {
  return useLiveQuery(async () => (await db.outbox.count()) + (await db.photo_queue.count()), [], 0);
}

/** Your groups, newest first (deleted ones hidden). */
export function useGroups() {
  return useLiveQuery(
    async () => {
      const groups = await db.groups.filter((g) => !g.deleted).toArray();
      const members = await db.group_members.filter((m) => !m.deleted).toArray();
      return groups
        .map((g) => ({ ...g, memberCount: members.filter((m) => m.groupId === g.id && m.status !== 'left').length }))
        .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
    },
    [],
    undefined,
  );
}
