import { Link, Navigate } from 'react-router';
import { EmptyState, PageHeader } from '@/components/kit';
import { buttonVariants } from '@/components/ui/button';
import { useAllGroups } from '@/data/group';

/** The Add button: straight to the editor if you have one group, otherwise pick the group. */
export function AddPage() {
  const all = useAllGroups();
  if (!all) return null;
  if (all.groups.length === 1) return <Navigate to={`/groups/${all.groups[0]!.group.id}/expenses/new`} replace />;
  if (all.groups.length === 0)
    return (
      <EmptyState
        icon="🧳"
        title="Start with a group"
        action={
          <Link to="/groups/new" className={buttonVariants({ size: 'lg' })}>
            Create a group
          </Link>
        }
      >
        Expenses live in a group: a trip, your flat, or a dinner crew.
      </EmptyState>
    );
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <PageHeader title="Add expense" />
      <section aria-labelledby="pick" className="panel p-3 sm:p-4">
        <h2 id="pick" className="px-2 pt-2 text-xl">
          Which group?
        </h2>
        <ul className="mt-2 flex flex-col divide-y-2 divide-dashed divide-border">
          {all.groups.map(({ group: g }) => (
            <li key={g.id}>
              <Link to={`/groups/${g.id}/expenses/new`} className="flex items-center gap-3 rounded-base px-2 py-3 hover:bg-background">
                <span className="grid size-12 shrink-0 place-items-center rounded-base border-2 border-border bg-accent text-2xl" aria-hidden="true">
                  {g.emoji}
                </span>
                <span className="font-heading text-lg font-bold">{g.name}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
