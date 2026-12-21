import { schemas } from '@ttmm/domain';
import { CloudOff, ImageOff, ImagePlus, Loader2, X } from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { ExpensePhotoLocal } from '@/data/db';
import { preparePhoto, usePhotoUrl, type PreparedPhoto } from '@/data/photos';
import { cn } from '@/lib/utils';

const { PHOTO_LIMITS } = schemas;

/** A photo just picked in the editor, not saved yet. */
export interface NewPhoto {
  key: string;
  photo: PreparedPhoto;
  url: string;
}

const thumbBox = 'relative block aspect-[3/4] w-24 shrink-0 overflow-hidden rounded-base border-2 border-border bg-secondary-background sm:w-28';

/** A saved photo's thumbnail. Opens full size when tapped. */
export function PhotoThumb({ photo, label, onOpen, pending }: { photo: ExpensePhotoLocal; label: string; onOpen?: () => void; pending?: boolean }) {
  const url = usePhotoUrl(photo.id);
  const body =
    url === null ? (
      <span className="grid size-full place-items-center">
        <Loader2 className="size-5 animate-spin text-muted" aria-hidden="true" />
      </span>
    ) : url === 'error' ? (
      <span className="grid size-full place-items-center p-2 text-center text-xs text-muted">
        <ImageOff className="mx-auto size-5" aria-hidden="true" />
        Opens when you’re online
      </span>
    ) : (
      <img src={url} alt={label} className="size-full object-cover" loading="lazy" />
    );
  return onOpen && url !== 'error' ? (
    <button type="button" onClick={onOpen} className={cn(thumbBox, 'cursor-zoom-in')} aria-label={`Open ${label}`}>
      {body}
      {pending && <PendingBadge />}
    </button>
  ) : (
    <span className={thumbBox}>
      {body}
      {pending && <PendingBadge />}
    </span>
  );
}

function PendingBadge() {
  return (
    <span className="absolute bottom-1 left-1 flex items-center gap-1 rounded-full border-2 border-border bg-secondary-background px-1.5 py-0.5 text-[11px] font-semibold" title="Uploads when you’re online">
      <CloudOff className="size-3" aria-hidden="true" /> Not uploaded
    </span>
  );
}

/** Full-size view of one photo. */
export function PhotoViewer({ photo, label, onClose }: { photo: ExpensePhotoLocal; label: string; onClose: () => void }) {
  const url = usePhotoUrl(photo.id);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[94dvh] max-w-[min(94vw,56rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-xl">{label}</DialogTitle>
          <DialogDescription className="sr-only">Full-size photo of the bill</DialogDescription>
        </DialogHeader>
        {url && url !== 'error' ? (
          <img src={url} alt={label} width={photo.width} height={photo.height} className="h-auto w-full rounded-base border-2 border-border" />
        ) : (
          <p className="text-muted">{url === 'error' ? 'This photo opens when you’re online.' : 'Loading…'}</p>
        )}
      </DialogContent>
    </Dialog>
  );
}

/**
 * The editor's "Photos of the bill" section: saved photos (with remove) and newly picked ones.
 * Photos are shrunk on the device before they're kept; nothing uploads until you save.
 */
export function PhotoPicker({
  saved,
  added,
  onAdd,
  onRemoveSaved,
  onRemoveAdded,
}: {
  saved: ExpensePhotoLocal[];
  added: NewPhoto[];
  onAdd: (photos: NewPhoto[]) => void;
  onRemoveSaved: (photo: ExpensePhotoLocal) => void;
  onRemoveAdded: (key: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const room = PHOTO_LIMITS.perExpense - saved.length - added.length;

  const pick = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])];
    e.target.value = '';
    if (!files.length) return;
    setError(null);
    setBusy(true);
    try {
      const take = files.slice(0, Math.max(0, room));
      const ready = await Promise.all(take.map(async (f) => toNewPhoto(await preparePhoto(f))));
      onAdd(ready);
      if (files.length > take.length) setError(`An expense can have ${PHOTO_LIMITS.perExpense} photos, so only the first ${take.length} were added.`);
    } catch {
      setError('That file couldn’t be read as a photo. Try a JPEG or PNG.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-heading text-base font-bold">Photos of the bill (optional)</span>
        <span className="text-sm text-muted">
          {saved.length + added.length} of {PHOTO_LIMITS.perExpense}
        </span>
      </div>
      {(saved.length > 0 || added.length > 0) && (
        <ul className="flex flex-wrap gap-3">
          {saved.map((p, i) => (
            <li key={p.id} className="relative">
              <PhotoThumb photo={p} label={`Bill photo ${i + 1}`} pending={p.version === 0} />
              <RemoveButton label={`Remove bill photo ${i + 1}`} onClick={() => onRemoveSaved(p)} />
            </li>
          ))}
          {added.map((p, i) => (
            <li key={p.key} className="relative">
              <span className={thumbBox}>
                <img src={p.url} alt={`New photo ${i + 1}`} className="size-full object-cover" />
              </span>
              <RemoveButton label={`Remove new photo ${i + 1}`} onClick={() => onRemoveAdded(p.key)} />
            </li>
          ))}
        </ul>
      )}
      <input ref={input} type="file" accept="image/*" multiple className="sr-only" tabIndex={-1} aria-hidden="true" onChange={pick} />
      {room > 0 && (
        <Button type="button" variant="neutral" className="self-start max-sm:w-full" onClick={() => input.current?.click()} disabled={busy}>
          {busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : <ImagePlus aria-hidden="true" />}
          {busy ? 'Getting it ready…' : 'Add a photo'}
        </Button>
      )}
      {error && (
        <p role="alert" className="text-sm font-semibold text-[#B42318]">
          {error}
        </p>
      )}
      <p className="text-sm text-muted">Everyone in the group can see them. Location and camera details are removed before they’re saved.</p>
    </div>
  );
}

export function toNewPhoto(photo: PreparedPhoto): NewPhoto {
  return { key: crypto.randomUUID(), photo, url: URL.createObjectURL(photo.blob) };
}

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="absolute -top-2 -right-2 grid size-8 place-items-center rounded-full after:absolute after:-inset-1.5 after:content-[''] border-2 border-border bg-secondary-background shadow-sm hover:bg-[#FFE4E4]"
    >
      <X className="size-4" strokeWidth={3} aria-hidden="true" />
    </button>
  );
}
