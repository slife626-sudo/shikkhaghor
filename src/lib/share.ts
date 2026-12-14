import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { headers } from 'next/headers';
import { db } from '@/db';
import { donations, institutions, invoices, payments, type SiteSettings } from '@/db/schema';
import { finBillPayments, finBills } from '@/db/schema-finance';
import { finVoids, finVouchers } from '@/db/schema-finance';
import { ledgerEntries } from '@/db/schema';
import { loadBill, loadBillPayment } from './bills';
import { getConfig } from './config';
import { isMissingTable, orEmpty } from './db-ready';
import { takaInWords } from './finance-engine';
import { bn, bnDate, taka } from './format';
import { palette } from './site';
import { waNumber, type ShareDoc } from './share-doc';
import { voucherItems } from './voucher-extra';

/**
 * WhatsApp শেয়ার — রসিদের ছবি/বার্তা আর লগইন ছাড়া খোলার মতো লিংক।
 * লিংক: /r/<ধরন>/<id>/<স্বাক্ষর> — স্বাক্ষর AUTH_SECRET দিয়ে, তাই id জানলেও স্বাক্ষর ছাড়া খোলে না, অনুমানও করা যায় না।
 * কনফিগারেশন → WhatsApp থেকে বোতাম বা লিংক বন্ধ করা যায়; লিংক বন্ধ থাকলে পাবলিক পাতাও খোলে না।
 */
export type ShareKind = 'p' | 'v' | 'd' | 'b' | 'r';
export const SHARE_KINDS: ShareKind[] = ['p', 'v', 'd', 'b', 'r'];

function secret() {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error('AUTH_SECRET সেট করা নেই');
  return s;
}
export function signShare(kind: ShareKind, id: string) {
  return createHmac('sha256', secret()).update(`share:${kind}:${id}`).digest('base64url').slice(0, 22);
}
export function verifyShare(kind: string, id: string, sig: string) {
  if (!SHARE_KINDS.includes(kind as ShareKind) || !/^[0-9a-f-]{36}$/i.test(id)) return false;
  const want = Buffer.from(signShare(kind as ShareKind, id)), got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got);
}

async function origin() {
  const env = process.env.APP_URL?.replace(/\/$/, '');
  if (env) return env;
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? '';
  return host ? `${h.get('x-forwarded-proto') ?? 'https'}://${host}` : '';
}
export async function shareLink(kind: ShareKind, id: string) {
  return `${await origin()}/r/${kind}/${id}/${signShare(kind, id)}`;
}

type Inst = { id: string; name: string; address: string | null; phone: string | null; site: SiteSettings; type: string };
const orgLine = (i: Inst) => [i.address, i.phone ? `ফোন ${bn(i.phone)}` : ''].filter(Boolean).join(' · ');
const base = (i: Inst, title: string, no: string, date: string): Omit<ShareDoc, 'party' | 'rows' | 'totalLabel' | 'total' | 'notes'> =>
  ({ title, org: i.name, orgLine: orgLine(i), no, date: bnDate(date), color: palette(i.site?.color).acc });

