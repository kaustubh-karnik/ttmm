import { formatMoney, parsePayQuery } from '@ttmm/domain';
import { useEffect, useMemo } from 'react';
import { Link, useLocation } from 'react-router';
import { Logo } from '@/components/Logo';
import { Amount } from '@/components/Money';
import { Stub } from '@/components/Stub';
import { UpiPay } from '@/components/UpiPay';

/**
 * Public page opened from WhatsApp links (no login).
 * WhatsApp doesn't make upi:// links tappable, so this page offers the button and a QR code.
 */
export function PayPage() {
  const { search } = useLocation();
  const payment = useMemo(() => parsePayQuery(search), [search]);
  useEffect(() => {
    if (payment) document.title = `Pay ${formatMoney(payment.amountMinor)} to ${payment.pn || payment.pa} · TTMM`;
  }, [payment]);

  if (!payment) {
    return (
      <Shell>
        <section className="panel p-6">
          <h1 className="text-2xl">This payment link is incomplete</h1>
          <p className="mt-2 text-muted">Part of the link is missing. Ask your friend to share it again from TTMM.</p>
        </section>
      </Shell>
    );
  }

  const payee = payment.pn || payment.pa;
  return (
    <Shell>
      <Stub aria-labelledby="pay-title">
        <div className="bg-main rounded-t-[12px] border-b-2 border-border p-5 sm:p-6">
          <h1 id="pay-title" className="text-xl">
            Pay {payee}
          </h1>
          <Amount minor={payment.amountMinor} className="mt-1 block text-5xl sm:text-6xl" />
          {payment.note && <p className="mt-2 font-semibold">{payment.note}</p>}
        </div>

        <div className="p-5 sm:p-6">
          <UpiPay payment={payment} />
        </div>
      </Stub>

      <p className="text-sm text-muted">
        TTMM never touches your money: you pay in your own UPI app. Afterwards, mark it as paid in TTMM or tell {payee}.
      </p>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 px-5 py-8 pt-safe pb-safe">
      <Link to="/" aria-label="TTMM home" className="self-start rounded-base">
        <Logo tagline />
      </Link>
      {children}
    </main>
  );
}
