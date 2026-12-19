import 'server-only';
import type { Metadata } from 'next';
import type { institutions } from '@/db/schema';
import { staticOrigin } from './origin';
import { instBase } from './paths';

type Inst = typeof institutions.$inferSelect & { logo?: { url: string | null } | null };

/** শেয়ারের ছবি */
export const ogImage = (slug: string) => ({ url: `/api/og/${encodeURIComponent(slug)}`, width: 1200, height: 630 });

/** পাবলিক পাতার মেটাডেটা — ফেসবুক/WhatsApp প্রিভিউ, গুগলের ক্যানোনিকাল ঠিকানা */
export function publicMeta(inst: Inst, slug: string, o: { path?: string; title?: string; description?: string | null } = {}): Metadata {
  const path = `${instBase(slug)}${o.path ?? ''}` || '/';
  const title = o.title ? `${o.title} · ${inst.name}` : inst.name;
  const description = (o.description ?? inst.site?.heroSubtitle ?? inst.address ?? '').replace(/\s+/g, ' ').trim().slice(0, 200) || undefined;
  const base = staticOrigin();
  return {
    ...(base ? { metadataBase: new URL(base) } : {}),
    title: { absolute: title }, description,
    alternates: { canonical: path },
    openGraph: { title, description, url: path, siteName: inst.name, images: [ogImage(slug)], locale: 'bn_BD', type: 'website' },
    twitter: { card: 'summary_large_image', title, description, images: [ogImage(slug).url] },
  };
}

/** গুগলের জন্য প্রতিষ্ঠানের পরিচয় (schema.org) — শুধু যা সেটিংসে আসলেই দেওয়া আছে */
export function orgJsonLd(inst: Inst, slug: string) {
  const base = staticOrigin() ?? '';
  const url = `${base}${instBase(slug)}` || undefined;
  const s = inst.site ?? {};
  const sameAs = [s.facebook, s.youtube].filter((x): x is string => Boolean(x && /^https?:\/\//.test(x)));
  const d: Record<string, unknown> = {
    '@context': 'https://schema.org', '@type': 'EducationalOrganization', name: inst.name,
    ...(inst.nameEn ? { alternateName: inst.nameEn } : {}),
    ...(url ? { url } : {}),
    ...(inst.logo?.url ? { logo: inst.logo.url } : {}),
    ...(inst.address ? { address: { '@type': 'PostalAddress', streetAddress: inst.address, addressCountry: 'BD' } } : {}),
    ...(inst.phone ? { telephone: inst.phone } : {}),
    ...(inst.email ? { email: inst.email } : {}),
    ...(inst.established ? { foundingDate: String(inst.established) } : {}),
    ...(sameAs.length ? { sameAs } : {}),
  };
  // </script> ভাঙা রোধ
  return JSON.stringify(d).replace(/</g, '\\u003c');
}
