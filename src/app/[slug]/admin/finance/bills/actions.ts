'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { cancelBill, createBill, payBill, voidBillPayment } from '@/lib/bills';
import { isMissingTable } from '@/lib/db-ready';
import { cleanReason } from '@/lib/fin-edit-engine';
import { cleanLines } from '@/lib/fin-lines';
import { parseTaka } from '@/lib/finance-engine';
import { todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { need, permsFor } from '@/lib/perms-server';
import { PAYMENT_METHODS } from '@/lib/terms';
import { errorText, UserError } from '@/lib/users';

const B = (slug: string) => `${instBase(slug)}/admin/finance/bills`;
const str = (fd: FormData, k: string, max = 200) => String(fd.get(k) ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const msg = (e: unknown) => (isMissingTable(e) ? 'ডেটাবেস আপডেট বাকি — Neon-এ একবার neon-update-8.sql চালান' : errorText(e));
function done(slug: string, url: string, ok: string, error: string): never {
  revalidatePath(`/${slug}`, 'layout');
  redirect(url + (url.includes('?') ? '&' : '?') + (error ? 'e=' + encodeURIComponent(error) : 'ok=' + encodeURIComponent(ok)));
}

export async function addBill(slug: string, fd: FormData) {
  const { inst, session } = await permsFor(slug, ['admin', 'accountant']);
  let id = '', error = '';
  try {
    let lines;
    try { lines = cleanLines(fd.get('lines')); } catch (e) { throw new UserError(e instanceof Error ? e.message : 'লাইন সঠিক নয়'); }
    const pid = str(fd, 'partyId', 40);
    const b = await createBill({ institutionId: inst.id, userId: session.uid }, {
      partyId: pid && pid !== 'new' ? pid : null, partyName: str(fd, 'partyName', 80), phone: str(fd, 'phone', 20), address: str(fd, 'address', 160),
      category: str(fd, 'category', 60), date: str(fd, 'date', 10) || todayBD(), dueDate: str(fd, 'dueDate', 10) || null, lines, note: str(fd, 'note') || null,
    });
    id = b.id;
  } catch (e) { error = msg(e); }
  if (error) done(slug, B(slug), '', error);
  done(slug, `${B(slug)}/${id}`, 'বিল তৈরি হয়েছে', '');
}

export async function takeBillPayment(slug: string, billId: string, fd: FormData) {
  const { inst, session } = await permsFor(slug, ['admin', 'accountant']);
  let ok = '', error = '', pid = '';
  try {
    const amount = parseTaka(fd.get('amount'));
    const m = str(fd, 'method', 20) || 'ক্যাশ';
    if (!(PAYMENT_METHODS as readonly string[]).includes(m)) throw new UserError('মাধ্যম সঠিক নয়');
    const p = await payBill({ institutionId: inst.id, userId: session.uid }, billId, {
      amount: Number(amount), method: m, trxId: str(fd, 'trxId', 40) || null, paidOn: str(fd, 'paidOn', 10) || todayBD(), note: str(fd, 'note') || null,
    });
    ok = `৳${p.amount} আদায় হয়েছে — রসিদ ${p.receiptNo}`;
    pid = p.id;
  } catch (e) { error = msg(e); }
  done(slug, `${B(slug)}/${billId}` + (pid ? `?r=${pid}` : ''), ok, error);
}

export async function voidBillReceipt(slug: string, billId: string, payId: string, fd: FormData) {
  const pm = await permsFor(slug, ['admin', 'accountant']);
  let ok = '', error = '';
  try {
    need(pm, 'finVoid');
    const reason = cleanReason(fd.get('reason'));
    if (!reason) throw new UserError('বাতিলের কারণ লিখুন');
    const r = await voidBillPayment({ institutionId: pm.inst.id, userId: pm.session.uid }, payId, reason);
    ok = `রসিদ ${r.receiptNo} বাতিল হয়েছে — টাকা আবার বকেয়া`;
  } catch (e) { error = msg(e); }
  done(slug, `${B(slug)}/${billId}`, ok, error);
}

export async function cancelBillAction(slug: string, billId: string, fd: FormData) {
  const pm = await permsFor(slug, ['admin', 'accountant']);
  let ok = '', error = '';
  try {
    need(pm, 'finVoid');
    const reason = cleanReason(fd.get('reason'));
    if (!reason) throw new UserError('বাতিলের কারণ লিখুন');
    await cancelBill({ institutionId: pm.inst.id, userId: pm.session.uid }, billId, reason);
    ok = 'বিল বাতিল হয়েছে';
  } catch (e) { error = msg(e); }
  done(slug, `${B(slug)}/${billId}`, ok, error);
}
