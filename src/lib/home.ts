import 'server-only';
import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { institutions, memberships } from '@/db/schema';
import { DEFAULT_SLUG, instBase } from './paths';

/**
 * লগইনের পর কোথায় যাবেন।
 * এক-প্রতিষ্ঠান মোডে (DEFAULT_INSTITUTION) — প্ল্যাটফর্ম মালিকসহ সবাই সরাসরি সেই প্রতিষ্ঠানের ড্যাশবোর্ডে (/admin)।
 * নইলে প্ল্যাটফর্ম মালিক /platform-এ, অন্যরা নিজের প্রথম প্রতিষ্ঠানে।
 */
export async function homeFor(userId: string, isPlatformAdmin: boolean): Promise<string> {
  if (DEFAULT_SLUG) {
    if (isPlatformAdmin) return '/admin';
    const [inDefault] = await db
      .select({ id: memberships.id })
      .from(memberships)
      .innerJoin(institutions, eq(institutions.id, memberships.institutionId))
      .where(and(eq(memberships.userId, userId), eq(institutions.slug, DEFAULT_SLUG)))
      .limit(1);
    if (inDefault) return '/admin';
  }
  if (isPlatformAdmin) return '/platform';
  const [m] = await db
    .select({ slug: institutions.slug })
    .from(memberships)
    .innerJoin(institutions, eq(institutions.id, memberships.institutionId))
    .where(eq(memberships.userId, userId))
    .limit(1);
  return m ? `${instBase(m.slug)}/admin` : '/account';
}
