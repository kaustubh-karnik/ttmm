import { formatMoney, upiIntentUrl, type UpiPayment } from '@ttmm/domain';
import { Check, Copy, Smartphone } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { Button, buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** True on phones and tablets, where a upi:// link opens a UPI app and scanning your own screen is impossible. */
export const isTouchDevice = () => typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;

/**
 * The three ways to pay someone by UPI, in the order that suits the device:
 * open a UPI app (phones), scan a QR code (computers), or copy the UPI ID (always works).
 */
export function UpiPay({ payment, onOpened }: { payment: UpiPayment; onOpened?: () => void }) {
  const intent = upiIntentUrl(payment);
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const touch = isTouchDevice();
  const payee = payment.pn || payment.pa;

  useEffect(() => {
    let live = true;
    QRCode.toDataURL(intent, { margin: 1, width: 640, errorCorrectionLevel: 'M' }).then(
      (url) => live && setQr(url),
      () => live && setQr(null),
    );
    return () => {
      live = false;
    };
  }, [intent]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(payment.pa);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked: the ID is on screen to copy by hand */
    }
  };

  const appButton = (
    <a href={intent} onClick={onOpened} className={cn(buttonVariants({ size: 'lg', variant: touch ? 'default' : 'neutral' }), 'w-full text-lg')}>
      <Smartphone aria-hidden="true" /> Pay with a UPI app
    </a>
  );

  const qrBlock = (
    <div className="flex flex-col items-center gap-2">
      {qr ? (
        <img src={qr} alt={`UPI QR code to pay ${formatMoney(payment.amountMinor)} to ${payee}`} className="aspect-square w-full max-w-52 rounded-base border-2 border-border bg-white" />
      ) : (
        <div className="aspect-square w-full max-w-52 animate-pulse rounded-base border-2 border-border bg-settled" />
      )}
      <p className="text-center text-sm text-muted">{touch ? 'Or show this to someone with a phone to scan.' : 'Scan this with your phone’s UPI app.'}</p>
    </div>
  );

  return (
    <div className="flex flex-col gap-5">
      {touch ? (
        <>
          {appButton}
          {qrBlock}
        </>
      ) : (
        <>
          {qrBlock}
          {appButton}
        </>
      )}
      <div className="perforation" />
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-muted">UPI ID</p>
          <p className="font-heading text-lg font-bold break-all">{payment.pa}</p>
        </div>
        <Button variant="neutral" size="sm" onClick={copy} type="button">
          {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
      <p className="text-sm text-muted">If your UPI app won’t open the payment, scan the QR or pay to the UPI ID directly.</p>
    </div>
  );
}
