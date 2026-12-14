'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { isMissingTable } from '@/lib/db-ready';
import { cleanReason, safeBack } from '@/lib/fin-edit-engine';
import { cleanLines } from '@/lib/fin-lines';
import {
  editDonation, editLedger, editPayment, editTransfer, restoreTrash, trashDonation, trashLedger, trashTransfer, unvoidPayment,
} from '@/lib/fin-edit';
import { voidPayment } from '@/lib/finance';
import { parseTaka } from '@/lib/finance-engine';
import { instBase } from '@/lib/paths';
import { need, permsFor } from '@/lib/perms-server';
import { PAYMENT_METHODS } from '@/lib/terms';
import { errorText, UserError } from '@/lib/users';

/** টাকার লেনদেন সম্পাদনা / বাতিল / ফেরত — কে পারবেন তা কনফিগারেশন → অনুমতি থেকে */
export type EditKind = 'ledger' | 'transfer' | 'donation' | 'payment';
const KINDS: EditKind[] = ['ledger', 'transfer', 'donation', 'payment'];
const FUNDS = ['lillah', 'zakat', 'sadaqah', 'general'] as const;

const str = (fd: FormData, k: string, max = 200) => String(fd.get(k) ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const opt = (fd: FormData, k: string, max = 200) => str(fd, k, max) || null;
function money(fd: FormData) {
  const v = parseTaka(fd.get('amount'));
  if (v == null || !Number.isInteger(v) || v < 1) throw new UserError('টাকা সঠিক নয়');
  return v;
}
function methodOf(fd: FormData) {
  const m = str(fd, 'method', 20) || 'ক্যাশ';
  if (!(PAYMENT_METHODS as readonly string[]).includes(m)) throw new UserError('মাধ্যম সঠিক নয়');
  return m;
}

/** শেষে একই জায়গায় ফেরা: ভুল হলে e=…, ঠিক হলে ok=… */
function finish(slug: string, back: string, ok: string, error: string): never {
  revalidatePath(`/${slug}`, 'layout');
  redirect(back + (back.includes('?') ? '&' : '?') + (error ? 'e=' + encodeURIComponent(error) : 'ok=' + encodeURIComponent(ok)));
}
const msg = (e: unknown) => (e instanceof UserError ? e.message
  : isMissingTable(e) ? 'ডেটাবেস আপডেট বাকি — Neon-এ একবার neon-update-7.sql চালান' : errorText(e));

export async function saveEdit(slug: string, kind: EditKind, id: string, fd: FormData) {
  const here = `${instBase(slug)}/admin/finance/edit/${kind}/${id}`;
  const back = safeBack(fd.get('back'), here);
  const p = await permsFor(slug, ['admin', 'accountant']);
  const { inst, session } = p;
  let ok = '', error = '';
  try {
    if (!KINDS.includes(kind)) throw new UserError('ভুল ধরন');
    need(p, 'finEdit');
    const w = { institutionId: inst.id, userId: session.uid };
    let n = 0;
    if (kind === 'ledger') {
      let lines: ReturnType<typeof cleanLines> | undefined;
      if (fd.get('lines') != null) { try { lines = cleanLines(fd.get('lines')); } catch (e) { throw new UserError(e instanceof Error ? e.message : 'লাইন সঠিক নয়'); } }
      n = (await editLedger(w, id, {
        type: str(fd, 'type') === 'income' ? 'income' : 'expense', category: str(fd, 'category', 60), amount: lines?.length ? 1 : money(fd), method: methodOf(fd),
        entryDate: str(fd, 'date', 10), note: opt(fd, 'note'), payee: opt(fd, 'payee', 80),
      }, lines)).changed;
    } else if (kind === 'transfer') {
      n = await editTransfer(w, id, { from: str(fd, 'from', 40), to: str(fd, 'to', 40), amount: money(fd), date: str(fd, 'date', 10), note: opt(fd, 'note') });
    } else if (kind === 'donation') {
      const fund = FUNDS.find((f) => f === str(fd, 'fund'));
      if (!fund) throw new UserError('তহবিল বাছুন');
      n = await editDonation(w, id, {
        donorName: str(fd, 'donorName', 80), fund, amount: money(fd), method: methodOf(fd), trxId: opt(fd, 'trxId', 40),
        receivedOn: str(fd, 'date', 10), note: opt(fd, 'note'),
      });
    } else {
      n = await editPayment(w, id, { paidOn: str(fd, 'date', 10), method: methodOf(fd), trxId: opt(fd, 'trxId', 40), note: opt(fd, 'note') });
    }
    ok = n ? 'সংশোধন সেভ হয়েছে — আগের মান অডিট লগে আছে' : 'কিছু বদলানো হয়নি';
  } catch (e) { error = msg(e); }
  finish(slug, error ? here : back, ok, error);
}

export async function trashRecord(slug: string, kind: EditKind, id: string, fd: FormData) {
  const here = `${instBase(slug)}/admin/finance/edit/${kind}/${id}`;
  const back = safeBack(fd.get('back'), `${instBase(slug)}/admin/finance/trash`);
  const p = await permsFor(slug, ['admin', 'accountant']);
  const { inst, session } = p;
  let ok = '', error = '';
  try {
    if (!KINDS.includes(kind)) throw new UserError('ভুল ধরন');
    need(p, 'finVoid');
    const reason = cleanReason(fd.get('reason'));
    if (!reason) throw new UserError('বাতিলের কারণ লিখুন (অন্তত ৩ অক্ষর)');
    const w = { institutionId: inst.id, userId: session.uid };
    if (kind === 'payment') {
      const p = await voidPayment({ institutionId: inst.id, paymentId: id, reason, userId: session.uid });
      ok = `রসিদ ${p.receiptNo} বাতিল হয়েছে, টাকা আবার বকেয়ায় ফিরেছে`;
    } else {
      const label = kind === 'ledger' ? await trashLedger(w, id, reason) : kind === 'transfer' ? await trashTransfer(w, id, reason) : await trashDonation(w, id, reason);
      ok = `"${label}" বাতিল হয়েছে — বাতিল তালিকা থেকে ফেরত আনা যাবে`;
    }
  } catch (e) { error = msg(e); }
  finish(slug, error ? here : back, ok, error);
}

export async function restoreRecord(slug: string, trashId: string) {
  const back = `${instBase(slug)}/admin/finance/trash`;
  const p = await permsFor(slug, ['admin', 'accountant']);
  const { inst, session } = p;
  let ok = '', error = '';
  try {
    need(p, 'finVoid');
    const label = await restoreTrash({ institutionId: inst.id, userId: session.uid }, trashId);
    ok = `"${label}" ফেরত এসেছে — আবার হিসাবে ধরা হচ্ছে`;
  } catch (e) { error = msg(e); }
  finish(slug, back, ok, error);
}

export async function unvoidReceipt(slug: string, paymentId: string) {
  const back = `${instBase(slug)}/admin/finance/trash`;
  const p = await permsFor(slug, ['admin', 'accountant']);
  const { inst, session } = p;
  let ok = '', error = '';
  try {
    need(p, 'finVoid');
    const r = await unvoidPayment({ institutionId: inst.id, userId: session.uid }, paymentId);
    ok = `রসিদ ${r.receiptNo} ফেরত এসেছে — ৳${r.amount} আবার আদায় হিসেবে ধরা হচ্ছে`;
  } catch (e) { error = msg(e); }
  finish(slug, back, ok, error);
}
