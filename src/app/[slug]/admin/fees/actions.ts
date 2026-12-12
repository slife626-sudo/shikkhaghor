'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { generateTuition } from '@/lib/fees';
import { requireMember } from '@/lib/tenant';
import { instBase } from '@/lib/paths';

export async function generateMonth(slug: string, year: number, month: number) {
  const { inst } = await requireMember(slug, ['admin', 'accountant']);
  if (!(month >= 1 && month <= 12)) throw new Error('ভুল মাস');
  const n = await generateTuition(inst.id, year, month);
  revalidatePath(`/${slug}/admin`, 'layout');
  redirect(`${instBase(slug)}/admin/fees?made=${n}`);
}
