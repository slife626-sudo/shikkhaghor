import { and, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { db } from '@/db';
import { guardians } from '@/db/schema';
import { getSession } from '@/lib/auth';
import { instBase } from '@/lib/paths';
import { getInstitution, memberOrNull } from '@/lib/tenant';

/**
 * হোম স্ক্রিনের আইকন চাপলে প্রথমে এখানে আসে:
 * শিক্ষক / কর্মী লগইন থাকলে → অ্যাডমিন প্যানেল, অভিভাবক → পোর্টাল, অন্য সবাই → ওয়েবসাইটের হোম।
 */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const b = instBase(slug);
  let to = b || '/';
  try {
    const inst = await getInstitution(slug);
    const session = inst ? await getSession() : null;
    if (inst && session && !session.mustChange) {
      if (await memberOrNull(slug)) to = `${b}/admin`;
      else if (await db.query.guardians.findFirst({ where: and(eq(guardians.userId, session.uid), eq(guardians.institutionId, inst.id)) })) to = `${b}/portal`;
    }
  } catch { /* কিছু ভুল হলে হোম পাতায় */ }
  const res = NextResponse.redirect(new URL(to, req.url), 307);
  res.headers.set('Cache-Control', 'no-store');
  return res;
}
