'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { db } from '@/db';
import { ledgerEntries } from '@/db/schema';
import { trashLedger } from '@/lib/fin-edit';
import { todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { need, permsFor } from '@/lib/perms-server';
import { requireMember } from '@/lib/tenant';
import { errorText, UserError } from '@/lib/users';

export async function addEntry(slug: string, fd: FormData) {
  const { inst, session } = await requireMember(slug, ['admin', 'accountant']);
  let error = '', ym = todayBD().slice(0, 7);
  try {
    const p = z.object({
      type: z.enum(['income', 'expense']),
      category: z.string().trim().min(2, 'খাত লিখুন').max(60),
      amount: z.coerce.number().int().positive('টাকার পরিমাণ দিন'),
      entryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      method: z.string().max(20),
      note: z.string().trim().max(200).optional(),
    }).parse(Object.fromEntries(fd));
    if (p.entryDate > todayBD()) throw new UserError('ভবিষ্যতের তারিখ দেওয়া যাবে না');
    await db.insert(ledgerEntries).values({ ...p, note: p.note || null, institutionId: inst.id, createdBy: session.uid });
    ym = p.entryDate.slice(0, 7);
  } catch (e) {
    error = errorText(e);
  }
  revalidatePath(`/${slug}/admin`, 'layout');
  redirect(`${instBase(slug)}/admin/accounts?m=${ym}&` + (error ? 'e=' + encodeURIComponent(error) : 'ok=1'));
}

/** পুরোনো "মুছুন" — এখন চিরতরে মোছে না, কারণসহ বাতিল তালিকায় যায় (অনুমতি: কনফিগারেশন → অনুমতি) */
export async function deleteEntry(slug: string, id: string, ym: string) {
  const p = await permsFor(slug, ['admin', 'accountant']);
  let error = '';
  try {
    need(p, 'finVoid');
    await trashLedger({ institutionId: p.inst.id, userId: p.session.uid }, id, 'আয়-ব্যয় পাতা থেকে মোছা');
  } catch (e) { error = errorText(e); }
  revalidatePath(`/${slug}/admin`, 'layout');
  redirect(`${instBase(slug)}/admin/accounts?m=${encodeURIComponent(ym)}&` + (error ? 'e=' + encodeURIComponent(error) : 'ok=1'));
}
