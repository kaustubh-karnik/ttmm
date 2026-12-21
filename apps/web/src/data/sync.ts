import { uuidv7, type schemas } from '@ttmm/domain';
import { api, apiPost, NetworkError } from '@/lib/api';
import { sendPhotoQueue } from './photos';
import { clearLocalData, db, getMeta, setMeta, type OutboxOp } from './db';

/**
 * Keeps the device and the server in step:
 *  1. push: send queued changes (outbox), oldest first, in batches
 *  2. pull: fetch everything changed since our cursor, in pages
 *  3. listen: a live event stream says when someone else changed something
 * Runs on start, after every local change (debounced), when the network comes back,
 * when the app is reopened, on live events, and every minute as a fallback.
 */

export type SyncState = 'idle' | 'syncing' | 'offline' | 'error';
export interface SyncStatus {
  state: SyncState;
  lastSyncedAt: string | null;
  lastError: string | null;
  live: boolean;
}

const PUSH_BATCH = 200;
const MAX_PROBLEMS = 50;

class SyncEngine {
  private status: SyncStatus = { state: 'idle', lastSyncedAt: null, lastError: null, live: false };
  private listeners = new Set<() => void>();
  private userId: string | null = null;
  private running: Promise<void> | null = null;
  private again = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private interval: ReturnType<typeof setInterval> | undefined;
  private source: EventSource | null = null;
  private retryMs = 2000;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  /** Bumped on every start/stop so a stale async start gives up. */
  private gen = 0;

  // ── status for React (useSyncExternalStore) ──
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getStatus = () => this.status;
  private set(patch: Partial<SyncStatus>) {
    this.status = { ...this.status, ...patch };
    for (const fn of this.listeners) fn();
  }

  // ── lifecycle ──
  start(userId: string) {
    if (this.userId === userId) return;
    this.stop();
    this.userId = userId;
    const gen = ++this.gen;
    void (async () => {
      // A different account signed in on this device: start from a clean slate.
      const owner = await getMeta<string | null>('userId', null);
      if (gen !== this.gen) return;
      if (owner && owner !== userId) await clearLocalData();
      await setMeta('userId', userId);
      if (gen !== this.gen) return;
      addEventListener('online', this.onOnline);
      addEventListener('offline', this.onOffline);
      document.addEventListener('visibilitychange', this.onVisible);
      this.interval = setInterval(() => this.schedule(0), 60_000);
      if (!navigator.onLine) this.set({ state: 'offline' });
      this.schedule(0);
      this.connect();
    })();
  }

  stop() {
    this.gen++;
    this.userId = null;
    removeEventListener('online', this.onOnline);
    removeEventListener('offline', this.onOffline);
    document.removeEventListener('visibilitychange', this.onVisible);
    clearInterval(this.interval);
    clearTimeout(this.timer);
    clearTimeout(this.retryTimer);
    this.source?.close();
    this.source = null;
    this.set({ live: false });
  }

  /** Sign-out: forget everything on this device. */
  async reset() {
    this.stop();
    await this.running?.catch(() => undefined);
    await clearLocalData();
    this.set({ state: 'idle', lastSyncedAt: null, lastError: null });
  }

