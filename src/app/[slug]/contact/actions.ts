'use server';

import { and, eq, sql } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { db } from '@/db';
import { feedback } from '@/db/schema-extra';
import { getConfig, pathEnabled } from '@/lib/config';
import { cleanCat, cleanMessage } from '@/lib/feedback';
import { normalizePhone } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { getInstitution } from '@/lib/tenant';
import { errorText, UserError } from '@/lib/users';

/** ওয়েবসাইটের যোগাযোগ পাতা থেকে বার্তা — লগইন ছাড়া, তাই নাম ও মোবাইল লাগে */
export async function submitWebFeedback(slug: string, fd: FormData) {
  const inst = await getInstitution(slug);
  const sent = `${instBase(slug)}/contact/sent`;
  // রোবটের জন্য লুকানো ঘর — মানুষ এটা দেখে না; পূরণ থাকলে কিছু জমা না করে "পৌঁছেছে" দেখায়
  if (String(fd.get('website') ?? '')) redirect(`${sent}?ok=1`);
  let url = sent;
  try {
    if (!inst || inst.status === 'suspended') throw new UserError('প্রতিষ্ঠান পাওয়া যায়নি');
    const cfg = getConfig(inst.site, inst.type);
    if (!pathEnabled(cfg, '/feedback') || !cfg.feedback.publicForm) throw new UserError('এই ফর্ম এখন বন্ধ আছে');
    const name = String(fd.get('name') ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
    const phone = normalizePhone(String(fd.get('phone') ?? ''));
    if (name.length < 2) throw new UserError('আপনার নাম লিখুন');
    if (!/^01\d{9}$/.test(phone)) throw new UserError('সঠিক মোবাইল নম্বর দিন (১১ সংখ্যা)');
    const m = cleanMessage(fd.get('message'));
    if (!m.ok) throw new UserError(m.error);
    const [{ n }] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(feedback)
      .where(and(eq(feedback.institutionId, inst.id), eq(feedback.source, 'web'), sql`${feedback.createdAt} > now() - interval '1 hour'`));
    if (n >= 30) throw new UserError('এখন অনেক বার্তা আসছে — কিছুক্ষণ পর আবার চেষ্টা করুন, অথবা ফোন করুন');
    const [{ same }] = await db.select({ same: sql<number>`count(*)`.mapWith(Number) }).from(feedback)
      .where(and(eq(feedback.institutionId, inst.id), eq(feedback.phone, phone), sql`${feedback.createdAt} > now() - interval '1 day'`));
    if (same >= 5) throw new UserError('এই নম্বর থেকে আজ অনেকগুলো বার্তা এসেছে — কাল আবার চেষ্টা করুন');
    await db.insert(feedback).values({
      institutionId: inst.id, source: 'web', category: cleanCat(fd.get('category')), message: m.text, name, phone,
    });
    url = `${sent}?ok=1`;
  } catch (e) {
    url = `${sent}?e=${encodeURIComponent(errorText(e))}`;
  }
  redirect(url);
}
