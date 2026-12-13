'use server';
import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { db } from '@/db';
import { saLeaves } from '@/db/schema-staff';
import { getConfig } from '@/lib/config';
import { instBase } from '@/lib/paths';
import { addLeave, clearStaffCookie, currentMember, loginWithPin, punch, type PunchResult } from '@/lib/staff-att';
import { getInstitution } from '@/lib/tenant';
import { errorText } from '@/lib/users';

const page = (slug: string) => `${instBase(slug)}/checkin`;
const digits = (s: string) => s.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d))).trim();

async function inst(slug: string) {
  const i = await getInstitution(slug);
  if (!i || i.status === 'suspended') redirect('/');
  return i;
}

/** কোড + PIN দিয়ে এই মোবাইল নিবন্ধন */
export async function staffLogin(slug: string, fd: FormData) {
  const i = await inst(slug);
  let error = '';
  try {
    await loginWithPin(i, digits(String(fd.get('code') ?? '')), digits(String(fd.get('pin') ?? '')));
  } catch (e) {
    error = errorText(e);
  }
  redirect(page(slug) + (error ? '?e=' + encodeURIComponent(error) : ''));
}

export async function staffLogout(slug: string) {
  await clearStaffCookie(await inst(slug));
  redirect(page(slug));
}

/** চেক-ইন / চেক-আউট — সময় ও দূরত্ব সার্ভারে যাচাই হয় */
export async function punchAction(slug: string, type: 'in' | 'out', lat: number, lng: number, acc: number): Promise<PunchResult> {
  try {
    const i = await inst(slug);
    const who = await currentMember(i);
    if (!who) return { ok: false, message: 'আবার লগইন করুন' };
    const r = await punch(i, who.m, type === 'out' ? 'out' : 'in', Number(lat), Number(lng), Number(acc));
    revalidatePath(page(slug));
    return r;
  } catch (e) {
    return { ok: false, message: errorText(e) };
  }
}

export async function applyLeave(slug: string, fd: FormData) {
  const i = await inst(slug);
  let msg = '', error = '';
  try {
    const who = await currentMember(i);
    if (!who) throw new Error('আবার লগইন করুন');
    if (!getConfig(i.site, i.type).staffAtt.selfLeave) throw new Error('নিজে ছুটির আবেদন বন্ধ আছে — অফিসে যোগাযোগ করুন');
    const from = String(fd.get('from') ?? ''), to = String(fd.get('to') ?? '') || from;
    const n = await addLeave(i, who.m, { type: String(fd.get('type') ?? ''), from, to, reason: String(fd.get('reason') ?? '').trim(), status: 'pending' });
    msg = `আবেদন জমা হয়েছে (${n} কর্মদিবস) — অনুমোদনের অপেক্ষায়`;
  } catch (e) {
    error = errorText(e);
  }
  redirect(page(slug) + '?' + (error ? 'le=' + encodeURIComponent(error) : 'lok=' + encodeURIComponent(msg)) + '#leave');
}

export async function cancelLeave(slug: string, id: string) {
  const i = await inst(slug);
  const who = await currentMember(i);
  if (who && /^[0-9a-f-]{36}$/.test(id)) {
    await db.delete(saLeaves).where(and(eq(saLeaves.id, id), eq(saLeaves.memberId, who.m.id), eq(saLeaves.status, 'pending')));
  }
  redirect(page(slug) + '?lok=' + encodeURIComponent('আবেদন বাতিল হয়েছে') + '#leave');
}
