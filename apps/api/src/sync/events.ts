/**
 * Live "something changed" signals for open apps (Server-Sent Events).
 * In-process: fine for one container. For several instances behind a load balancer,
 * swap this for Postgres LISTEN/NOTIFY with the same interface.
 */
type Listener = (groupIds: string[]) => void;

export class EventHub {
  private listeners = new Map<string, Set<Listener>>();

  subscribe(userId: string, fn: Listener): () => void {
    let set = this.listeners.get(userId);
    if (!set) this.listeners.set(userId, (set = new Set()));
    set.add(fn);
    return () => {
      set.delete(fn);
      if (set.size === 0) this.listeners.delete(userId);
    };
  }

  notify(userIds: string[], groupIds: string[]) {
    for (const u of userIds) for (const fn of this.listeners.get(u) ?? []) fn(groupIds);
  }

  get connectionCount() {
    let n = 0;
    for (const s of this.listeners.values()) n += s.size;
    return n;
  }
}
