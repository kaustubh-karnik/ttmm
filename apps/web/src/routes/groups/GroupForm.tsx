import { schemas } from '@ttmm/domain';
import { X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { useAuth } from '@/auth/AuthProvider';
import { Field, PageHeader, PersonDot, Segmented } from '@/components/kit';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { addPlaceholder, logActivity, type GroupModel } from '@/data/group';
import { newId, save } from '@/data/repo';
import { todayIso } from '@/lib/dates';

type GroupType = schemas.GroupRow['type'];

const TYPES: { value: GroupType; label: string }[] = [
  { value: 'trip', label: '🏖️ Trip' },
  { value: 'home', label: '🏠 Home' },
  { value: 'couple', label: '💞 Couple' },
  { value: 'other', label: '✨ Other' },
];

const EMOJIS: Record<GroupType, string[]> = {
  trip: ['🏖️', '🏔️', '🧳', '🚗', '✈️', '🚆', '⛺', '🏝️', '🗺️', '🛕'],
  home: ['🏠', '🛋️', '🍳', '🧺', '💡', '🪴', '🐈', '📦', '🛒', '🧹'],
  couple: ['💞', '🍿', '🍕', '🎬', '☕', '🌹', '🍷', '🎁', '🛍️', '🎡'],
  friend: ['🤝', '🍻', '🎮', '🏏', '🎉', '🍔', '🎤', '⚽', '🎲', '🥘'],
  other: ['✨', '🍻', '🎉', '🏏', '🍔', '🎮', '🎤', '⚽', '🎲', '🥘'],
};

/**
 * Create a group, or edit one (from its settings). New groups get you as the owner and the
 * people you typed in as "placeholders": they appear in splits now and can claim their place
 * when they open the invite link.
 */
export function GroupForm({ existing }: { existing?: GroupModel }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const g = existing?.group;
  const [name, setName] = useState(g?.name ?? '');
  const [type, setType] = useState<GroupType>(g?.type ?? 'trip');
  const [emoji, setEmoji] = useState(g?.emoji ?? '🏖️');
  const [startDate, setStart] = useState(g?.startDate ?? (existing ? '' : todayIso()));
  const [endDate, setEnd] = useState(g?.endDate ?? '');
  const [simplify, setSimplify] = useState(g?.simplifyDebts ?? true);
  const [people, setPeople] = useState<string[]>([]);
  const [person, setPerson] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const pickType = (t: GroupType) => {
    setType(t);
    if (!EMOJIS[t].includes(emoji)) setEmoji(EMOJIS[t][0]!);
  };

  const addPerson = () => {
    const n = person.trim();
    if (!n) return;
    if (people.some((p) => p.toLowerCase() === n.toLowerCase())) return setPerson('');
    setPeople([...people, n]);
    setPerson('');
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!name.trim()) return setError('Give the group a name');
    if (type === 'trip' && startDate && endDate && endDate < startDate) return setError('The trip can’t end before it starts');
    setBusy(true);
    setError(null);
    try {
      const fields = {
        name: name.trim(),
        type,
        emoji,
        startDate: type === 'trip' && startDate ? startDate : null,
        endDate: type === 'trip' && endDate ? endDate : null,
        simplifyDebts: simplify,
      };
      if (g) {
        await save('groups', { ...g, ...fields });
        navigate(`/groups/${g.id}`);
        return;
      }
      const id = newId();
      await save('groups', { id, groupId: id, ...fields, createdBy: user.id });
      await save('group_members', { id: newId(), groupId: id, userId: user.id, displayName: user.name, email: user.email, role: 'owner' });
      // A typed name still in the box counts too.
      const all = person.trim() && !people.includes(person.trim()) ? [...people, person.trim()] : people;
      for (const p of all) await addPlaceholder(id, p);
      await logActivity(id, user.id, 'group_created', `Created “${fields.name}”`, id);
      navigate(`/groups/${id}`, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t save the group');
      setBusy(false);
    }
  };

  return (
    <div className={g ? 'w-full' : 'mx-auto flex w-full max-w-2xl flex-col gap-8'}>
      {!g && <PageHeader title="New group" back="/groups" backLabel="Groups" />}
      <form onSubmit={submit} className="panel flex flex-col gap-7 p-5 sm:p-7" noValidate>
        <Field label="What kind of group?">
          <Segmented label="Group type" value={type === 'friend' ? 'other' : type} options={TYPES} onChange={pickType} className="phone-pairs" />
        </Field>

        <Field label="Name" htmlFor="g-name" error={error && !name.trim() ? error : null}>
          <Input
            id="g-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={type === 'trip' ? 'Goa, December' : type === 'home' ? 'Flat 302' : 'Friday dinners'}
            maxLength={80}
            autoComplete="off"
            aria-invalid={!!error && !name.trim()}
          />
        </Field>

        <Field label="Icon">
          <div role="radiogroup" aria-label="Group icon" className="grid grid-cols-5 justify-items-center gap-y-2 sm:flex sm:flex-wrap sm:gap-2">
            {EMOJIS[type].map((em) => (
              <button
                key={em}
                type="button"
                role="radio"
                aria-checked={emoji === em}
                aria-label={em}
                onClick={() => setEmoji(em)}
                className={
                  'grid size-11 place-items-center rounded-base border-2 text-xl transition-[transform,box-shadow] duration-100 ' +
                  (emoji === em ? 'border-border bg-accent shadow-sm' : 'border-transparent hover:border-border')
                }
              >
                {em}
              </button>
            ))}
          </div>
        </Field>

        {type === 'trip' && (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 font-heading text-base font-bold">Trip dates</legend>
            <div className="grid gap-4 xs:grid-cols-2">
              <Field label={<span className="font-sans text-sm font-semibold">Starts</span>} htmlFor="g-start">
                <Input id="g-start" type="date" value={startDate} onChange={(e) => setStart(e.target.value)} />
              </Field>
              <Field label={<span className="font-sans text-sm font-semibold">Ends (optional)</span>} htmlFor="g-end">
                <Input id="g-end" type="date" value={endDate} min={startDate || undefined} onChange={(e) => setEnd(e.target.value)} />
              </Field>
            </div>
            <p className="text-sm text-muted">Expenses get day labels from these, like “Day 3 · Hotel lunch”.</p>
          </fieldset>
        )}

        {!g && (
          <Field label="Who’s in it?" htmlFor="g-person" hint="Add friends by name now. They can join with the invite link later and take their place.">
            <ul className="flex flex-wrap gap-2">
              <li className="inline-flex min-h-11 items-center gap-2 rounded-full border-2 border-border bg-accent py-1 pr-4 pl-1 font-semibold">
                <PersonDot name={user?.name ?? 'You'} index={0} size="sm" /> You
              </li>
              {people.map((p, i) => (
                <li key={p} className="inline-flex min-h-11 items-center gap-2 rounded-full border-2 border-border bg-secondary-background py-1 pr-1 pl-1 font-semibold">
                  <PersonDot name={p} index={i + 1} size="sm" /> {p}
                  <button
                    type="button"
                    onClick={() => setPeople(people.filter((x) => x !== p))}
                    className="grid size-9 place-items-center rounded-full hover:bg-background"
                    aria-label={`Remove ${p}`}
                  >
                    <X className="size-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
            <div className="flex gap-2">
              <Input
                id="g-person"
                value={person}
                onChange={(e) => setPerson(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addPerson();
                  }
                }}
                placeholder="Friend’s name"
                maxLength={60}
                autoComplete="off"
              />
              <Button type="button" variant="neutral" onClick={addPerson} disabled={!person.trim()}>
                Add
              </Button>
            </div>
          </Field>
        )}

        <div className="flex items-start justify-between gap-4 rounded-base border-2 border-border p-4">
          <div>
            <label htmlFor="g-simplify" className="font-heading text-base font-bold">
              Simplify debts
            </label>
            <p className="text-sm text-muted">Fewer payments to settle up. Everyone still ends up with the same amount.</p>
          </div>
          <Switch id="g-simplify" checked={simplify} onCheckedChange={setSimplify} />
        </div>

        {error && name.trim() && (
          <p role="alert" className="font-semibold text-[#B42318]">
            {error}
          </p>
        )}

        <div className="flex flex-wrap gap-3 max-sm:*:grow">
          <Button type="submit" size="lg" disabled={busy}>
            {g ? 'Save changes' : 'Create group'}
          </Button>
          <Button type="button" variant="ghost" size="lg" onClick={() => navigate(-1)}>
            Cancel
          </Button>
        </div>
      </form>
    </div>
  );
}
