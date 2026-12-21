import { whatsappUrl, type ShareContext } from '@ttmm/domain';
import type { GroupModel } from '@/data/group';

/** Where /pay links point. Set VITE_PUBLIC_ORIGIN (e.g. https://ttmmapp.tech) so links shared from any build work for friends. */
export const publicOrigin = () => (import.meta.env.VITE_PUBLIC_ORIGIN as string | undefined) || window.location.origin;

/** Names and UPI IDs for share messages. Uses real names ("Kaustubh", not "You") since friends read them. */
export function shareContext(m: GroupModel): ShareContext {
  return {
    groupName: m.group.name,
    currency: m.group.currency,
    origin: publicOrigin(),
    members: new Map(m.members.map((x) => [x.id, { id: x.id, name: x.displayName, upiId: x.upiId }])),
  };
}

/** Opens WhatsApp (the app on phones, WhatsApp Web on computers) with the message filled in. */
export function openWhatsApp(text: string) {
  window.open(whatsappUrl(text), '_blank', 'noopener');
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
