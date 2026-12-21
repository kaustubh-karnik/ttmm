import { parseReceiptText, type ParsedReceipt } from '@ttmm/domain';
import { Camera, Loader2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';

/**
 * Read a receipt photo on this device (Tesseract, in a web worker) and turn it into items.
 * The text is read on the device; you review every item before saving. The photo itself is
 * offered to the editor as a bill photo, which you can remove before saving. The reader itself is downloaded once (about 10 MB) and cached.
 */

type State = { phase: 'idle' } | { phase: 'working'; label: string; progress: number } | { phase: 'done' | 'error'; message: string };

/** Shrink and grey the photo: faster to read, and usually more accurate. */
async function prepare(file: File): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.filter = 'grayscale(1) contrast(1.4)';
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas;
}

export function ReceiptScan({ onResult }: { onResult: (r: ParsedReceipt, photo: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<State>({ phase: 'idle' });

  const read = async (file: File) => {
    setState({ phase: 'working', label: 'Getting the reader ready', progress: 0 });
    let worker: Awaited<ReturnType<typeof import('tesseract.js')['createWorker']>> | undefined;
    try {
      const [{ createWorker }, canvas] = await Promise.all([import('tesseract.js'), prepare(file)]);
      worker = await createWorker('eng', 1, {
        logger: (m: { status: string; progress: number }) => {
          if (m.status === 'recognizing text') setState({ phase: 'working', label: 'Reading the receipt', progress: m.progress });
          else setState({ phase: 'working', label: 'Getting the reader ready', progress: m.progress });
        },
      });
      const { data } = await worker.recognize(canvas);
      canvas.width = canvas.height = 0; // let the image go
      const parsed = parseReceiptText(data.text);
      if (parsed.items.length === 0) {
        setState({ phase: 'error', message: 'Couldn’t find any items. Try a sharper, straight-on photo, or type them in.' });
        return;
      }
      onResult(parsed, file);
      const extras = [parsed.chargesMinor && 'tax', parsed.discountMinor && 'a discount', parsed.totalMinor && 'the total'].filter(Boolean);
      setState({
        phase: 'done',
        message: `Found ${parsed.items.length} item${parsed.items.length === 1 ? '' : 's'}${extras.length ? `, ${extras.length > 1 ? `${extras.slice(0, -1).join(', ')} and ${extras.at(-1)}` : extras[0]}` : ''}. Check them and pick who had what. The photo is added to the bill below.`,
      });
    } catch {
      setState({
        phase: 'error',
        message: navigator.onLine
          ? 'Couldn’t read that photo. Try again, or type the items in.'
          : 'Scanning needs the internet the first time, to download the reader. After that it works offline.',
      });
    } finally {
      await worker?.terminate();
    }
  };

  const working = state.phase === 'working';
  return (
    <div className="flex w-full flex-col gap-1.5 sm:w-auto sm:items-end">
      <input
        ref={input}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void read(f);
        }}
      />
      <Button type="button" variant="accent" className="w-full sm:w-auto" onClick={() => input.current?.click()} disabled={working}>
        {working ? <Loader2 className="motion-safe:animate-spin" aria-hidden="true" /> : <Camera aria-hidden="true" />}
        {working ? `${state.label}… ${Math.round(state.progress * 100)}%` : 'Scan receipt'}
      </Button>
      <p className="text-sm text-muted sm:max-w-[30ch] sm:text-right sm:text-xs" aria-live="polite">
        {state.phase === 'done' || state.phase === 'error' ? state.message : 'Read on your phone. The photo is added to this bill’s photos.'}
      </p>
    </div>
  );
}
