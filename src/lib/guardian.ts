import 'server-only';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';
import { db } from '@/db';
import { guardians, students } from '@/db/schema';
import { getSession } from './auth';
import { instBase } from './paths';
import { getInstitution } from './tenant';

/** অভিভাবক পোর্টালের প্রতিটি পাতা ও অ্যাকশনের শুরুতে — শুধু নিজের সন্তানদের তথ্য */
export const requireGuardian = cache(async (slug: string) => {
  const session = await getSession();
  if (!session) redirect(`/login?next=${instBase(slug)}/portal`);
  if (session.mustChange) redirect('/account?force=1');
  const inst = await getInstitution(slug);
  if (!inst || inst.status === 'suspended') notFound();
  const gs = await db.query.guardians.findMany({ where: and(eq(guardians.userId, session.uid), eq(guardians.institutionId, inst.id)) });
  // অভিভাবক নন (যেমন অ্যাডমিন/শিক্ষক লগইন) — খালি ৪০৪ না দেখিয়ে কারণ বলে দেয়
  if (!gs.length) redirect(`/account?np=${encodeURIComponent(slug)}`);
  const kids = await db.query.students.findMany({
    where: and(inArray(students.guardianId, gs.map((g) => g.id)), eq(students.status, 'active')),
    with: { class: true, section: true, photo: true },
    orderBy: asc(students.name),
  });
  return { session, inst, guardian: gs[0], kids };
});
