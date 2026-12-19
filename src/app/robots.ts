import type { MetadataRoute } from 'next';
import { siteOrigin, staticOrigin } from '@/lib/origin';

/** গুগলকে বলে দেয়: পাবলিক ওয়েবসাইট দেখো, ভেতরের প্যানেল নয় */
export default async function robots(): Promise<MetadataRoute.Robots> {
  const base = staticOrigin() ?? (await siteOrigin());
  const priv = ['/admin', '/portal', '/api/', '/account', '/login', '/platform', '/checkin', '/docs', '/apply/copy', '/apply/status'];
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: [...priv, ...priv.filter((x) => !x.startsWith('/api')).map((x) => `/*${x}`)] }],
    sitemap: `${base}/sitemap.xml`,
  };
}
