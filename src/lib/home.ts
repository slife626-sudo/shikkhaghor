import 'server-only';
import { and, eq, isNotNull } from 'drizzle-orm';
import { db } from '@/db';
import { guardians, institutions, memberships } from '@/db/schema';
import { DEFAULT_SLUG, instBase } from './paths';

/**
 * লগইনের পর কোথায় যাবেন।
 * এক-প্রতিষ্ঠান মোডে (DEFAULT_INSTITUTION) — প্ল্যাটফর্ম মালিক ও কর্মীরা সেই প্রতিষ্ঠানের ড্যাশবোর্ডে (/admin),
 * অভিভাবকেরা পোর্টালে (/portal)। নইলে প্ল্যাটফর্ম মালিক /platform-এ, অন্যরা নিজের প্রথম প্রতিষ্ঠানে।
 */
export async function homeFor(userId: string, isPlatformAdmin: boolean): Promise<string> {
  if (DEFAULT_SLUG && isPlatformAdmin) return '/admin';

  const staff = await db
    .select({ slug: institutions.slug })
    .from(memberships)
    .innerJoin(institutions, eq(institutions.id, memberships.institutionId))
    .where(eq(memberships.userId, userId));
  if (DEFAULT_SLUG && staff.some((m) => m.slug === DEFAULT_SLUG)) return '/admin';

  const parent = await db
    .select({ slug: institutions.slug })
    .from(guardians)
    .innerJoin(institutions, eq(institutions.id, guardians.institutionId))
    .where(and(eq(guardians.userId, userId), isNotNull(guardians.userId)));
  if (DEFAULT_SLUG && parent.some((g) => g.slug === DEFAULT_SLUG)) return '/portal';

  if (isPlatformAdmin) return '/platform';
  if (staff[0]) return `${instBase(staff[0].slug)}/admin`;
  if (parent[0]) return `${instBase(parent[0].slug)}/portal`;
  return '/account';
}
