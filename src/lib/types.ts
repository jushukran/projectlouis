// Mirrors supabase/migrations — update both together. Before writing a query, grep the real column names there.

export type MemberRole = 'owner' | 'staff' | 'customer' | 'pending';
export type ItemStatus = 'open' | 'done' | 'archived';

export type Profile = {
  id: string;
  email: string;
  full_name: string | null;
  phone: string | null;
  /** The business the user acts in (current_org()). */
  active_org_id: string | null;
  deactivated_at: string | null;
  created_at: string;
};

export type Organization = {
  id: string;
  /** Public link: /join/<slug>. */
  slug: string;
  name: string;
  timezone: string;
  /** #RRGGBB or null for the default palette. */
  brand_primary: string | null;
  brand_accent: string | null;
  brand_header: string | null;
  /** Object name in the public org-assets bucket: `<org_id>/…`. */
  logo_path: string | null;
  created_by: string | null;
  created_at: string;
};

/** org_public(slug): what a public page may show about a business. */
export type OrgPublic = Pick<
  Organization,
  'id' | 'slug' | 'name' | 'brand_primary' | 'brand_accent' | 'brand_header' | 'logo_path'
>;

/** The only source of a user's role, per business. */
export type OrgMember = {
  org_id: string;
  user_id: string;
  role: MemberRole;
  deactivated_at: string | null;
  created_at: string;
};

/** org_people view: the current business's members with their membership. */
export type OrgPerson = {
  id: string;
  email: string;
  full_name: string | null;
  phone: string | null;
  role: MemberRole;
  deactivated_at: string | null;
  created_at: string;
};

export type OrgInvite = {
  id: string;
  org_id: string;
  email: string;
  role: Extract<MemberRole, 'staff' | 'customer'>;
  invited_by: string | null;
  created_at: string;
  expires_at: string;
  accepted_at: string | null;
};

/** my_invites(): open invites for the signed-in user's email, across businesses. */
export type MyInvite = {
  id: string;
  org_id: string;
  org_name: string;
  role: Extract<MemberRole, 'staff' | 'customer'>;
  expires_at: string;
};

export type SubscriptionStatus =
  | 'comped'
  | 'trialing'
  | 'active'
  | 'past_due'
  | 'canceled'
  | 'incomplete'
  | 'incomplete_expired'
  | 'unpaid'
  | 'paused';

export type OrgSubscription = {
  org_id: string;
  status: SubscriptionStatus;
  trial_ends_at: string | null;
  current_period_end: string | null;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  updated_at: string;
};

/** Example feature table (supabase/migrations/*_items_example.sql). */
export type Item = {
  id: string;
  org_id: string;
  title: string;
  body: string | null;
  status: ItemStatus;
  customer_id: string | null;
  created_by: string | null;
  created_at: string;
  done_at: string | null;
};

/** Expected refusals from RPCs come back as values, not errors. */
export type RpcResult = { ok: true } | { ok: false; reason: string };
