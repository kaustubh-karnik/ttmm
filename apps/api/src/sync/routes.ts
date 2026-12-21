import { schemas } from '@ttmm/domain';
import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import type { Config } from '../config';
import type { Db } from '../db/client';
import { requireAuth, type AuthEnv } from '../auth/middleware';
import type { EventHub } from './events';
import { memberUserIds, pull, push } from './service';

export interface SyncDeps {
  config: Config;
  db: Db;
  events: EventHub;
}

/** POST /push, GET /pull?cursor=N, GET /events (SSE). */
export function syncRoutes({ config, db, events }: SyncDeps) {
  const r = new Hono<AuthEnv>();
  r.use('*', requireAuth(config.JWT_SECRET));

  r.post('/push', async (c) => {
    const parsed = schemas.pushRequest.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Invalid sync request' }, 400);
    const userId = c.get('userId');
    const { touchedGroupIds, ...result } = await push(db, userId, parsed.data.ops);
    if (touchedGroupIds.length) events.notify(await memberUserIds(db, touchedGroupIds), touchedGroupIds);
    return c.json(result);
  });

  r.get('/pull', async (c) => {
    const cursor = Number(c.req.query('cursor') ?? 0);
    if (!Number.isSafeInteger(cursor) || cursor < 0) return c.json({ error: 'Invalid cursor' }, 400);
    return c.json(await pull(db, c.get('userId'), cursor));
  });

  r.get('/events', (c) => {
    const userId = c.get('userId');
    c.header('X-Accel-Buffering', 'no'); // don't let proxies buffer the stream
    return streamSSE(c, async (stream) => {
      let wake: () => void = () => {};
      const queue: string[][] = [];
      const unsubscribe = events.subscribe(userId, (groupIds) => {
        queue.push(groupIds);
        wake();
      });
      stream.onAbort(() => {
        unsubscribe();
        wake();
      });
      await stream.writeSSE({ event: 'ready', data: '{}' });
      while (!stream.aborted) {
        // Heartbeat every 25s keeps proxies and mobile networks from closing the connection.
        await new Promise<void>((resolve) => {
          wake = resolve;
          setTimeout(resolve, 25_000);
        });
        if (stream.aborted) break;
        if (queue.length) {
          const groupIds = [...new Set(queue.splice(0).flat())];
          await stream.writeSSE({ event: 'changed', data: JSON.stringify({ groupIds }) });
        } else {
          await stream.writeSSE({ event: 'ping', data: '{}' });
        }
      }
      unsubscribe();
    });
  });

  return r;
}
