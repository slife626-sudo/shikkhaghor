import { eq, sql } from 'drizzle-orm';
import { db } from '@/db';
import { invoices, payments } from '@/db/schema';
import { finVoids } from '@/db/schema-finance';
import { isMissingTable } from '@/lib/db-ready';
import { bn, bnDate, isoDate, taka } from '@/lib/format';

/** মানি রসিদ (ছাপার মতো) — রসিদটা কোন প্রতিষ্ঠানের, তা ডাকার আগে যাচাই করে নিতে হবে */
export async function Receipt({ paymentId, inst, program }: { paymentId: string; inst: { name: string; address: string | null; eiin: string | null }; program: string }) {
  const p = await db.query.payments.findFirst({
    where: eq(payments.id, paymentId),
    with: { student: { with: { class: true, section: true } }, lines: { with: { invoice: true } } },
  });
  if (!p) return null;
  // হিসাব কেন্দ্রে বাতিল করা রসিদ — মূল লাইনগুলো সেখানে রাখা থাকে
  // neon-update-5.sql চালানো না হলেও রসিদ দেখাবে
  const [voided] = await db.select().from(finVoids).where(eq(finVoids.paymentId, p.id)).catch((e) => { if (isMissingTable(e)) return []; throw e; });
  const [{ left }] = await db.select({ left: sql<number>`coalesce(sum(${invoices.amount} - ${invoices.paid}),0)`.mapWith(Number) })
    .from(invoices).where(eq(invoices.studentId, p.studentId));
  const s = p.student;
  return (
    <div className="paper" style={voided ? { position: 'relative' } : undefined}>
      {voided && (
        <div style={{ position: 'absolute', top: '40%', left: 0, right: 0, textAlign: 'center', transform: 'rotate(-12deg)', fontSize: 56, fontWeight: 700, color: 'rgba(200,0,0,.35)', pointerEvents: 'none' }}>
          বাতিল
        </div>
      )}
      <div className="ph"><b>{inst.name}</b>{inst.address}{inst.eiin ? ` · EIIN ${bn(inst.eiin)}` : ''}<br /><span>মানি রসিদ</span></div>
      <table style={{ fontSize: 14, marginBottom: 10 }}><tbody>
        <tr><td>রসিদ নং: <b>{p.receiptNo}</b></td><td className="r">তারিখ: <b>{bnDate(p.paidOn)}</b></td></tr>
        <tr><td>নাম: <b>{s.name}</b></td><td className="r">আইডি: <b>{bn(s.code)}</b></td></tr>
        <tr><td>{program}: <b>{s.class.name} · {s.section.name}</b></td><td className="r">রোল: <b>{bn(s.roll)}</b></td></tr>
      </tbody></table>
      <table><thead><tr><th>বিবরণ</th><th className="r">টাকা</th></tr></thead><tbody>
        {p.lines.map((l) => <tr key={l.id}><td>{l.invoice.label}</td><td className="r">{taka(l.amount)}</td></tr>)}
        {voided?.lines.map((l) => <tr key={l.invoiceId}><td><s>{l.label}</s></td><td className="r"><s>{taka(l.amount)}</s></td></tr>)}
        <tr><td><b>মোট ({p.method}{p.trxId ? ` · ${p.trxId}` : ''})</b></td><td className="r"><b>{voided ? <><s>{taka(voided.originalAmount)}</s> ০</> : taka(p.amount)}</b></td></tr>
      </tbody></table>
      {voided && <p className="sm bad">এই রসিদ বাতিল করা হয়েছে — কারণ: {voided.reason} ({bnDate(isoDate(voided.createdAt))})</p>}
      <p className="sm">অবশিষ্ট বকেয়া: <b>{taka(left)}</b>{p.note ? ` · নোট: ${p.note}` : ''}</p>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 40, fontSize: 14 }}>
        <span style={{ borderTop: '1px solid #111', paddingTop: 4 }}>প্রদানকারী</span>
        <span style={{ borderTop: '1px solid #111', paddingTop: 4 }}>আদায়কারী</span>
      </div>
    </div>
  );
}
