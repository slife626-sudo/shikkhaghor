/**
 * অনুমতি — কে টাকার লেনদেন সম্পাদনা / বাতিল করতে পারবেন, কে অন্যান্য তথ্য মুছতে পারবেন।
 * অ্যাডমিন → সেটিংস → কনফিগারেশন → অনুমতি থেকে ঠিক হয়। ব্রাউজার ও সার্ভার দুদিকেই চলে (ডেটাবেস নেই)।
 * পরীক্ষা: npx tsx scripts/test-config.ts
 */
import type { AppConfig, PermLevel } from './config';

export type PermAction = 'finEdit' | 'finVoid' | 'otherDelete' | 'approve';
export type Who = { role: 'admin' | 'teacher' | 'accountant'; userId: string; platform?: boolean };

/**
 * মূল অ্যাডমিন কারা: সেটিংসে বাছাই করা ব্যক্তিদের মধ্যে যাঁরা এখনো অ্যাডমিন।
 * কাউকে বাছাই করা না থাকলে (বা বাছাই করা সবাই অ্যাডমিন পদ থেকে সরে গেলে) সব অ্যাডমিনই মূল অ্যাডমিন —
 * যাতে কোনোভাবেই সবাই আটকে না যান।
 */
export function effectiveOwners(owners: string[], adminIds: string[]) {
  const live = owners.filter((o) => adminIds.includes(o));
  return live.length ? live : adminIds;
}

export function isOwner(who: Who, owners: string[], adminIds: string[]) {
  if (who.platform) return true;
  return who.role === 'admin' && effectiveOwners(owners, adminIds).includes(who.userId);
}

/** কাজটা করার অনুমতি আছে কি না */
export function allowed(cfg: AppConfig, who: Who, action: PermAction, adminIds: string[]) {
  if (who.platform) return true;
  const level: PermLevel = cfg.perms[action];
  if (level === 'staff') return who.role === 'admin' || who.role === 'accountant';
  if (level === 'admins') return who.role === 'admin';
  return isOwner(who, cfg.perms.owners, adminIds);
}

export const PERM_DENIED: Record<PermAction, string> = {
  finEdit: 'টাকার লেনদেন সম্পাদনার অনুমতি আপনার নেই',
  finVoid: 'টাকার লেনদেন বাতিল বা ফেরতের অনুমতি আপনার নেই',
  otherDelete: 'মোছার অনুমতি আপনার নেই',
  approve: 'খরচ অনুমোদনের অনুমতি আপনার নেই',
};
