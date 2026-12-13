'use server';
import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { db } from '@/db';
import { files, institutions, type SiteSettings } from '@/db/schema';
import { instBase } from '@/lib/paths';
import { ascii, httpsUrl, mapSrc, parseEvents, parseYearly, splitLines } from '@/lib/site';
import { requireMember } from '@/lib/tenant';

const back = (slug: string) => `${instBase(slug)}/admin/settings/website`;
const str = (fd: FormData, k: string, max = 200) => String(fd.get(k) ?? '').trim().slice(0, max);
const num = (fd: FormData, k: string, max: number) => {
  const v = ascii(str(fd, k)).replace(/[,%\s]/g, '');
  if (!v) return undefined;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > max) throw new Error(`"${str(fd, k)}" সংখ্যাটা সঠিক নয়`);
  return n;
};

async function finish(slug: string, fn: () => Promise<string>) {
  let msg = '', err = '';
  try { msg = await fn(); } catch (e) { err = e instanceof Error ? e.message : 'সেভ হয়নি'; }
  revalidatePath(`/${slug}`, 'layout');
  redirect(back(slug) + (err ? `?e=${encodeURIComponent(err)}` : `?ok=${encodeURIComponent(msg)}`));
}

async function imageUrl(institutionId: string, fileId: string) {
  if (!fileId) return null;
  const f = await db.query.files.findFirst({ where: and(eq(files.id, fileId), eq(files.institutionId, institutionId)) });
  if (!f?.url || f.kind !== 'image') throw new Error('ছবি পাওয়া যায়নি — আবার আপলোড করুন');
  return { id: f.id, url: f.url };
}

/** ওয়েবসাইটের বিষয়বস্তু — সব lines ফরম্যাটে: প্রতি লাইনে এক জিনিস, অংশগুলো | দিয়ে আলাদা */
export async function saveWebsite(slug: string, fd: FormData) {
  const { inst } = await requireMember(slug, ['admin']);
  await finish(slug, async () => {
    const mapRaw = str(fd, 'mapEmbed', 2000);
    const map = mapRaw ? mapSrc(mapRaw) : '';
    if (mapRaw && !map) throw new Error('ম্যাপের লিংক Google Maps-এর "Embed a map" থেকে নিন (https://www.google.com/maps/embed?… দিয়ে শুরু)');
    const fb = str(fd, 'facebook', 300), yt = str(fd, 'youtube', 300);
    if ((fb && !httpsUrl(fb)) || (yt && !httpsUrl(yt))) throw new Error('ফেসবুক/ইউটিউবের লিংক https:// দিয়ে শুরু হতে হবে');
    const photo = await imageUrl(inst.id, str(fd, 'headPhotoFileId'));

    const next: SiteSettings = {
      ...inst.site,
      tickerOn: fd.get('tickerOn') !== 'off',
      tickerSource: (['notices', 'custom', 'both'] as const).find((x) => x === str(fd, 'tickerSource')) ?? 'notices',
      tickerLabel: str(fd, 'tickerLabel', 20) || undefined,
      tickerLines: str(fd, 'tickerLines', 2000) || undefined,
      tickerSpeed: (['slow', 'normal', 'fast'] as const).find((x) => x === str(fd, 'tickerSpeed')) ?? 'normal',
      heroBadge: str(fd, 'heroBadge', 80) || undefined,
      resultsLabel: str(fd, 'resultsLabel', 40) || undefined,
      resultsHeadline: str(fd, 'resultsHeadline', 120) || undefined,
      stats: { teachers: num(fd, 'teachers', 100000), hafez: num(fd, 'hafez', 100000), passRate: num(fd, 'passRate', 100) },
      values: splitLines(str(fd, 'values', 2000), 2, 4).map(([title, text]) => ({ title: title.slice(0, 40), text: text.slice(0, 120) })),
      programs: splitLines(str(fd, 'programs', 4000), 3, 8).map(([name, level, text]) => ({ name: name.slice(0, 40), level: level.slice(0, 40), text: text.slice(0, 200) })),
      features: splitLines(str(fd, 'features', 4000), 2, 9).map(([title, text]) => ({ title: title.slice(0, 50), text: text.slice(0, 160) })),
      events: parseEvents(str(fd, 'events', 3000)),
      yearlyResults: parseYearly(str(fd, 'yearly', 500)),
      admissionSession: str(fd, 'admissionSession', 60) || undefined,
      admissionDeadline: str(fd, 'admissionDeadline', 40) || undefined,
      mapEmbed: map || undefined,
      facebook: fb || undefined,
      youtube: yt || undefined,
      headPhotoUrl: fd.get('removeHeadPhoto') === 'on' ? undefined : photo?.url ?? inst.site.headPhotoUrl,
    };
    await db.update(institutions).set({ site: next }).where(eq(institutions.id, inst.id));
    return 'ওয়েবসাইট আপডেট হয়েছে';
  });
}

export async function addGalleryPhoto(slug: string, fd: FormData) {
  const { inst } = await requireMember(slug, ['admin']);
  await finish(slug, async () => {
    const gallery = inst.site.gallery ?? [];
    if (gallery.length >= 12) throw new Error('গ্যালারিতে সর্বোচ্চ ১২টা ছবি — আগে একটা সরান');
    const photo = await imageUrl(inst.id, str(fd, 'fileId'));
    if (!photo) throw new Error('আগে ছবি বাছাই করুন, আপলোড শেষ হলে যোগ করুন চাপুন');
    if (gallery.some((g) => g.fileId === photo.id)) throw new Error('এই ছবি আগেই আছে');
    await db.update(institutions).set({ site: { ...inst.site, gallery: [...gallery, { fileId: photo.id, url: photo.url, caption: str(fd, 'caption', 60) }] } })
      .where(eq(institutions.id, inst.id));
    return 'ছবি যোগ হয়েছে';
  });
}

export async function removeGalleryPhoto(slug: string, fileId: string) {
  const { inst } = await requireMember(slug, ['admin']);
  await finish(slug, async () => {
    await db.update(institutions).set({ site: { ...inst.site, gallery: (inst.site.gallery ?? []).filter((g) => g.fileId !== fileId) } })
      .where(eq(institutions.id, inst.id));
    return 'ছবি সরানো হয়েছে';
  });
}

export async function moveGalleryPhoto(slug: string, fileId: string, dir: -1 | 1) {
  const { inst } = await requireMember(slug, ['admin']);
  await finish(slug, async () => {
    const g = [...(inst.site.gallery ?? [])];
    const i = g.findIndex((x) => x.fileId === fileId), j = i + dir;
    if (i < 0 || j < 0 || j >= g.length) return 'ক্রম বদলায়নি';
    [g[i], g[j]] = [g[j], g[i]];
    await db.update(institutions).set({ site: { ...inst.site, gallery: g } }).where(eq(institutions.id, inst.id));
    return 'ক্রম বদলেছে';
  });
}
