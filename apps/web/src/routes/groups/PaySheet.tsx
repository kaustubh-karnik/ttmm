import { formatMoney, isValidUpiId, personTotalText, type Debt } from '@ttmm/domain';
import { Check, MessageCircle } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useAuth } from '@/auth/AuthProvider';
import { Amount } from '@/components/Money';
import { UpiPay } from '@/components/UpiPay';
import { Field } from '@/components/kit';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { recordPayment, setMemberUpi, type GroupModel } from '@/data/group';
import { todayIso } from '@/lib/dates';
import { openWhatsApp, shareContext } from '@/lib/share';

/**
 * "Pay ₹435 to Rohan": pay in a UPI app (TTMM never touches the money), then mark it as paid.
 * Without the payee's UPI ID: type it in for someone who hasn't joined, or ask them on WhatsApp.
 */
export function PaySheet({ m, debt, onClose, onPaidAnotherWay }: { m: GroupModel; debt: Debt; onClose: () => void; onPaidAnotherWay: () => void }) {
  const { user } = useAuth();
  const payee = m.memberById.get(debt.to)!;
  const [opened, setOpened] = useState(false);
  const [done, setDone] = useState(false);

  const markPaid = async () => {
    if (!user) return;
    await recordPayment(m, user.id, { from: debt.from, to: debt.to, amountMinor: debt.amountMinor, method: 'upi', date: todayIso() });
    setDone(true);
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-2xl">Pay {payee.displayName}</DialogTitle>
          <DialogDescription>
            <Amount minor={debt.amountMinor} className="block text-4xl text-foreground" />
            <span className="mt-1 block">for {m.group.name}</span>
          </DialogDescription>
        </DialogHeader>

        {done ? (
          <div className="flex flex-col items-start gap-4" role="status">
            <p className="flex items-center gap-2 text-lg font-semibold">
              <span className="grid size-8 place-items-center rounded-full border-2 border-border bg-owed">
                <Check className="size-4" strokeWidth={3} aria-hidden="true" />
              </span>
              Marked as paid. {payee.displayName} will see it in the group.
            </p>
            <Button onClick={onClose}>Done</Button>
          </div>
        ) : payee.upiId ? (
          <>
            <UpiPay
              payment={{ pa: payee.upiId, pn: payee.displayName, amountMinor: debt.amountMinor, note: `TTMM ${m.group.name}` }}
              onOpened={() => setOpened(true)}
            />
            <div className="flex flex-col gap-2 rounded-base border-2 border-border bg-[#FFF6DA] p-4">
              <p className="font-semibold">{opened ? 'Did the payment go through?' : 'Paid already?'}</p>
              <p className="text-sm text-muted">TTMM can’t see your UPI app, so tell it once the money has gone.</p>
              <div className="mt-1 flex flex-wrap gap-2 max-sm:*:grow">
                <Button onClick={markPaid}>
                  <Check aria-hidden="true" /> I’ve paid {formatMoney(debt.amountMinor)}
                </Button>
                <Button variant="ghost" onClick={onPaidAnotherWay}>
                  Paid a different amount or in cash
                </Button>
              </div>
            </div>
          </>
        ) : (
          <NoUpi m={m} debt={debt} onPaidAnotherWay={onPaidAnotherWay} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function NoUpi({ m, debt, onPaidAnotherWay }: { m: GroupModel; debt: Debt; onPaidAnotherWay: () => void }) {
  const payee = m.memberById.get(debt.to)!;
  const [upi, setUpi] = useState('');
  const [error, setError] = useState<string | null>(null);
  const joined = !!payee.userId;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!isValidUpiId(upi)) return setError('That doesn’t look like a UPI ID. It looks like name@bank, for example rohan@okaxis.');
    await setMemberUpi(payee, upi);
  };

  const ask = () =>
    openWhatsApp(
      `Hey ${payee.displayName}, I owe you ${formatMoney(debt.amountMinor)} for ${m.group.name}. ` +
        `Add your UPI ID in TTMM (Me → UPI ID) so I can pay you, or send it here.`,
    );

  return (
    <div className="flex flex-col gap-5">
      <p>{payee.displayName} hasn’t added a UPI ID yet, so there’s nothing to pay to.</p>
      {joined ? (
        <Button variant="neutral" onClick={ask} className="self-start max-sm:w-full">
          <MessageCircle aria-hidden="true" /> Ask on WhatsApp
        </Button>
      ) : (
        <form onSubmit={save} className="flex flex-col gap-2">
          <Field label={`${payee.displayName}’s UPI ID`} htmlFor="payee-upi" error={error} hint="Everyone in the group can pay to it. It’s replaced by their own once they join.">
            <div className="flex gap-2">
              <Input
                id="payee-upi"
                value={upi}
                onChange={(e) => {
                  setUpi(e.target.value);
                  setError(null);
                }}
                placeholder="name@bank"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
              />
              <Button type="submit" variant="neutral" disabled={!upi.trim()}>
                Save
              </Button>
            </div>
          </Field>
        </form>
      )}
      <Button variant="ghost" onClick={onPaidAnotherWay} className="self-start">
        Paid in cash or some other way
      </Button>
    </div>
  );
}

/** "Rohan, you owe me ₹435" on WhatsApp, with a pay link when I've set my UPI ID. */
export function remindOnWhatsApp(m: GroupModel, debt: Debt) {
  const ctx = shareContext(m);
  const greeting = `Hi ${m.memberById.get(debt.from)?.displayName ?? ''}! A quick reminder from TTMM 👋\n\n`;
  openWhatsApp(greeting + personTotalText(ctx, debt.from, [debt]));
}
