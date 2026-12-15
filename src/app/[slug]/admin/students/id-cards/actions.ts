'use server';

import { and, eq, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { db } from '@/db';
import { files, institutions } from '@/db/schema';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';

/** আইডি কার্ডের সেটিং: স্বাক্ষরের ছবি, পদবি, মেয়াদ, ভাষা */
export async function saveIdCard(slug: string, back: string, fd: FormData) {
  const { inst } = await requireMember(slug, ['admin']);
  const old = inst.site.idCard ?? {};
  const str = (k: string, n: number) => String(fd.get(k) ?? '').trim().slice(0, n);
  let signFileId = old.signFileId, signUrl = old.signUrl;
  const picked = str('signFileId', 60);
  if (picked) {
    const f = await db.query.files.findFirst({ where: and(eq(files.id, picked), eq(files.institutionId, inst.id)) });
    if (f?.url) { signFileId = f.id; signUrl = f.url; }
  }
  if (fd.get('removeSign') === 'on') { signFileId = undefined; signUrl = undefined; }
  const card = {
    signFileId, signUrl, signTitle: str('signTitle', 40) || undefined, validTill: str('validTill', 40) || undefined,
    lang: fd.get('lang') === 'en' ? 'en' as const : 'bn' as const, blood: fd.get('blood') === 'on',
  };
  await db.update(institutions)
    .set({ site: sql`jsonb_set(coalesce(${institutions.site}, '{}'::jsonb), '{idCard}', ${JSON.stringify(card)}::jsonb)` })
    .where(eq(institutions.id, inst.id));
  revalidatePath(`/${slug}`, 'layout');
  const url = back.startsWith('?') || back === '' ? back : '';
  redirect(`${instBase(slug)}/admin/students/id-cards${url}${url ? '&' : '?'}saved=1`);
}
