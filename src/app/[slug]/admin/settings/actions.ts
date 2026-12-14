'use server';
import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { db } from '@/db';
import { files, institutions } from '@/db/schema';
import { cleanRichInput, richToText, sanitizeRich } from '@/lib/rich-text';
import { requireMember } from '@/lib/tenant';
import { instBase } from '@/lib/paths';

const opt = z.string().trim().optional().transform((v) => v || null);

export async function saveSettings(slug: string, fd: FormData) {
  const { inst } = await requireMember(slug, ['admin']);
  const p = z.object({
    name: z.string().trim().min(2),
    nameEn: opt, address: opt, phone: opt, email: opt, eiin: opt, headName: opt,
    established: z.coerce.number().int().min(1800).max(2100).optional().or(z.literal('').transform(() => undefined)),
    heroTitle: z.string().trim().optional(),
    heroSubtitle: z.string().trim().optional(),
    headMessage: z.string().trim().optional(),
    paymentNote: z.string().optional(),
    officeHours: z.string().trim().max(300).optional(),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    logoFileId: z.string().optional(),
  }).parse(Object.fromEntries(fd));

  // বাণী এখন রিচ টেক্সট — নিরাপদ HTML রাখা হয়, সাথে সাধারণ লেখাও (পুরোনো জায়গাগুলোর জন্য)
  const rawHead = fd.get('headMessageHtml');
  const richHead = typeof rawHead === 'string' ? sanitizeRich(rawHead, 20000) : null;

  let logoFileId = inst.logoFileId;
  if (p.logoFileId) {
    const f = await db.query.files.findFirst({ where: and(eq(files.id, p.logoFileId), eq(files.institutionId, inst.id)) });
    if (f) logoFileId = f.id;
  }

  await db.update(institutions).set({
    name: p.name, nameEn: p.nameEn, address: p.address, phone: p.phone, email: p.email, eiin: p.eiin,
    headName: p.headName, established: p.established ?? null, logoFileId,
    site: {
      ...inst.site,
      heroTitle: p.heroTitle, heroSubtitle: p.heroSubtitle, headMessage: richHead !== null ? richToText(richHead) : p.headMessage, headMessageHtml: richHead ?? inst.site.headMessageHtml, paymentNote: cleanRichInput(p.paymentNote ?? '', 3000) || undefined, officeHours: p.officeHours, showResults: fd.get('showResults') === 'on',
      color: p.color ?? inst.site.color, admissionOpen: fd.get('admissionOpen') === 'on',
      headTitle: String(fd.get('headTitle') ?? '').replace(/\s+/g, ' ').trim().slice(0, 30) || undefined,
    },
  }).where(eq(institutions.id, inst.id));

  revalidatePath(`/${slug}`, 'layout');
  redirect(`${instBase(slug)}/admin/settings?saved=1`);
}
