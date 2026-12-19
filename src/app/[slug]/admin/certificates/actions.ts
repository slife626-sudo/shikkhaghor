'use server';

import { and, eq, ilike, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { db } from '@/db';
import { institutions, students } from '@/db/schema';
import { certificates } from '@/db/schema-extra';
import { CERT_KINDS, isCertKind, serialOf, verifyCode } from '@/lib/certificate';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';
import { errorText, UserError } from '@/lib/users';

const base = (slug: string) => `${instBase(slug)}/admin/certificates`;
const str = (fd: FormData, k: string, n = 300) => String(fd.get(k) ?? '').trim().slice(0, n);
const msg = (url: string, k: string, v: string) => `${url}${url.includes('?') ? '&' : '?'}${k}=${encodeURIComponent(v)}`;

/** সনদ ইস্যু — রেজিস্টারে ক্রমিক নম্বরসহ জমা, তারপর প্রিন্টের পাতা */
export async function issueCertificate(slug: string, back: string, fd: FormData) {
  const { inst, session } = await requireMember(slug, ['admin']);
  let url = '';
  try {
    const kind = str(fd, 'kind');
    if (!isCertKind(kind)) throw new UserError('সনদের ধরন বাছাই করুন');
    const studentId = str(fd, 'studentId', 60);
    const [s] = studentId ? await db.select({ id: students.id }).from(students).where(and(eq(students.id, studentId), eq(students.institutionId, inst.id))) : [];
    const body = String(fd.get('body') ?? '').replace(/\r\n/g, '\n').trim().slice(0, 6000);
    if (body.length < 20) throw new UserError('সনদের লেখা খুব ছোট');
    if (body.includes('………')) throw new UserError('লেখায় এখনো ফাঁকা ঘর (………) আছে — পূরণ করুন বা মুছে দিন');
    const issuedOn = str(fd, 'issuedOn', 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(issuedOn)) throw new UserError('তারিখ সঠিক নয়');
    const year = +issuedOn.slice(0, 4);
    const data: Record<string, string> = {};
    for (const k of ['name', 'father', 'class', 'section', 'roll', 'id', 'session', 'exam', 'result']) { const v = str(fd, `f_${k}`, 150); if (v) data[k] = v; }
    if (!data.name) throw new UserError('শিক্ষার্থীর নাম দিন');
    const title = str(fd, 'title', 80) || CERT_KINDS.find((k) => k.key === kind)!.title;
    const prefix = serialOf(kind, year, 0).slice(0, -4);
    let id = '';
    for (let attempt = 0; attempt < 3 && !id; attempt++) {
      const [{ n }] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(certificates)
        .where(and(eq(certificates.institutionId, inst.id), ilike(certificates.serial, `${prefix}%`)));
      try {
        const [row] = await db.insert(certificates).values({
          institutionId: inst.id, studentId: s?.id ?? null, kind, serial: serialOf(kind, year, n + 1 + attempt), code: verifyCode(),
          title, body, data, issuedOn, issuedBy: session.uid,
        }).returning();
        id = row.id;
      } catch (e) {
        if (attempt === 2) throw e;
      }
    }
    // ছাড়পত্র হলে চাইলে শিক্ষার্থী "প্রতিষ্ঠান ছেড়েছে"
    if (kind === 'transfer' && s && fd.get('markLeft') === 'on') {
      await db.update(students).set({ status: 'left' }).where(and(eq(students.id, s.id), eq(students.institutionId, inst.id)));
    }
    url = `${base(slug)}/${id}?ok=issued`;
  } catch (e) {
    url = msg(back.startsWith(base(slug)) ? back : base(slug), 'e', errorText(e));
  }
  revalidatePath(base(slug));
  redirect(url);
}

/** বাতিল — রেকর্ড থাকে, যাচাইয়ের পাতায় "বাতিল" দেখায় */
export async function voidCertificate(slug: string, id: string, fd: FormData) {
  const { inst } = await requireMember(slug, ['admin']);
  let url = `${base(slug)}/${id}`;
  try {
    const reason = str(fd, 'reason', 200);
    if (reason.length < 3) throw new UserError('বাতিলের কারণ লিখুন');
    const r = await db.update(certificates).set({ voidedAt: new Date(), voidReason: reason })
      .where(and(eq(certificates.id, id), eq(certificates.institutionId, inst.id))).returning();
    if (!r.length) throw new UserError('সনদ পাওয়া যায়নি');
    url = msg(url, 'ok', 'voided');
  } catch (e) {
    url = msg(url, 'e', errorText(e));
  }
  revalidatePath(base(slug));
  redirect(url);
}

/** সনদের লেখা (টেমপ্লেট) সেভ — ফাঁকা রাখলে ডিফল্ট */
export async function saveTemplates(slug: string, fd: FormData) {
  const { inst } = await requireMember(slug, ['admin']);
  const t: Record<string, string> = {};
  for (const k of CERT_KINDS) { const v = String(fd.get(`t_${k.key}`) ?? '').replace(/\r\n/g, '\n').trim().slice(0, 5000); if (v) t[k.key] = v; }
  const json = JSON.stringify({ certTemplates: t });
  await db.update(institutions).set({
    site: sql`jsonb_set(coalesce(${institutions.site}, '{}'::jsonb), '{config}', coalesce(${institutions.site}->'config', '{}'::jsonb) || ${json}::jsonb)`,
  }).where(eq(institutions.id, inst.id));
  revalidatePath(base(slug));
  redirect(`${base(slug)}/templates?ok=saved`);
}
