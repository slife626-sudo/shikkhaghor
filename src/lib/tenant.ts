import 'server-only';
import { and, eq } from 'drizzle-orm';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';
import { db } from '@/db';
import { academicYears, guardians, institutions, memberships } from '@/db/schema';
import { getSession, type Session } from './auth';
import { instBase } from '@/lib/paths';

export type Role = 'admin' | 'teacher' | 'accountant';

/** slug থেকে প্রতিষ্ঠান — একই রিকোয়েস্টে বারবার কোয়েরি হবে না */
export const getInstitution = cache(async (slug: string) => {
  return db.query.institutions.findFirst({ where: eq(institutions.slug, slug), with: { logo: true } });
});

export const getCurrentYear = cache(async (institutionId: string) => {
  return db.query.academicYears.findFirst({
    where: and(eq(academicYears.institutionId, institutionId), eq(academicYears.isCurrent, true)),
  });
});

export type Ctx = {
  session: Session;
  inst: NonNullable<Awaited<ReturnType<typeof getInstitution>>>;
  role: Role;
};

/**
 * অ্যাডমিন প্যানেলের প্রতিটি পেজ ও সার্ভার অ্যাকশনের শুরুতে এটা ডাকতে হবে।
 * লগইন নেই → লগইন পেজ; এই প্রতিষ্ঠানের সদস্য না → 404; ভূমিকা মেলে না → ড্যাশবোর্ড।
 */
export const requireMember = cache(async (slug: string, roles?: Role[]): Promise<Ctx> => {
  const session = await getSession();
  if (!session) redirect(`/login?next=${instBase(slug)}/admin`);
  if (session.mustChange) redirect('/account?force=1');
  const inst = await getInstitution(slug);
  if (!inst) notFound();
  let role: Role = 'admin';
  if (!session.platform) {
    const m = await db.query.memberships.findFirst({
      where: and(eq(memberships.userId, session.uid), eq(memberships.institutionId, inst.id)),
    });
    if (!m) notFound();
    role = m.role;
  }
  if (inst.status === 'suspended' && !session.platform) redirect(`/login?suspended=1`);
  if (roles && !roles.includes(role)) redirect(`${instBase(slug)}/admin?denied=1`);
  return { session, inst, role };
});

export async function requirePlatform() {
  const session = await getSession();
  if (!session) redirect('/login?next=/platform');
  if (session.mustChange) redirect('/account?force=1');
  if (!session.platform) notFound();
  return session;
}

/** রুট হ্যান্ডলারের জন্য — redirect না করে null ফেরত দেয় */
export async function memberOrNull(slug: string, roles?: Role[]): Promise<Ctx | null> {
  const session = await getSession();
  if (!session || session.mustChange) return null;
  const inst = await getInstitution(slug);
  if (!inst) return null;
  if (session.platform) return { session, inst, role: 'admin' };
  const m = await db.query.memberships.findFirst({
    where: and(eq(memberships.userId, session.uid), eq(memberships.institutionId, inst.id)),
  });
  if (!m || inst.status === 'suspended' || (roles && !roles.includes(m.role))) return null;
  return { session, inst, role: m.role };
}

export async function canSeeInstitutionFiles(institutionId: string | null) {
  const session = await getSession();
  if (!session) return false;
  if (session.platform) return true;
  if (!institutionId) return false;
  const m = await db.query.memberships.findFirst({
    where: and(eq(memberships.userId, session.uid), eq(memberships.institutionId, institutionId)),
  });
  if (m) return true;
  // অভিভাবকও নিজের প্রতিষ্ঠানের (অভিভাবকদের জন্য দেওয়া) নোটিশের PDF দেখতে পারেন
  const g = await db.query.guardians.findFirst({
    where: and(eq(guardians.userId, session.uid), eq(guardians.institutionId, institutionId)),
  });
  return Boolean(g);
}
