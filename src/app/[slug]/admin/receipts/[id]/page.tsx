import { and, eq, sql } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { invoices, payments } from '@/db/schema';
import { PrintButton } from '@/components/PrintButton';
import { bn, bnDate, taka } from '@/lib/format';
import { requireMember } from '@/lib/tenant';
import { term } from '@/lib/terms';
import { instBase } from '@/lib/paths';

export default async function Receipt({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { inst } = await requireMember(slug, ['admin', 'accountant']);
  const p = await db.query.payments.findFirst({
    where: and(eq(payments.id, id), eq(payments.institutionId, inst.id)),
    with: { student: { with: { class: true, section: true, guardian: true } }, lines: { with: { invoice: true } } },
  });
  if (!p) notFound();
  const [{ left }] = await db.select({ left: sql<number>`coalesce(sum(${invoices.amount} - ${invoices.paid}),0)`.mapWith(Number) })
    .from(invoices).where(eq(invoices.studentId, p.studentId));
  const s = p.student;

  return (
    <main className="page">
      <div className="row noprint"><Link className="btn" href={`${instBase(slug)}/admin/students/${s.id}`}>← শিক্ষার্থীর প্রোফাইল</Link><PrintButton /></div>
      <div className="paper">
        <div className="ph"><b>{inst.name}</b>{inst.address}{inst.eiin ? ` · EIIN ${inst.eiin}` : ''}<br /><span>মানি রসিদ</span></div>
        <table style={{ fontSize: 14, marginBottom: 10 }}><tbody>
          <tr><td>রসিদ নং: <b>{p.receiptNo}</b></td><td className="r">তারিখ: <b>{bnDate(p.paidOn)}</b></td></tr>
          <tr><td>নাম: <b>{s.name}</b></td><td className="r">আইডি: <b>{bn(s.code)}</b></td></tr>
          <tr><td>{term(inst.type).program}: <b>{s.class.name} · {s.section.name}</b></td><td className="r">রোল: <b>{bn(s.roll)}</b></td></tr>
        </tbody></table>
        <table><thead><tr><th>বিবরণ</th><th className="r">টাকা</th></tr></thead><tbody>
          {p.lines.map((l) => <tr key={l.id}><td>{l.invoice.label}</td><td className="r">{taka(l.amount)}</td></tr>)}
          <tr><td><b>মোট ({p.method}{p.trxId ? ` · ${p.trxId}` : ''})</b></td><td className="r"><b>{taka(p.amount)}</b></td></tr>
        </tbody></table>
        <p className="sm">অবশিষ্ট বকেয়া: <b>{taka(left)}</b>{p.note ? ` · নোট: ${p.note}` : ''}</p>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 40, fontSize: 14 }}>
          <span style={{ borderTop: '1px solid #111', paddingTop: 4 }}>প্রদানকারী</span>
          <span style={{ borderTop: '1px solid #111', paddingTop: 4 }}>আদায়কারী</span>
        </div>
      </div>
    </main>
  );
}
