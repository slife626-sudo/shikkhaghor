import 'server-only';
import { and, eq } from 'drizzle-orm';
import { cache } from 'react';
import { db } from '@/db';
import { memberships } from '@/db/schema';
import { getConfig } from './config';
import { allowed, isOwner, PERM_DENIED, type PermAction } from './perms';
import { requireMember, type Role } from './tenant';
import { UserError } from './users';

/** প্রতিষ্ঠানের অ্যাডমিনদের userId — একই রিকোয়েস্টে একবারই খোঁজে */
export const adminIdsOf = cache(async (institutionId: string) => {
  const rows = await db.select({ u: memberships.userId }).from(memberships)
    .where(and(eq(memberships.institutionId, institutionId), eq(memberships.role, 'admin')));
  return rows.map((r) => r.u);
});

/** পাতায় বোতাম দেখানোর জন্য: এই ব্যবহারকারী কী কী পারবেন */
export async function permsFor(slug: string, roles?: Role[]) {
  const ctx = await requireMember(slug, roles);
  const cfg = getConfig(ctx.inst.site, ctx.inst.type);
  const admins = await adminIdsOf(ctx.inst.id);
  const who = { role: ctx.role, userId: ctx.session.uid, platform: ctx.session.platform };
  return {
    ...ctx, cfg,
    owner: isOwner(who, cfg.perms.owners, admins),
    canEdit: allowed(cfg, who, 'finEdit', admins),
    canVoid: allowed(cfg, who, 'finVoid', admins),
    canDelete: allowed(cfg, who, 'otherDelete', admins),
    canApprove: allowed(cfg, who, 'approve', admins),
  };
}

/**
 * অনুমতি না থাকলে UserError (পাতায় লাল বার্তা হয়ে দেখায়)।
 * permsFor() আগে try-র বাইরে ডাকুন — লগইন না থাকলে সেটা redirect করে, যা try ধরে ফেললে কাজ করবে না।
 */
export function need(p: { canEdit: boolean; canVoid: boolean; canDelete: boolean; canApprove?: boolean }, action: PermAction) {
  const ok = action === 'finEdit' ? p.canEdit : action === 'finVoid' ? p.canVoid : action === 'approve' ? Boolean(p.canApprove) : p.canDelete;
  if (!ok) throw new UserError(PERM_DENIED[action]);
}
