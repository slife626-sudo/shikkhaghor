'use server';
import { and, eq, gte, sql } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { db, withTx } from '@/db';
import { admissionApplications, classes } from '@/db/schema';
import { DOC_KINDS, isIso, lines, parseApplication, phone11 } from '@/lib/admission';
import { copyToken, pickImage, storeImage } from '@/lib/admission-server';
import { nextNumber } from '@/lib/fees';
import { normalizePhone, todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { activeClasses, getConfig } from '@/lib/config';
import { getInstitution } from '@/lib/tenant';
import { errorText, UserError } from '@/lib/users';

/** ওয়েবসাইট থেকে ভর্তির আবেদন (লগইন লাগে না) */
export async function submitApplication(slug: string, fd: FormData) {
  const base = `${instBase(slug)}/apply`;
  const inst = await getInstitution(slug);
  if (!inst || inst.site.admissionOpen === false) redirect(base);
  if (String(fd.get('website') ?? '')) redirect(base); // বট
  let no = '', error = '';
  try {
    const p = z.object({
      studentName: z.string().trim().min(2, 'শিক্ষার্থীর নাম দিন').max(80),
      gender: z.enum(['male', 'female']),
      classId: z.string().uuid(),
      dob: z.string().optional(),
      guardianName: z.string().trim().min(2, 'অভিভাবকের নাম দিন').max(80),
      phone: z.string().transform(normalizePhone).pipe(z.string().regex(/^01\d{9}$/, 'মোবাইল নম্বর ১১ সংখ্যার হতে হবে')),
      address: z.string().trim().max(200).optional(),
      prevSchool: z.string().trim().max(120).optional(),
      note: z.string().trim().max(500).optional(),
    }).parse(Object.fromEntries(fd));
    const cls = await db.query.classes.findFirst({ where: and(eq(classes.id, p.classId), eq(classes.institutionId, inst.id)) });
    if (!cls || getConfig(inst.site, inst.type).inactiveClasses.includes(cls.id)) throw new UserError('শ্রেণি পাওয়া যায়নি');
    // একই নম্বর থেকে দিনে ৫টার বেশি আবেদন নয় (অপব্যবহার ঠেকাতে)
    const [{ n }] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(admissionApplications)
      .where(and(eq(admissionApplications.institutionId, inst.id), eq(admissionApplications.phone, p.phone), gte(admissionApplications.createdAt, new Date(Date.now() - 86400000))));
    if (n >= 5) throw new UserError('এই নম্বর থেকে আজ অনেকগুলো আবেদন জমা হয়েছে — প্রতিষ্ঠানে যোগাযোগ করুন');
    const year = todayBD().slice(0, 4);
    no = await withTx(async (tx) => {
      const k = await nextNumber(tx, inst.id, `application-${year}`);
      const appNo = `ADM-${year}-${String(k).padStart(4, '0')}`;
      await tx.insert(admissionApplications).values({
        institutionId: inst.id, appNo, classId: cls.id, studentName: p.studentName, guardianName: p.guardianName, phone: p.phone,
        data: { gender: p.gender, dob: p.dob ?? '', address: p.address ?? '', prevSchool: p.prevSchool ?? '', note: p.note ?? '' },
      });
      return appNo;
    });
  } catch (e) {
    error = errorText(e);
  }
  redirect(base + (error ? '?e=' + encodeURIComponent(error) : '?no=' + encodeURIComponent(no)));
}

/**
 * নতুন পূর্ণাঙ্গ ভর্তি ফর্ম। ফর্মের লেখা যাতে হারিয়ে না যায়, তাই redirect না করে ফলাফল ফেরত দেয়:
 * ভুল হলে {error, field}, সফল হলে {url} — কপির পাতা।
 */
export async function submitAdmission(slug: string, fd: FormData): Promise<{ error?: string; field?: string; url?: string }> {
  const inst = await getInstitution(slug);
  if (!inst || inst.status === 'suspended') return { error: 'প্রতিষ্ঠান পাওয়া যায়নি' };
  const s = inst.site;
  const today = todayBD();
  if (s.admissionOpen === false) return { error: 'এই মুহূর্তে অনলাইনে ভর্তির আবেদন বন্ধ আছে' };
  if (isIso(s.admissionStart) && today < s.admissionStart) return { error: 'আবেদন এখনো শুরু হয়নি' };
  if (isIso(s.admissionDeadline) && today > s.admissionDeadline) return { error: 'আবেদনের শেষ তারিখ পেরিয়ে গেছে' };
  if (String(fd.get('website') ?? '')) return { error: 'আবেদন গ্রহণ করা যায়নি' }; // বট

  try {
    // নিষ্ক্রিয় শ্রেণিতে আবেদন নেওয়া হয় না
    const cls = activeClasses(await db.select({ id: classes.id }).from(classes).where(eq(classes.institutionId, inst.id)), getConfig(inst.site, inst.type));
    const raw: Record<string, string> = {};
    for (const [k, v] of fd.entries()) if (typeof v === 'string') raw[k] = v;
    const p = parseApplication(raw, { today, branches: lines(s.admissionBranches), classIds: cls.map((c) => c.id) });
    if (!p.ok) return { error: p.error, field: p.field };

    // ছবি ও কাগজ — আগে সব যাচাই, তারপর আপলোড
    // আপলোড বন্ধ থাকলে ফাইল নেওয়াই হয় না (কেউ জোর করে পাঠালেও)
    const photoOn = s.admissionPhotoUpload !== false, docsOn = s.admissionDocsUpload === true;
    const photo = photoOn ? pickImage(fd, 'photo', 'শিক্ষার্থীর ছবি') : null;
    if (photoOn && !photo && s.admissionPhotoRequired !== false) return { error: 'শিক্ষার্থীর ছবি দিন', field: 'photo' };
    const docs = docsOn ? DOC_KINDS.map((k) => ({ k: k.key, f: pickImage(fd, 'doc_' + k.key, k.label) })) : [];
    for (const need of docsOn ? s.admissionDocsRequired ?? [] : []) {
      const d = docs.find((x) => x.k === need);
      if (d && !d.f) return { error: `${DOC_KINDS.find((k) => k.key === need)!.label} — ছবি দিন`, field: 'doc_' + need };
    }

    // একই নম্বর থেকে দিনে ৫টার বেশি আবেদন নয় (অপব্যবহার ঠেকাতে)
    const [{ n }] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(admissionApplications)
      .where(and(eq(admissionApplications.institutionId, inst.id), eq(admissionApplications.phone, p.phone), gte(admissionApplications.createdAt, new Date(Date.now() - 86400000))));
    if (n >= 5) return { error: 'এই নম্বর থেকে আজ অনেকগুলো আবেদন জমা হয়েছে — প্রতিষ্ঠানে যোগাযোগ করুন' };

    const year = today.slice(0, 4);
    const created = await withTx(async (tx) => {
      const k = await nextNumber(tx, inst.id, `application-${year}`);
      const appNo = `ADM-${year}-${String(k).padStart(4, '0')}`;
      const [row] = await tx.insert(admissionApplications).values({
        institutionId: inst.id, appNo, classId: p.classId, studentName: p.studentName, guardianName: p.guardianName, phone: p.phone,
        data: { ...p.data, address: [p.data.perVillage, p.data.perPost, p.data.perThana, p.data.perDistrict].filter(Boolean).join(', '), prevSchool: p.data.prevInst ?? '', form: 'v2' },
      }).returning({ id: admissionApplications.id, appNo: admissionApplications.appNo });
      return row;
    });

    // ফাইল আপলোড আবেদন জমার পরে — আপলোডে সমস্যা হলেও আবেদন হারায় না
    const extra: Record<string, string> = {};
    try {
      if (photo) { const r = await storeImage(inst.id, created.appNo, 'photo', photo); extra.photoId = r.id; extra.photoUrl = r.url; }
      for (const d of docs) if (d.f) { const r = await storeImage(inst.id, created.appNo, d.k, d.f); extra['docId_' + d.k] = r.id; extra['doc_' + d.k] = r.url; }
    } catch {
      extra.uploadFailed = 'yes';
    }
    if (Object.keys(extra).length) {
      await db.update(admissionApplications).set({ data: sql`${admissionApplications.data} || ${JSON.stringify(extra)}::jsonb` })
        .where(eq(admissionApplications.id, created.id));
    }
    return { url: `${instBase(slug)}/apply/copy?t=${copyToken(created.id)}&new=1` };
  } catch (e) {
    return { error: errorText(e) };
  }
}

/** আবেদন নম্বর + মোবাইল দিয়ে আবেদন খোঁজা → কপি / প্রবেশপত্রের পাতা */
export async function findApplication(slug: string, fd: FormData) {
  const base = `${instBase(slug)}/apply/status`;
  const inst = await getInstitution(slug);
  if (!inst) redirect(base);
  const no = String(fd.get('no') ?? '').trim().toUpperCase().replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)));
  const ph = phone11(String(fd.get('phone') ?? ''));
  const [a] = no && ph ? await db.select({ id: admissionApplications.id }).from(admissionApplications)
    .where(and(eq(admissionApplications.institutionId, inst.id), eq(admissionApplications.appNo, no), eq(admissionApplications.phone, ph))).limit(1) : [];
  if (!a) redirect(base + '?e=' + encodeURIComponent('এই আবেদন নম্বর ও মোবাইল নম্বরে কোনো আবেদন পাওয়া যায়নি'));
  redirect(`${instBase(slug)}/apply/copy?t=${copyToken(a.id)}`);
}
