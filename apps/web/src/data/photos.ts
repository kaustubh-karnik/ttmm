import { schemas, uuidv7 } from '@ttmm/domain';
import { useEffect, useState } from 'react';
import { ApiError, api, apiBlob, NetworkError } from '@/lib/api';
import { db, type ExpensePhotoLocal } from './db';
import { useLiveQuery } from './hooks';
import { syncEngine } from './sync';

const { PHOTO_LIMITS } = schemas;
const MAX_SIDE = 1600;

/** A photo ready to attach: re-encoded on the device, which also drops its location and camera data. */
export interface PreparedPhoto {
  blob: Blob;
  mime: (typeof schemas.photoMimeTypes)[number];
  width: number;
  height: number;
}

const toBlob = (canvas: HTMLCanvasElement, type: string, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

/**
 * Shrinks a camera photo to at most 1600 px and WebP (JPEG where the browser can't make WebP),
 * usually 150–400 KB. Re-drawing it removes EXIF data such as GPS position.
 */
export async function preparePhoto(file: Blob): Promise<PreparedPhoto> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff'; // transparent PNGs become white, not black, as JPEG
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  for (const quality of [0.8, 0.65, 0.5]) {
    // Safari can't encode WebP and quietly returns PNG instead, so check what came back.
    let blob = await toBlob(canvas, 'image/webp', quality);
    if (!blob || blob.type !== 'image/webp') blob = await toBlob(canvas, 'image/jpeg', quality);
    if (blob && blob.size <= PHOTO_LIMITS.maxBytes) return { blob, mime: blob.type as PreparedPhoto['mime'], width, height };
  }
  throw new Error('That photo is too large even after shrinking it');
}

/** The photos on an expense (newest last), including ones still waiting to upload. */
export function useExpensePhotos(expenseId: string | undefined) {
  return useLiveQuery(
    async () =>
      expenseId
        ? (await db.expense_photos.where('expenseId').equals(expenseId).toArray())
            .filter((p) => !p.deleted)
            .sort((a, b) => (a.id < b.id ? -1 : 1))
        : [],
    [expenseId],
    [] as ExpensePhotoLocal[],
  );
}

/** Attach photos to an expense: shown at once, uploaded when the device is online. */
export async function addPhotos(expense: { id: string; groupId: string }, photos: PreparedPhoto[], userId: string) {
  if (!photos.length) return;
  const now = new Date().toISOString();
  await db.transaction('rw', [db.expense_photos, db.photo_queue], async () => {
    for (const p of photos) {
      const id = uuidv7();
      await db.expense_photos.add({
        id,
        groupId: expense.groupId,
        expenseId: expense.id,
        mime: p.mime,
        bytes: p.blob.size,
        width: p.width,
        height: p.height,
        createdBy: userId,
        version: 0,
        deleted: false,
        createdAt: now,
        updatedAt: now,
      });
      await db.photo_queue.add({ photoId: id, kind: 'upload', groupId: expense.groupId, expenseId: expense.id, blob: p.blob, width: p.width, height: p.height, queuedAt: now });
    }
  });
  syncEngine.schedule();
}

/** Remove a photo for everyone. One that never left this device is simply dropped. */
export async function removePhoto(photo: ExpensePhotoLocal) {
  await db.transaction('rw', [db.expense_photos, db.photo_queue], async () => {
    const queued = await db.photo_queue.where('photoId').equals(photo.id).first();
    if (queued?.kind === 'upload') {
      await db.photo_queue.delete(queued.seq!);
      await db.expense_photos.delete(photo.id);
      return;
    }
    await db.expense_photos.update(photo.id, { deleted: true });
    if (!queued) {
      await db.photo_queue.add({ photoId: photo.id, kind: 'delete', groupId: photo.groupId, expenseId: photo.expenseId, queuedAt: new Date().toISOString() });
    }
  });
  syncEngine.schedule();
}

/**
 * Sends waiting photo uploads and removals, oldest first. Called by the sync engine after it has
 * pushed rows, so an expense reaches the server before its photos. Throws NetworkError when offline.
 */
export async function sendPhotoQueue() {
  for (;;) {
    const op = await db.photo_queue.orderBy('seq').first();
    if (!op) return;
    try {
      if (op.kind === 'upload') {
        await api(`/api/photos/${op.photoId}?groupId=${op.groupId}&expenseId=${op.expenseId}`, {
          method: 'PUT',
          body: op.blob,
          headers: { 'Content-Type': op.blob!.type, 'X-Photo-Width': String(op.width), 'X-Photo-Height': String(op.height) },
        });
      } else {
        await api(`/api/photos/${op.photoId}`, { method: 'DELETE' });
      }
      await db.photo_queue.delete(op.seq!);
    } catch (e) {
      if (e instanceof NetworkError) throw e;
      if (e instanceof ApiError && (e.status === 401 || e.status >= 500 || e.message === 'expense_not_synced')) {
        return; // try again on the next sync
      }
      // Refused for good (too many photos, not an image, expense or group gone): drop it and say why.
      await db.transaction('rw', [db.photo_queue, db.expense_photos, db.problems], async () => {
        await db.photo_queue.delete(op.seq!);
        if (op.kind === 'upload') await db.expense_photos.delete(op.photoId);
        if (!(e instanceof ApiError && e.status === 410)) {
          await db.problems.add({ at: new Date().toISOString(), entity: 'expense_photos', rowId: op.photoId, reason: e instanceof Error ? e.message : String(e), kind: 'rejected' });
        }
      });
    }
  }
}

// Object URLs for photos already loaded in this session, so scrolling back doesn't refetch.
const urls = new Map<string, Promise<string>>();
const MAX_URLS = 60;

function photoUrl(id: string): Promise<string> {
  let url = urls.get(id);
  if (!url) {
    url = (async () => {
      const queued = await db.photo_queue.where('photoId').equals(id).first();
      // Not uploaded yet: show it straight from this device.
      const blob = queued?.blob ?? (await apiBlob(`/api/photos/${id}`));
      return URL.createObjectURL(blob);
    })();
    url.catch(() => urls.delete(id));
    urls.set(id, url);
    if (urls.size > MAX_URLS) {
      const [oldest, p] = urls.entries().next().value as [string, Promise<string>];
      urls.delete(oldest);
      void p.then((u) => URL.revokeObjectURL(u), () => undefined);
    }
  }
  return url;
}

/** A displayable URL for a photo: null while loading; 'error' if it can't be loaded (e.g. offline, never viewed). */
export function usePhotoUrl(id: string): string | null | 'error' {
  const [url, setUrl] = useState<string | null | 'error'>(null);
  useEffect(() => {
    let live = true;
    setUrl(null);
    photoUrl(id).then(
      (u) => live && setUrl(u),
      () => live && setUrl('error'),
    );
    return () => {
      live = false;
    };
  }, [id]);
  return url;
}
