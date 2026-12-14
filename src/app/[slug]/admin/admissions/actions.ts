'use server';
import { cleanRichInput } from '@/lib/rich-text';
import { and, asc, eq, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { db } from '@/db';
import { getConfig } from '@/lib/config';
import { admissionApplications, institutions } from '@/db/schema';
import { admitAddress, DEFAULT_DOCS_LIST, DOC_KINDS, isIso, REVIEW } from '@/lib/admission';
import { todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { createStudent, studentSchema } from '@/lib/students';
import { permsFor } from '@/lib/perms-server';
import { requireMember } from '@/lib/tenant';
import { errorText, UserError } from '@/lib/users';

const back = (slug: string, path = '') => `${instBase(slug)}/admin/admissions${path}`;
const go = (url: string, ok: string, error: string) => redirect(url + (url.includes('?') ? '&' : '?') + (error ? 'e=' + encodeURIComponent(error) : 'ok=' + ok));

export async function admitApplication(slug: string, id: string, fd: FormData) {
  const { inst } = await requireMember(slug, ['admin']);
  let error = '', sid = '';
  // দুবার চাপলে দুবার ভর্তি না হয় — আগে অবস্থা বদলে নিই
  const [a] = await db.update(admissionApplications).set({ status: 'admitted' })
    .where(and(eq(admissionApplications.id, id), eq(admissionApplications.institutionId, inst.id), eq(admissionApplications.status, 'new'))).returning();
  try {
    if (!a) throw new UserError('এই আবেদন আগেই নিষ্পত্তি হয়েছে');
    const d = a.data;
    const s = await createStudent(inst.id, studentSchema.parse({
      name: a.studentName, nameEn: d.nameEn || undefined, gender: d.gender || 'male', sectionId: String(fd.get('sectionId') ?? ''),
      dob: d.dob || undefined, bloodGroup: d.blood || undefined, religion: d.religion || undefined,
      guardianName: a.guardianName, guardianPhone: a.phone, address: admitAddress(d) || undefined,
      discountPct: Number(fd.get('discountPct') ?? 0) || 0, photoFileId: d.photoId || '',
    }), { noInvoices: getConfig(inst.site, inst.type).entryMode });
    sid = s.id;
    await db.update(admissionApplications).set({ studentId: s.id }).where(eq(admissionApplications.id, a.id));
  } catch (e) {
    error = errorText(e);
    if (a) await db.update(admissionApplications).set({ status: 'new' }).where(eq(admissionApplications.id, a.id));
  }
  revalidatePath(`/${slug}`, 'layout');
  const from = String(fd.get('from') ?? '');
  if (from === 'detail') go(back(slug, `/${id}`), 'admitted' + (sid ? `&sid=${sid}` : ''), error);
  redirect(back(slug, '?') + (error ? 'e=' + encodeURIComponent(error) : `ok=admitted&sid=${sid}`));
}

export async function rejectApplication(slug: string, id: string, fd?: FormData) {
  const { inst } = await requireMember(slug, ['admin']);
  await db.update(admissionApplications).set({ status: 'rejected' })
    .where(and(eq(admissionApplications.id, id), eq(admissionApplications.institutionId, inst.id), eq(admissionApplications.status, 'new')));
  revalidatePath(`/${slug}`, 'layout');
  if (fd && String(fd.get('from') ?? '') === 'detail') go(back(slug, `/${id}`), 'rejected', '');
  redirect(back(slug, '?ok=rejected'));
}

/** আবেদন একেবারে মোছা (যেমন ভুল/পরীক্ষামূলক আবেদন) — ভর্তি হয়ে থাকলে শিক্ষার্থী থেকে যায়, শুধু আবেদনটা মোছে */
export async function deleteApplication(slug: string, id: string) {
  const pm = await permsFor(slug, ['admin']);
  if (!pm.canDelete) go(back(slug, `/${id}`), '', 'আবেদন মোছার অনুমতি আপনার নেই');
  await db.delete(admissionApplications).where(and(eq(admissionApplications.id, id), eq(admissionApplications.institutionId, pm.inst.id)));
  revalidatePath(`/${slug}`, 'layout');
  redirect(back(slug, '?ok=deleted'));
}

/** বাতিল আবেদন আবার "নতুন" করা */
export async function reopenApplication(slug: string, id: string) {
  const { inst } = await requireMember(slug, ['admin']);
  await db.update(admissionApplications).set({ status: 'new' })
    .where(and(eq(admissionApplications.id, id), eq(admissionApplications.institutionId, inst.id), eq(admissionApplications.status, 'rejected')));
  revalidatePath(`/${slug}`, 'layout');
  go(back(slug, `/${id}`), 'reopened', '');
}

/** যাচাইয়ের ফল, ভর্তি পরীক্ষার রোল/তারিখ/নম্বর আর অফিসের মন্তব্য */
export async function reviewApplication(slug: string, id: string, fd: FormData) {
  const { inst } = await requireMember(slug, ['admin']);
  let error = '';
  try {
    const t = (k: string, max = 120) => String(fd.get(k) ?? '').trim().slice(0, max);
    const review = t('review');
    if (!(review in REVIEW)) throw new UserError('ভুল অবস্থা');
    const roll = t('roll', 12).replace(/[০-৯]/g, (x) => String('০১২৩৪৫৬৭৮৯'.indexOf(x)));
    if (roll && !/^\d{1,6}$/.test(roll)) throw new UserError('রোল নম্বর শুধু সংখ্যা');
    if (roll) {
      const [dup] = await db.select({ id: admissionApplications.id }).from(admissionApplications)
        .where(and(eq(admissionApplications.institutionId, inst.id), sql`${admissionApplications.data}->>'roll' = ${roll}`, sql`${admissionApplications.id} <> ${id}`,
          sql`${admissionApplications.appNo} like ${'ADM-' + todayBD().slice(0, 4) + '-%'}`)).limit(1);
      if (dup) throw new UserError('এই রোল নম্বর এ বছর অন্য আবেদনে দেওয়া আছে');
    }
    const patch = { review, roll, testDate: t('testDate', 80), marks: t('marks', 20), remark: t('remark', 300) };
    const [u] = await db.update(admissionApplications).set({ data: sql`${admissionApplications.data} || ${JSON.stringify(patch)}::jsonb` })
      .where(and(eq(admissionApplications.id, id), eq(admissionApplications.institutionId, inst.id))).returning({ id: admissionApplications.id });
    if (!u) throw new UserError('আবেদন পাওয়া যায়নি');
  } catch (e) {
    error = errorText(e);
  }
  revalidatePath(`/${slug}`, 'layout');
  go(back(slug, `/${id}`), 'saved', error);
}

/** একটি শ্রেণির রোলবিহীন নতুন আবেদনগুলোতে জমার ক্রমে ভর্তি পরীক্ষার রোল বসানো */
export async function assignRolls(slug: string, fd: FormData) {
  const { inst } = await requireMember(slug, ['admin']);
  const classId = String(fd.get('classId') ?? '');
  const start = Math.max(1, Number(String(fd.get('start') ?? '1').replace(/[০-৯]/g, (x) => String('০১২৩৪৫৬৭৮৯'.indexOf(x)))) || 1);
  let n = 0, error = '';
  try {
    if (!classId) throw new UserError('শ্রেণি বাছাই করুন');
    const year = todayBD().slice(0, 4);
    const all = await db.select({ id: admissionApplications.id, data: admissionApplications.data }).from(admissionApplications)
      .where(and(eq(admissionApplications.institutionId, inst.id), sql`${admissionApplications.appNo} like ${'ADM-' + year + '-%'}`))
      .orderBy(asc(admissionApplications.createdAt));
    const used = new Set(all.map((a) => a.data.roll).filter(Boolean));
    const todo = await db.select({ id: admissionApplications.id, data: admissionApplications.data }).from(admissionApplications)
      .where(and(eq(admissionApplications.institutionId, inst.id), eq(admissionApplications.classId, classId), eq(admissionApplications.status, 'new'),
        sql`coalesce(${admissionApplications.data}->>'roll', '') = ''`))
      .orderBy(asc(admissionApplications.createdAt));
    let r = start;
    for (const a of todo) {
      while (used.has(String(r))) r++;
      await db.update(admissionApplications).set({ data: sql`${admissionApplications.data} || ${JSON.stringify({ roll: String(r) })}::jsonb` })
        .where(eq(admissionApplications.id, a.id));
      used.add(String(r)); r++; n++;
    }
  } catch (e) {
    error = errorText(e);
  }
  revalidatePath(`/${slug}`, 'layout');
  go(back(slug), `rolls&n=${n}`, error);
}

/** ফর্মের সেটিংস — institutions.site (jsonb)-তে থাকে */
export async function saveAdmissionSettings(slug: string, fd: FormData) {
  const { inst } = await requireMember(slug, ['admin']);
  let error = '';
  try {
    const t = (k: string, max = 2000) => String(fd.get(k) ?? '').trim().slice(0, max);
    const date = (k: string) => { const v = t(k, 10); if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new UserError('তারিখ ঠিক নেই'); return v || undefined; };
    const start = date('admissionStart');
    // আগের সেটিংসে শেষ তারিখ লেখা হিসেবে থাকলে, নতুন তারিখ না দিলে সেটাই থাকে
    const end = date('admissionDeadline') ?? (isIso(inst.site.admissionDeadline) ? undefined : inst.site.admissionDeadline);
    if (start && isIso(end) && start > end) throw new UserError('শুরুর তারিখ শেষ তারিখের পরে হতে পারে না');
    const docs = fd.getAll('docsRequired').map(String).filter((k) => DOC_KINDS.some((d) => d.key === k));
    const site = {
      ...inst.site,
      admissionOpen: fd.get('admissionOpen') === 'on',
      admissionSession: t('admissionSession', 40) || undefined,
      admissionStart: start,
      admissionDeadline: end,
      admissionTestDate: t('admissionTestDate', 80) || undefined,
      admissionNotice: cleanRichInput(fd.get('admissionNotice'), 4000) || undefined,
      admissionRules: t('admissionRules', 3000) || undefined,
      admissionBranches: t('admissionBranches', 500) || undefined,
      admissionFeeNote: cleanRichInput(fd.get('admissionFeeNote'), 3000) || undefined,
      admissionPhotoRequired: fd.get('admissionPhotoRequired') === 'on',
      admissionPhotoNote: t('admissionPhotoNote', 160) || undefined,
      admissionDocsRequired: docs,
      admissionPhotoUpload: fd.get('admissionPhotoUpload') === 'on',
      admissionAdmitWhen: fd.get('admissionAdmitWhen') === 'roll' ? ('roll' as const) : ('always' as const),
      admissionDocsUpload: fd.get('admissionDocsUpload') === 'on',
      // ডিফল্ট তালিকার সাথে হুবহু মিললে আলাদা করে রাখার দরকার নেই
      admissionDocsList: (() => { const v = t('admissionDocsList', 3000).split(/\r?\n/).map((x) => x.trim()).filter(Boolean).join('\n'); return v && v !== DEFAULT_DOCS_LIST.join('\n') ? v : undefined; })(),
    };
    await db.update(institutions).set({ site }).where(eq(institutions.id, inst.id));
  } catch (e) {
    error = errorText(e);
  }
  revalidatePath(`/${slug}`, 'layout');
  go(back(slug, '/settings'), 'saved', error);
}
