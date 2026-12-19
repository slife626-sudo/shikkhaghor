import type { MetadataRoute } from 'next';
import { ne } from 'drizzle-orm';
import { db } from '@/db';
import { institutions } from '@/db/schema';
import { getConfig, pathEnabled } from '@/lib/config';
import { siteOrigin, staticOrigin } from '@/lib/origin';
import { instBase } from '@/lib/paths';

export const revalidate = 3600;

/** প্রতিটি সক্রিয় প্রতিষ্ঠানের পাবলিক পাতা — মডিউল বন্ধ থাকলে সেই পাতা বাদ */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = staticOrigin() ?? (await siteOrigin());
  const list = await db.select().from(institutions).where(ne(institutions.status, 'suspended'));
  return list.flatMap((inst) => {
    const b = `${base}${instBase(inst.slug)}`;
    const cfg = getConfig(inst.site, inst.type);
    const pages: [string, number][] = [['', 1], ['/notices', 0.8], ['/results', 0.7], ['/contact', 0.6]];
    if (inst.site?.admissionOpen && pathEnabled(cfg, '/admissions')) pages.push(['/apply', 0.8]);
    return pages
      .filter(([p]) => p !== '/notices' || pathEnabled(cfg, '/notices'))
      .map(([p, priority]) => ({ url: `${b}${p}` || base, changeFrequency: p === '/notices' ? ('daily' as const) : ('weekly' as const), priority }));
  });
}
