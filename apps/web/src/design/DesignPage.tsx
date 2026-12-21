import {
  buildTimeline,
  computeItemizedBill,
  expenseTitle,
  formatMoney,
  netBalances,
  simplifyDebts,
  type ItemizedBill,
} from '@ttmm/domain';
import { AlertTriangle, Plus, ReceiptText, Share2, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { OfflineBanner } from '@/components/AppShell';
import { Logo, LogoMark } from '@/components/Logo';
import { SampleBill } from '@/components/SampleBill';
import { OverallStub } from '@/routes/Home';
import { Amount, BalanceChip } from '@/components/Money';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

/** Sample people for the style guide. */
const PEOPLE = [
  { id: 'k', name: 'Kaustubh', initials: 'KK', color: 'bg-main' },
  { id: 'r', name: 'Rohan', initials: 'RK', color: 'bg-info' },
  { id: 'a', name: 'Aditi', initials: 'AS', color: 'bg-owed' },
  { id: 's', name: 'Sneha', initials: 'SP', color: 'bg-chart-5' },
] as const;
const nameOf = (id: string) => PEOPLE.find((p) => p.id === id)?.name ?? id;

/**
 * /design — the living style guide for TTMM's "Bill Stub" design language (light only, see docs/design.md).
 * Every component appears here in light and dark at every breakpoint before it is
 * used in a feature screen.
 */
export function DesignPage() {
  return (
    <div className="flex flex-col gap-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-4xl sm:text-5xl">Bill Stub</h1>
          <p className="mt-2 max-w-prose text-muted">
            TTMM’s design language: quiet white panels on a lilac canvas, one saffron action per screen, and money drawn
            as torn bill stubs so it can’t be misread.
          </p>
        </div>
      </header>
      <BreakpointBadge />

      <Section title="Logo" note="The split coin: one coin cut in two. Saffron for tu tera (yours), jamun for main mera (mine).">
        <div className="flex flex-wrap items-center gap-8">
          <LogoMark className="size-24" title="TTMM logo" />
          <Logo size="lg" tagline />
          <Logo />
          <Logo size="sm" />
          <img src="/pwa-192x192.png" alt="App icon" className="size-20 rounded-[22%] border-2 border-border shadow-shadow" />
        </div>
      </Section>

      <Section title="Colour" note="Status colours always come with a label and an icon.">
        <div className="grid grid-cols-2 gap-3 xs:grid-cols-3 md:grid-cols-4 2xl:grid-cols-8">
          {[
            ['bg-background', 'Canvas', 'lilac page'],
            ['bg-secondary-background', 'Surface', 'panels'],
            ['bg-main', 'Main', 'saffron'],
            ['bg-owed', 'Owed', 'you get back'],
            ['bg-owe', 'Owe', 'you owe'],
            ['bg-accent', 'Jamun', 'tags, selected'],
            ['bg-settled', 'Settled', 'all square'],
            ['bg-info', 'Info', 'offline, tips'],
            ['bg-foreground', 'Ink', 'text, borders'],
          ].map(([cls, label, hint]) => (
            <div key={label} className="overflow-hidden rounded-base border-2 border-border bg-secondary-background shadow-shadow">
              <div className={cn('h-16 border-b-2 border-border', cls)} />
              <div className="p-2 text-sm">
                <div className="font-heading font-bold">{label}</div>
                <div className="text-xs opacity-70">{hint}</div>
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Type" note="Bricolage Grotesque for headings and money, Figtree for text. Both bundled so they work offline.">
        <Card>
          <CardContent className="flex flex-col gap-3">
            <h1 className="text-4xl sm:text-5xl">Goa Trip 🌴</h1>
            <h2 className="text-2xl sm:text-3xl">Day 3 · Hotel lunch</h2>
            <h3 className="text-xl">Who's in this expense?</h3>
            <p className="max-w-prose">
              Body text is Figtree at a fluid size: a little smaller on small phones, larger on big screens. Long amounts
              wrap instead of being cut off.
            </p>
            <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
              <Amount minor={12345650} className="text-4xl sm:text-5xl" />
              <Amount minor={45000} className="text-2xl" />
              <Amount minor={4550} className="text-base" />
            </div>
          </CardContent>
        </Card>
      </Section>

      <Section title="Buttons" note="Minimum 44px tall. Pressing pushes the button into its shadow.">
        <div className="flex flex-wrap items-center gap-3">
          <Button>Save expense</Button>
          <Button variant="neutral">Cancel</Button>
          <Button variant="accent">Settle up</Button>
          <Button variant="danger">Delete</Button>
          <Button variant="ghost">Skip</Button>
          <Button variant="noShadow">No shadow</Button>
          <Button size="lg">
            <Plus aria-hidden="true" /> Add expense
          </Button>
          <Button size="icon" aria-label="Share on WhatsApp">
            <Share2 aria-hidden="true" />
          </Button>
          <Button disabled>Disabled</Button>
        </div>
      </Section>

      <Section title="Balances">
        <div className="grid gap-4 lg:grid-cols-2">
          <OverallStub getBackMinor={447600} oweMinor={120050} />
          <Card>
            <CardContent className="flex flex-col gap-3">
              <BalanceChip netMinor={45000} labelOverride="Rohan owes you" />
              <BalanceChip netMinor={-120050} labelOverride="You owe Aditi" />
              <BalanceChip netMinor={0} />
              <div className="flex flex-wrap gap-2">
                <BalanceChip size="sm" netMinor={9900} />
                <BalanceChip size="sm" netMinor={-9900} />
              </div>
            </CardContent>
          </Card>
        </div>
      </Section>

      <Section title="Bill stub" note="The one bold element: money summaries are drawn as torn paper stubs.">
        <SampleBill className="max-w-md" />
      </Section>

      <Section title="Trip timeline" note="Expenses are grouped by trip day, with a total for each day. Each expense has its own people.">
        <TripTimelineDemo />
      </Section>

      <Section title="Mixed bill split" note="Each item has its own people; tax is split equally among everyone on the bill. Tap the chips to try it.">
        <ItemizedDemo />
      </Section>

      <Section title="Forms">
        <Card>
          <CardContent className="grid gap-5 md:grid-cols-2">
            <div className="flex flex-col gap-2">
              <Label htmlFor="d-desc">Description</Label>
              <Input id="d-desc" placeholder="Hotel lunch" />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="d-amt">Amount</Label>
              <div className="flex items-center gap-2">
                <span className="amount text-2xl" aria-hidden="true">₹</span>
                <Input id="d-amt" inputMode="decimal" placeholder="0.00" className="amount text-xl" />
              </div>
            </div>
            <div className="flex flex-col gap-2 md:col-span-2">
              <Label htmlFor="d-notes">Notes</Label>
              <Textarea id="d-notes" placeholder="Anything to remember about this bill?" />
            </div>
            <label className="tap flex items-center gap-3">
              <Checkbox defaultChecked /> <span>Simplify debts in this group</span>
            </label>
            <label className="tap flex items-center gap-3">
              <Switch defaultChecked /> <span>Remind me on WhatsApp</span>
            </label>
            <Alert className="md:col-span-2">
              <AlertTriangle aria-hidden="true" />
              <AlertTitle>Items add up to ₹1,250 but the bill says ₹1,305</AlertTitle>
              <AlertDescription>Add the missing ₹55 as an item, or check the tax.</AlertDescription>
            </Alert>
          </CardContent>
        </Card>
      </Section>

      <Section title="Tabs, sheets and dialogs" note="Editors open full screen on phones, as a side sheet on tablets and up.">
        <OverlaysDemo />
      </Section>

      <Section title="States">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="overflow-hidden rounded-base border-2 border-border shadow-shadow">
            <OfflineBanner forceOffline pending={3} />
            <div className="bg-secondary-background p-4 text-sm">The offline banner sits at the top of every screen while there's no connection.</div>
          </div>
          <Card>
            <CardContent className="flex flex-col items-center gap-3 text-center">
              <div className="grid size-20 rotate-3 place-items-center rounded-base border-2 border-border bg-main text-4xl shadow-shadow" aria-hidden="true">
                🧳
              </div>
              <h3 className="text-xl">No trips yet</h3>
              <p className="text-sm text-muted">Create a group for your next trip and add friends.</p>
              <Button>
                <Plus aria-hidden="true" /> New trip
              </Button>
            </CardContent>
          </Card>
        </div>
      </Section>
    </div>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4" aria-labelledby={`sec-${title}`}>
      <div>
        <h2 id={`sec-${title}`} className="text-2xl">
          {title}
        </h2>
        {note && <p className="text-sm text-muted">{note}</p>}
      </div>
      {children}
    </section>
  );
}

function BreakpointBadge() {
  const [w, setW] = useState(() => innerWidth);
  useEffect(() => {
    const on = () => setW(innerWidth);
    addEventListener('resize', on);
    return () => removeEventListener('resize', on);
  }, []);
  const label = w < 360 ? 'Small phone' : w < 640 ? 'Phone · bottom tabs' : w < 1024 ? 'Tablet · nav rail' : w < 1440 ? 'Laptop · sidebar' : 'Desktop · wide';
  return (
    <p className="self-start rounded-base border-2 border-border bg-info px-3 py-1 text-sm font-bold text-status-foreground">
      {w}px · {label}
    </p>
  );
}

function PersonChip({ id, on, onToggle }: { id: string; on: boolean; onToggle?: () => void }) {
  const p = PEOPLE.find((x) => x.id === id)!;
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onToggle}
      className={cn(
        'tap inline-flex items-center gap-1.5 rounded-base border-2 border-border px-2 py-1 text-sm font-bold transition-all',
        on ? cn(p.color, 'text-status-foreground shadow-shadow') : 'bg-secondary-background opacity-60',
      )}
    >
      <span aria-hidden="true" className="grid size-6 place-items-center rounded-full border-2 border-border bg-secondary-background text-[10px] text-foreground">
        {p.initials}
      </span>
      {p.name}
    </button>
  );
}

function TripTimelineDemo() {
  const expenses = [
    { id: '1', description: 'Cab from airport', date: '2026-12-22', amountMinor: 120000, participantMemberIds: ['k', 'r', 'a', 's'], paidByMemberIds: ['k'] },
    { id: '2', description: 'Beach shack dinner', date: '2026-12-22', amountMinor: 284000, participantMemberIds: ['k', 'r', 'a'], paidByMemberIds: ['r'] },
    { id: '3', description: 'Scooter rent', date: '2026-12-23', amountMinor: 90000, participantMemberIds: ['r', 's'], paidByMemberIds: ['s'] },
    { id: '4', description: 'Hotel lunch', date: '2026-12-24', amountMinor: 130500, participantMemberIds: ['k', 'r', 'a', 's'], paidByMemberIds: ['a'] },
  ];
  const days = buildTimeline(expenses, '2026-12-22');
  const net = netBalances(
    [
      { id: 'x', shares: [{ memberId: 'k', paidMinor: 120000, owedMinor: 30000 + 94667 + 32625 }, { memberId: 'r', paidMinor: 284000, owedMinor: 30000 + 94667 + 45000 + 32625 }, { memberId: 'a', paidMinor: 130500, owedMinor: 30000 + 94666 + 32625 }, { memberId: 's', paidMinor: 90000, owedMinor: 30000 + 45000 + 32625 }] },
    ],
    [],
  );
  const plan = simplifyDebts(net);

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-4 rounded-base border-2 border-border bg-secondary-background p-4 shadow-shadow">
          <span className="grid size-14 place-items-center rounded-base border-2 border-border bg-main text-3xl" aria-hidden="true">
            🌴
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="text-2xl">Goa Trip</h3>
            <p className="text-sm text-muted">22 – 26 Dec · 4 friends</p>
          </div>
          <div className="flex -space-x-2" aria-label="Kaustubh, Rohan, Aditi and Sneha">
            {PEOPLE.map((p) => (
              <span key={p.id} aria-hidden="true" className={cn('grid size-9 place-items-center rounded-full border-2 border-border text-xs font-bold text-status-foreground', p.color)}>
                {p.initials}
              </span>
            ))}
          </div>
        </div>
        <Accordion defaultValue={[days[0]?.day]} className="flex flex-col gap-3">
          {days.map((d) => (
            <AccordionItem key={String(d.day)} value={d.day}>
              <AccordionTrigger className="bg-main px-4">
                <span className="flex flex-1 flex-wrap items-baseline justify-between gap-2 pr-2">
                  <span>
                    Day {d.day} <span className="text-sm font-medium text-muted">· {d.date && new Date(d.date).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}</span>
                  </span>
                  <Amount minor={d.totalMinor} />
                </span>
              </AccordionTrigger>
              <AccordionContent className="bg-secondary-background">
                <ul className="divide-y-2 divide-border">
                  {d.expenses.map((e) => (
                    <li key={e.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                      <ReceiptText className="size-5 shrink-0" aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        <p className="font-heading font-bold">{expenseTitle(e.description, d.day)}</p>
                        <p className="text-xs text-muted">
                          {nameOf(e.paidByMemberIds[0]!)} paid · {e.participantMemberIds.length} people
                        </p>
                      </div>
                      <Amount minor={e.amountMinor} />
                    </li>
                  ))}
                </ul>
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
      <Card className="self-start">
        <CardHeader>
          <CardTitle className="text-xl">Settle up (simplified)</CardTitle>
          <CardDescription>The fewest payments that square everyone up.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {plan.map((d) => (
            <div key={d.from + d.to} className="flex flex-wrap items-center justify-between gap-2 rounded-base border-2 border-border px-3 py-2">
              <span className="text-sm">
                <b>{nameOf(d.from)}</b> → <b>{nameOf(d.to)}</b>
              </span>
              <Amount minor={d.amountMinor} />
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

function ItemizedDemo() {
  const [items, setItems] = useState([
    { id: 'pizza', name: 'Pizza', qty: 1, unitMinor: 67500, people: ['k', 'r', 'a'] },
    { id: 'beer', name: 'Beer', qty: 2, unitMinor: 18000, people: ['r', 's'] },
    { id: 'dessert', name: 'Dessert', qty: 1, unitMinor: 15000, people: ['k'] },
  ]);
  const chargesMinor = 12000;

  const toggle = (itemId: string, person: string) =>
    setItems((xs) =>
      xs.map((it) =>
        it.id !== itemId ? it : { ...it, people: it.people.includes(person) ? it.people.filter((p) => p !== person) : [...it.people, person] },
      ),
    );

  const result = useMemo(() => {
    const bill: ItemizedBill = {
      items: items.map((i) => ({ id: i.id, name: i.name, qty: i.qty, unitMinor: i.unitMinor, rule: { type: 'equal', memberIds: i.people } })),
      chargesMinor,
    };
    try {
      return { ok: true as const, r: computeItemizedBill(bill) };
    } catch (e) {
      return { ok: false as const, error: (e as Error).message };
    }
  }, [items]);

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">Day 3 · Hotel lunch</CardTitle>
          <CardDescription>Paid by Aditi · bill total {formatMoney(130500)}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {items.map((it) => (
            <div key={it.id} className="flex flex-col gap-2 rounded-base border-2 border-border p-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-heading font-bold">
                  {it.name} {it.qty > 1 && <span className="opacity-70">× {it.qty}</span>}
                </span>
                <span className="flex items-center gap-2">
                  <Amount minor={it.qty * it.unitMinor} />
                  <Button variant="noShadow" size="icon-sm" className="bg-secondary-background" aria-label={`Remove ${it.name}`} disabled>
                    <Trash2 aria-hidden="true" />
                  </Button>
                </span>
              </div>
              <div className="flex flex-wrap gap-2" role="group" aria-label={`Who had ${it.name}`}>
                {PEOPLE.map((p) => (
                  <PersonChip key={p.id} id={p.id} on={it.people.includes(p.id)} onToggle={() => toggle(it.id, p.id)} />
                ))}
              </div>
              <p className="text-xs text-muted">Split equally among {it.people.length || 'nobody yet'}</p>
            </div>
          ))}
          <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-base border-2 border-dashed border-border p-3">
            <span>
              <b>GST &amp; charges</b> <span className="text-sm text-muted">· split equally among everyone on the bill</span>
            </span>
            <Amount minor={chargesMinor} />
          </div>
        </CardContent>
      </Card>

      <Card className="self-start lg:sticky lg:top-4">
        <CardHeader>
          <CardTitle className="text-xl">Each person pays</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {result.ok ? (
            <>
              {result.r.participants.map((id) => {
                const lines = result.r.breakdown.get(id) ?? [];
                return (
                  <div key={id} className="rounded-base border-2 border-border p-3">
                    <div className="flex items-baseline justify-between gap-2">
                      <b className="font-heading">{nameOf(id)}</b>
                      <Amount minor={result.r.owed.get(id) ?? 0} className="text-lg" />
                    </div>
                    <p className="text-xs text-muted">{lines.map((l) => `${l.label} ${formatMoney(l.amountMinor)}`).join(' + ')}</p>
                  </div>
                );
              })}
              <div className={cn('flex items-baseline justify-between rounded-base border-2 border-border px-3 py-2 font-bold', result.r.totalMinor === 130500 ? 'bg-owed' : 'bg-owe', 'text-status-foreground')}>
                <span>{result.r.totalMinor === 130500 ? '✓ Matches the bill' : 'Doesn’t match the bill'}</span>
                <Amount minor={result.r.totalMinor} />
              </div>
            </>
          ) : (
            <Alert>
              <AlertTriangle aria-hidden="true" />
              <AlertTitle>Can't split this yet</AlertTitle>
              <AlertDescription>{result.error}</AlertDescription>
            </Alert>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function OverlaysDemo() {
  const [dialog, setDialog] = useState(false);
  const [sheet, setSheet] = useState(false);
  return (
    <div className="flex flex-col gap-4">
      <Tabs defaultValue="timeline">
        <TabsList>
          <TabsTrigger value="timeline">Timeline</TabsTrigger>
          <TabsTrigger value="balances">Balances</TabsTrigger>
          <TabsTrigger value="members">Members</TabsTrigger>
        </TabsList>
        <TabsContent value="timeline">Expenses grouped by day.</TabsContent>
        <TabsContent value="balances">Who owes whom.</TabsContent>
        <TabsContent value="members">Friends on this trip.</TabsContent>
      </Tabs>
      <div className="flex flex-wrap gap-3">
        <Button onClick={() => setDialog(true)}>Open dialog</Button>
        <Button variant="neutral" onClick={() => setSheet(true)}>
          Open editor sheet
        </Button>
      </div>
      <Dialog open={dialog} onOpenChange={setDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete this expense?</DialogTitle>
            <DialogDescription>“Day 3 · Hotel lunch” will be removed for everyone in Goa Trip.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="neutral" onClick={() => setDialog(false)}>
              Keep it
            </Button>
            <Button variant="danger" onClick={() => setDialog(false)}>
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Sheet open={sheet} onOpenChange={setSheet}>
        <SheetContent side="right" className="w-full sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>Add expense</SheetTitle>
            <SheetDescription>On phones this fills the screen; on bigger screens it slides in from the side.</SheetDescription>
          </SheetHeader>
          <div className="flex flex-col gap-3 p-4">
            <Label htmlFor="s-amt">Amount</Label>
            <Input id="s-amt" inputMode="decimal" className="amount text-2xl" placeholder="₹0" />
            <Button onClick={() => setSheet(false)}>Save</Button>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