/** একটা রসিদ/ভাউচার/বিলের শেয়ারযোগ্য রূপ + যাঁকে পাঠানো হবে তাঁর নম্বর। এই প্রতিষ্ঠানের না হলে null। */
export async function buildDoc(inst: Inst, kind: ShareKind, id: string): Promise<{ doc: ShareDoc; phone: string | null } | null> {
  if (kind === 'p') {
    const p = await db.query.payments.findFirst({
      where: and(eq(payments.id, id), eq(payments.institutionId, inst.id)),
      with: { student: { with: { class: true, section: true, guardian: true } }, lines: { with: { invoice: true } } },
    });
    if (!p) return null;
    const [voided] = await orEmpty(db.select().from(finVoids).where(eq(finVoids.paymentId, p.id)));
    const [{ left }] = await db.select({ left: sql<number>`coalesce(sum(${invoices.amount} - ${invoices.paid}),0)`.mapWith(Number) }).from(invoices).where(eq(invoices.studentId, p.studentId));
    const s = p.student;
    return {
      phone: waNumber(s.guardian?.phone),
      doc: {
        ...base(inst, 'মানি রসিদ', p.receiptNo, p.paidOn),
        party: [['শিক্ষার্থী', s.name], ['শ্রেণি', `${s.class.name} · শাখা ${s.section.name} · রোল ${bn(s.roll)}`], ['আইডি', bn(s.code)]],
        rows: voided ? voided.lines.map((l: { label: string; amount: number }) => ({ label: `${l.label} (বাতিল)`, amount: taka(l.amount) })) : p.lines.map((l) => ({ label: l.invoice.label, amount: taka(l.amount) })),
        totalLabel: `মোট (${p.method}${p.trxId ? ` · ${p.trxId}` : ''})`, total: voided ? '৳০' : taka(p.amount),
        words: voided ? undefined : takaInWords(p.amount),
        notes: [`অবশিষ্ট বকেয়া: ${taka(left)}`, ...(p.note && !voided ? [`নোট: ${p.note}`] : [])],
        stamp: voided ? 'বাতিল' : undefined,
      },
    };
  }
  if (kind === 'v') {
    const [row] = await db.select({ e: ledgerEntries, v: finVouchers }).from(ledgerEntries).innerJoin(finVouchers, eq(finVouchers.ledgerEntryId, ledgerEntries.id))
      .where(and(eq(ledgerEntries.id, id), eq(ledgerEntries.institutionId, inst.id)));
    if (!row) return null;
    const { e, v } = row;
    const lines = (await voucherItems([e.id])).get(e.id)?.lines ?? [];
    const debit = e.type === 'expense';
    return {
      phone: null,
      doc: {
        ...base(inst, debit ? 'ডেবিট ভাউচার (ব্যয়)' : 'ক্রেডিট ভাউচার (আয়)', v.voucherNo, e.entryDate),
        party: [[debit ? 'প্রাপক' : 'প্রদানকারী', v.payee ?? '—'], ['খাত', e.category]],
        rows: lines.length ? lines.map((l) => ({ label: `${l.label}${l.qty ? ` — ${l.qty}` : ''}`, amount: taka(l.amount) })) : [{ label: e.note || e.category, amount: taka(e.amount) }],
        totalLabel: `মোট (${e.method})`, total: taka(e.amount), words: takaInWords(e.amount),
        notes: lines.length && e.note ? [e.note] : [],
      },
    };
  }
  if (kind === 'd') {
    const d = await db.query.donations.findFirst({ where: and(eq(donations.id, id), eq(donations.institutionId, inst.id)), with: { donor: true } });
    if (!d) return null;
    const FUND = { lillah: 'লিল্লাহ বোর্ডিং', zakat: 'যাকাত', sadaqah: 'সদকা', general: 'সাধারণ দান' } as const;
    return {
      phone: waNumber(d.donor?.phone),
      doc: {
        ...base(inst, 'দানের রসিদ', d.receiptNo, d.receivedOn),
        party: [['দাতা', d.donorName], ['তহবিল', FUND[d.fund]]],
        rows: [{ label: `${FUND[d.fund]} তহবিলে দান${d.note ? ` — ${d.note}` : ''}`, amount: taka(d.amount) }],
        totalLabel: `মোট (${d.method}${d.trxId ? ` · ${d.trxId}` : ''})`, total: taka(d.amount), words: takaInWords(d.amount),
        notes: ['জাযাকাল্লাহু খাইরান।'],
      },
    };
  }
  if (kind === 'b') {
    const r = await loadBill(inst.id, id).catch((e) => { if (isMissingTable(e)) return null; throw e; });
    if (!r) return null;
    const { b, p } = r;
    return {
      phone: waNumber(p.phone),
      doc: {
        ...base(inst, 'বিল', b.billNo, b.date),
        party: [['যাঁর নামে', p.name], ...(p.address ? [['ঠিকানা', p.address] as [string, string]] : []), ['খাত', b.category]],
        rows: b.lines.map((l) => ({ label: `${l.label}${l.qty ? ` — ${l.qty}` : ''}`, amount: taka(l.amount) })),
        totalLabel: 'মোট', total: taka(b.amount), words: takaInWords(b.amount),
        notes: [`পরিশোধিত: ${taka(b.paid)} · বকেয়া: ${taka(Math.max(0, b.amount - b.paid))}`, ...(b.dueDate ? [`পরিশোধের শেষ তারিখ: ${bnDate(b.dueDate)}`] : []), ...(b.note ? [b.note] : [])],
        stamp: b.status === 'cancelled' ? 'বাতিল' : b.status === 'paid' ? 'পরিশোধিত' : undefined,
      },
    };
  }
  const r = await loadBillPayment(inst.id, id).catch((e) => { if (isMissingTable(e)) return null; throw e; });
  if (!r) return null;
  const { x, b, p } = r;
  return {
    phone: waNumber(p.phone),
    doc: {
      ...base(inst, 'মানি রসিদ (বিল)', x.receiptNo, x.paidOn),
      party: [['প্রদানকারী', p.name], ['বিল', `${b.billNo} · ${b.category}`]],
      rows: [{ label: `বিল ${b.billNo} বাবদ`, amount: taka(x.amount) }],
      totalLabel: `মোট (${x.method}${x.trxId ? ` · ${x.trxId}` : ''})`, total: x.voidedAt ? '৳০' : taka(x.amount),
      words: x.voidedAt ? undefined : takaInWords(x.amount),
      notes: [`বিলের বকেয়া: ${taka(Math.max(0, b.amount - b.paid))}`, ...(x.voidedAt ? [`বাতিলের কারণ: ${x.voidReason}`] : [])],
      stamp: x.voidedAt ? 'বাতিল' : undefined,
    },
  };
}

/** পাতায় বোতামের জন্য: শেয়ার চালু থাকলে doc + লিংক + নম্বর, বন্ধ থাকলে null */
export async function shareFor(inst: Inst, kind: ShareKind, id: string) {
  const cfg = getConfig(inst.site, inst.type).share;
  if (!cfg.whatsapp) return null;
  const r = await buildDoc(inst, kind, id);
  if (!r) return null;
  return { ...r, link: cfg.publicLink ? await shareLink(kind, id) : null };
}

/** পাবলিক লিংক থেকে: রেকর্ডটা কোন প্রতিষ্ঠানের */
export async function instOfShare(kind: ShareKind, id: string) {
  let rows: { i: string }[];
  if (kind === 'p') rows = await db.select({ i: payments.institutionId }).from(payments).where(eq(payments.id, id));
  else if (kind === 'v') rows = await db.select({ i: ledgerEntries.institutionId }).from(ledgerEntries).where(eq(ledgerEntries.id, id));
  else if (kind === 'd') rows = await db.select({ i: donations.institutionId }).from(donations).where(eq(donations.id, id));
  else if (kind === 'b') rows = await orEmpty(db.select({ i: finBills.institutionId }).from(finBills).where(eq(finBills.id, id)));
  else rows = await orEmpty(db.select({ i: finBillPayments.institutionId }).from(finBillPayments).where(eq(finBillPayments.id, id)));
  const r = rows[0];
  if (!r) return null;
  const inst = await db.query.institutions.findFirst({ where: eq(institutions.id, r.i) });
  return inst && inst.status !== 'suspended' ? inst : null;
}
