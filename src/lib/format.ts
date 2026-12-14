import type { ItemStatus, MemberRole } from '@/lib/types';

export const ROLE_LABEL: Record<MemberRole, string> = {
  owner: 'Owner',
  staff: 'Staff',
  customer: 'Customer',
  pending: 'Waiting for access',
};

export const ITEM_STATUS_LABEL: Record<ItemStatus, string> = {
  open: 'Open',
  done: 'Done',
  archived: 'Archived',
};

export function formatDay(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

export function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/** "Sparkle & Shine Co" → "sparkle-shine-co". */
export function slugify(name: string) {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 63);
}

export const SLUG = /^[a-z0-9][a-z0-9-]{1,62}$/;

/** Ends a sentence with the name without doubling a trailing period ("INC."). */
export function endSentence(name: string) {
  return name.endsWith('.') ? name : `${name}.`;
}