  /** Ask for a sync soon (debounced so a burst of edits goes in one push). */
  schedule(delayMs = 400) {
    if (!this.userId) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.syncNow(), delayMs);
  }

  /** Runs a sync; if one is already running, runs once more afterwards. */
  syncNow(): Promise<void> {
    if (!this.userId) return Promise.resolve();
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = (async () => {
      do {
        this.again = false;
        // Tabs share this device's data: one tab syncs at a time, so a change is sent once.
        if (navigator.locks) await navigator.locks.request('ttmm-sync', () => this.cycle());
        else await this.cycle();
      } while (this.again && this.userId);
    })().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private onOnline = () => {
    this.set({ state: 'idle' });
    this.schedule(0);
    this.connect();
  };
  private onOffline = () => {
    // Drop the live stream; it's reopened when the network returns.
    clearTimeout(this.retryTimer);
    this.source?.close();
    this.source = null;
    this.set({ state: 'offline', live: false });
  };
  private onVisible = () => {
    if (document.visibilityState === 'visible') {
      this.schedule(0);
      if (!this.source) this.connect();
    }
  };

  private async cycle() {
    if (!navigator.onLine) {
      this.set({ state: 'offline' });
      return;
    }
    this.set({ state: 'syncing' });
    try {
      await this.push();
      // After the push, so each expense is on the server before its photos.
      await sendPhotoQueue();
      await this.pull();
      this.set({ state: 'idle', lastSyncedAt: new Date().toISOString(), lastError: null });
    } catch (e) {
      if (e instanceof NetworkError) this.set({ state: 'offline' });
      else this.set({ state: 'error', lastError: e instanceof Error ? e.message : String(e) });
    }
  }

  // ── push ──
  private async push() {
    for (;;) {
      const batch = await db.outbox.orderBy('seq').limit(PUSH_BATCH).toArray();
      if (!batch.length) return;
      const sent = new Map(batch.map((op) => [op.opId, op]));
      const res = await apiPost<schemas.PushResult>('/api/sync/push', {
        ops: batch.map(({ opId, entity, kind, baseVersion, row }) => ({ opId, entity, kind, baseVersion, row })),
      });
      await this.applyPushResult(sent, res);
      if (batch.length < PUSH_BATCH) return;
    }
  }

  private async applyPushResult(sent: Map<string, OutboxOp>, res: schemas.PushResult) {
    let refetch = false;
    await db.transaction('rw', [...db.entityTables, db.outbox, db.problems], async () => {
      for (const a of res.applied) {
        const op = sent.get(a.opId)!;
        const now = await db.outbox.get(op.seq!);
        if (now && now.rev === op.rev) await db.outbox.delete(op.seq!);
        // Edited again while this push was in flight: keep the newer edit, based on the new version.
        else if (now) await db.outbox.update(op.seq!, { baseVersion: a.version, opId: uuidv7() });
        if (a.version > 0) await db.entity(op.entity).update(op.rowId, { version: a.version, seq: a.seq });
      }
      for (const c of res.conflicts) {
        const op = sent.get(c.opId)!;
        await db.outbox.delete(op.seq!);
        await db.entity(op.entity).put(c.row as never);
      }
      for (const r of res.rejected) {
        const op = sent.get(r.opId)!;
        await db.outbox.delete(op.seq!);
        await db.problems.add({ at: new Date().toISOString(), entity: op.entity, rowId: op.rowId, reason: r.reason, kind: 'rejected' });
        // A new row the server never accepted shouldn't linger; an edit is undone by re-fetching.
        if (op.baseVersion === 0) await db.entity(op.entity).delete(op.rowId);
        else refetch = true;
      }
      for (const w of res.warnings ?? []) {
        await db.problems.add({ at: new Date().toISOString(), entity: 'expenses', rowId: w.expenseId, reason: w.reason, kind: 'warning' });
      }
      const n = await db.problems.count();
      if (n > MAX_PROBLEMS) {
        const old = await db.problems.orderBy('id').limit(n - MAX_PROBLEMS).primaryKeys();
        await db.problems.bulkDelete(old);
      }
    });
    if (refetch) await setMeta('cursor', 0);
  }

  // ── pull ──
  private async pull() {
    for (;;) {
      const cursor = await getMeta<number>('cursor', 0);
      const res = await api<schemas.PullResponse>(`/api/sync/pull?cursor=${cursor}`);
      await db.transaction('rw', [...db.entityTables, db.outbox, db.meta, db.photo_queue], async () => {
        const pending = new Set((await db.outbox.toArray()).map((o) => o.rowId));
        for (const p of await db.photo_queue.toArray()) pending.add(p.photoId);
        for (const { entity, row } of res.changes) {
          // A row with an unsent local change keeps the local version until it's pushed.
          if (pending.has(row.id as string)) continue;
          await db.entity(entity).put(row as never);
        }
        for (const groupId of res.revokedGroupIds ?? []) {
          for (const t of db.entityTables) await t.where(t === db.entity('groups') ? 'id' : 'groupId').equals(groupId).delete();
          await db.outbox.filter((o) => o.row.groupId === groupId).delete();
          await db.photo_queue.where('groupId').equals(groupId).delete();
        }
        await setMeta('cursor', res.cursor);
      });
      if (!res.hasMore) return;
    }
  }

  // ── live events ──
  private connect() {
    if (!this.userId || this.source || !navigator.onLine || typeof EventSource === 'undefined') return;
    const es = new EventSource('/api/sync/events', { withCredentials: true });
    this.source = es;
    es.addEventListener('ready', () => {
      this.retryMs = 2000;
      this.set({ live: true });
    });
    es.addEventListener('changed', () => this.schedule(0));
    es.onerror = () => {
      // Closed, offline, or the 15-minute session expired: sync (which refreshes the session), then reconnect.
      es.close();
      if (this.source === es) this.source = null;
      this.set({ live: false });
      clearTimeout(this.retryTimer);
      this.retryTimer = setTimeout(() => {
        void this.syncNow().then(() => this.connect());
      }, this.retryMs);
      this.retryMs = Math.min(this.retryMs * 2, 60_000);
    };
  }
}

export const syncEngine = new SyncEngine();
