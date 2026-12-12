'use server';
import { and, eq, gte, sql } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { db, withTx } from '@/db';
import { admissionApplications, classes } from '@/db/schema';
import { nextNumber } from '@/lib/fees';
import { normalizePhone, todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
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
    if (!cls) throw new UserError('শ্রেণি পাওয়া যায়নি');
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
