'use server';
import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { db, withTx } from '@/db';
import { donations, donors, students } from '@/db/schema';
import { nextNumber } from '@/lib/fees';
import { normalizePhone, todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';
import { errorText, UserError } from '@/lib/users';

export async function addDonation(slug: string, fd: FormData) {
  const { inst, session } = await requireMember(slug, ['admin', 'accountant']);
  let error = '', id = '';
  try {
    const p = z.object({
      donorName: z.string().trim().min(2, 'দাতার নাম দিন').max(80),
      phone: z.string().optional(),
      fund: z.enum(['lillah', 'zakat', 'sadaqah', 'general']),
      amount: z.coerce.number().int().positive('টাকার পরিমাণ দিন'),
      method: z.string().max(20),
      trxId: z.string().trim().max(40).optional(),
      receivedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      note: z.string().trim().max(200).optional(),
    }).parse(Object.fromEntries(fd));
    if (p.receivedOn > todayBD()) throw new UserError('ভবিষ্যতের তারিখ দেওয়া যাবে না');
    const phone = p.phone ? normalizePhone(p.phone) : '';
    id = await withTx(async (tx) => {
      // একই মোবাইলের দাতা আগে থাকলে তাঁর সাথেই যুক্ত হয় — পরে কে কত দিয়েছেন দেখা যাবে
      let donorId: string | null = null;
      if (phone.length >= 10) {
        const [d] = await tx.select().from(donors).where(and(eq(donors.institutionId, inst.id), eq(donors.phone, phone))).limit(1);
        donorId = d?.id ?? (await tx.insert(donors).values({ institutionId: inst.id, name: p.donorName, phone }).returning())[0].id;
      }
      const year = p.receivedOn.slice(0, 4);
      const n = await nextNumber(tx, inst.id, `donation-${year}`);
      const [row] = await tx.insert(donations).values({
        institutionId: inst.id, donorId, donorName: p.donorName, fund: p.fund, amount: p.amount, method: p.method,
        trxId: p.trxId || null, receivedOn: p.receivedOn, receiptNo: `D-${year}-${String(n).padStart(5, '0')}`,
        note: p.note || null, receivedBy: session.uid,
      }).returning();
      return row.id;
    });
  } catch (e) {
    error = errorText(e);
  }
  revalidatePath(`/${slug}/admin`, 'layout');
  redirect(`${instBase(slug)}/admin/lillah?` + (error ? 'e=' + encodeURIComponent(error) : `ok=donation&r=${id}`));
}

/** লিল্লাহ বোর্ডিংয়ে যুক্ত/বাদ — যুক্ত হলে বেতনে ১০০% ছাড় */
export async function setLillah(slug: string, studentId: string, on: boolean) {
  const { inst } = await requireMember(slug, ['admin', 'accountant']);
  await db.update(students).set(on ? { isLillah: true, discountPct: 100 } : { isLillah: false, discountPct: 0 })
    .where(and(eq(students.id, studentId), eq(students.institutionId, inst.id)));
  revalidatePath(`/${slug}/admin`, 'layout');
  redirect(`${instBase(slug)}/admin/lillah?ok=member`);
}

export async function addLillahMember(slug: string, fd: FormData) {
  await setLillah(slug, String(fd.get('studentId') ?? ''), true);
}
