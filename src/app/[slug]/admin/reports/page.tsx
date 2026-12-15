import { and, eq, gte, lte, sql } from 'drizzle-orm';
import Link from 'next/link';
import { db } from '@/db';
import { classes, donations, hostelResidents, invoices, ledgerEntries, paymentLines, payments, students } from '@/db/schema';
import { finAdjustments, finInvoiceMeta } from '@/db/schema-finance';
import { PageHead } from '@/components/PageHead';
import { PrintButton } from '@/components/PrintButton';
import '@/components/report-print.css';
import { incomeStatement } from '@/lib/finance';
import { daysInMonth, pct } from '@/lib/finance-engine';
import { bn, bnDate, MONTHS, taka, todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';
import { getConfig } from '@/lib/config';

export const metadata = { title: 'সামগ্রিক সারাংশ রিপোর্ট' };

const S = (c: unknown) => sql<number>`coalesce(sum(${c}),0)`.mapWith(Number);
const N = sql<number>`count(*)`.mapWith(Number);
const isDate = (s?: string) => Boolean(s && /^\d{4}-\d{2}-\d{2}$/.test(s));
const day = (c: unknown) => sql`(${c} at time zone 'Asia/Dhaka')::date`;

/** সময়কাল: মাসিক (?m=YYYY-MM), বাৎসরিক (?y=YYYY), বা নিজের বাছাই (?from&to) */
function period(sp: { p?: string; m?: string; y?: string; from?: string; to?: string }, today: string) {
  if (sp.p === 'range' && isDate(sp.from) && isDate(sp.to) && sp.from! <= sp.to!) {
    return { kind: 'range' as const, from: sp.from!, to: sp.to!, label: `${bnDate(sp.from!)} থেকে ${bnDate(sp.to!)}` };
  }
  if (sp.p === 'year') {
    const y = /^\d{4}$/.test(sp.y ?? '') ? +sp.y! : +today.slice(0, 4);
    return { kind: 'year' as const, from: `${y}-01-01`, to: `${y}-12-31`, y, label: `বাৎসরিক — ${bn(y)}` };
  }
  const m = /^\d{4}-\d{2}$/.test(sp.m ?? '') ? sp.m! : today.slice(0, 7);
  const [yy, mm] = m.split('-').map(Number);
  return { kind: 'month' as const, from: `${m}-01`, to: `${m}-${String(daysInMonth(yy, mm)).padStart(2, '0')}`, m, label: `মাসিক — ${MONTHS[mm - 1]} ${bn(yy)}` };
}

export default async function Summary({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ p?: string; m?: string; y?: string; from?: string; to?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst } = await requireMember(slug, ['admin', 'accountant']);
  const today = todayBD();
  const P = period(sp, today);
  const { from, to } = P;
  const id = inst.id;
  const active = and(eq(students.institutionId, id), eq(students.status, 'active'));
  const billWhere = and(eq(invoices.institutionId, id), gte(invoices.dueDate, from), lte(invoices.dueDate, to));
  const yearOf = P.kind === 'year' ? P.y : null;

  const [byClassStu, [newAdm], [hostel], billByClass, [conc], [waived], st, [outstanding], monthly] = await Promise.all([
    db.select({ id: classes.id, name: classes.name, o: classes.sortOrder, g: students.gender, l: students.isLillah, n: N })
      .from(students).innerJoin(classes, eq(classes.id, students.classId)).where(active)
      .groupBy(classes.id, classes.name, classes.sortOrder, students.gender, students.isLillah),
    db.select({ n: N }).from(students).where(and(eq(students.institutionId, id), gte(students.admittedOn, from), lte(students.admittedOn, to))),
    db.select({ n: N }).from(hostelResidents).innerJoin(students, eq(students.id, hostelResidents.studentId))
      .where(and(active, eq(hostelResidents.active, true))),
    db.select({ id: classes.id, billed: S(invoices.amount), paid: S(invoices.paid), kids: sql<number>`count(distinct ${invoices.studentId})`.mapWith(Number) })
      .from(invoices).innerJoin(students, eq(students.id, invoices.studentId)).innerJoin(classes, eq(classes.id, students.classId))
      .where(billWhere).groupBy(classes.id),
    db.select({ s: S(finInvoiceMeta.concession) }).from(finInvoiceMeta).innerJoin(invoices, eq(invoices.id, finInvoiceMeta.invoiceId))
      .where(and(eq(finInvoiceMeta.institutionId, id), gte(invoices.dueDate, from), lte(invoices.dueDate, to))),
    db.select({ s: S(sql`-${finAdjustments.amount}`) }).from(finAdjustments)
      .where(and(eq(finAdjustments.institutionId, id), sql`${finAdjustments.amount} < 0`, gte(day(finAdjustments.createdAt), from), lte(day(finAdjustments.createdAt), to))),
    incomeStatement(id, from, to),
    db.select({ s: S(sql`${invoices.amount} - ${invoices.paid}`), n: sql<number>`count(distinct ${invoices.studentId})`.mapWith(Number) })
      .from(invoices).where(and(eq(invoices.institutionId, id), lte(invoices.dueDate, to), sql`${invoices.amount} > ${invoices.paid}`)),
    yearOf ? Promise.all([
      db.select({ m: sql<number>`extract(month from ${invoices.dueDate})`.mapWith(Number), s: S(invoices.amount) }).from(invoices).where(billWhere).groupBy(sql`1`),
      db.select({ m: sql<number>`extract(month from ${payments.paidOn})`.mapWith(Number), s: S(paymentLines.amount) })
        .from(paymentLines).innerJoin(payments, eq(payments.id, paymentLines.paymentId))
        .where(and(eq(payments.institutionId, id), gte(payments.paidOn, from), lte(payments.paidOn, to))).groupBy(sql`1`),
      db.select({ m: sql<number>`extract(month from ${ledgerEntries.entryDate})`.mapWith(Number), t: ledgerEntries.type, s: S(ledgerEntries.amount) }).from(ledgerEntries)
        .where(and(eq(ledgerEntries.institutionId, id), gte(ledgerEntries.entryDate, from), lte(ledgerEntries.entryDate, to))).groupBy(sql`1`, ledgerEntries.type),
      db.select({ m: sql<number>`extract(month from ${donations.receivedOn})`.mapWith(Number), s: S(donations.amount) }).from(donations)
        .where(and(eq(donations.institutionId, id), gte(donations.receivedOn, from), lte(donations.receivedOn, to))).groupBy(sql`1`),
    ]) : Promise.resolve(null),
  ]);

  // শিক্ষার্থী — শ্রেণি ধরে
  type Row = { id: string; name: string; o: number; total: number; male: number; female: number; lillah: number };
  const rows = new Map<string, Row>();
  for (const r of byClassStu) {
    const x = rows.get(r.id) ?? { id: r.id, name: r.name, o: r.o, total: 0, male: 0, female: 0, lillah: 0 };
    x.total += r.n; x[r.g === 'female' ? 'female' : 'male'] += r.n; if (r.l) x.lillah += r.n;
    rows.set(r.id, x);
  }
  const bill = new Map(billByClass.map((b) => [b.id, b]));
  const clsRows = [...rows.values()].sort((a, b) => a.o - b.o);
  const sum = (k: keyof Omit<Row, 'id' | 'name' | 'o'>) => clsRows.reduce((a, r) => a + r[k], 0);
  // শিক্ষার্থী নেই কিন্তু ইনভয়েস আছে এমন শ্রেণিও (যেমন সবাই চলে গেছে) মোটে ধরা
  const billed = billByClass.reduce((a, b) => a + b.billed, 0);
  const paidOfBilled = billByClass.reduce((a, b) => a + b.paid, 0);
  const t = st.totals;

  const mon = monthly && (() => {
    const [bm, fm, lm, dm] = monthly;
    const get = (rows: { m: number; s: number }[], m: number) => rows.find((r) => r.m === m)?.s ?? 0;
    return MONTHS.map((name, i) => {
      const m = i + 1;
      const inc = lm.filter((r) => r.m === m && r.t === 'income').reduce((a, r) => a + r.s, 0);
      const exp = lm.filter((r) => r.m === m && r.t === 'expense').reduce((a, r) => a + r.s, 0);
      const fee = get(fm, m), don = get(dm, m);
      return { name, m, billed: get(bm, m), fee, inc, don, exp, net: fee + inc + don - exp };
    });
  })();
  // বন্ধ মডিউলের ঘর দেখায় না — তবে সেই সময়ে আসল টাকা থাকলে দেখায় (নইলে মোটের সাথে মিলত না)
  const mods = getConfig(inst.site, inst.type).modules;
  const showLillah = mods.lillah || sum('lillah') > 0;
  const showHostel = mods.hostel || hostel.n > 0;
  const showDon = mods.lillah || t.donations > 0;
  const here = `${instBase(slug)}/admin/reports`;
  const y = +today.slice(0, 4);

  return (
    <>
      <PageHead title="সামগ্রিক সারাংশ রিপোর্ট" sub={P.label}>
        {mods.financeCenter && <Link className="btn" href={`${instBase(slug)}/admin/finance/reports?from=${from}&to=${to}`}>বিস্তারিত আর্থিক রিপোর্ট</Link>}
        <PrintButton fileName={`summary-${from}-${to}`} />
      </PageHead>
      <main className="page">
        <div className="card noprint">
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <form className="row" action={here}>
              <input type="hidden" name="p" value="month" />
              <label className="lb">মাসিক<input type="month" name="m" defaultValue={P.kind === 'month' ? P.m : today.slice(0, 7)} /></label>
              <button className="btn">দেখুন</button>
            </form>
            <form className="row" action={here}>
              <input type="hidden" name="p" value="year" />
              <label className="lb">বাৎসরিক<select name="y" defaultValue={String(P.kind === 'year' ? P.y : y)}>
                {[y + 1, y, y - 1, y - 2, y - 3].map((v) => <option key={v} value={v}>{bn(v)}</option>)}
              </select></label>
              <button className="btn">দেখুন</button>
            </form>
            <form className="row" action={here}>
              <input type="hidden" name="p" value="range" />
              <label className="lb">থেকে<input type="date" name="from" defaultValue={from} /></label>
              <label className="lb">পর্যন্ত<input type="date" name="to" defaultValue={to} /></label>
              <button className="btn">দেখুন</button>
            </form>
          </div>
        </div>

        <div className="card">
          <div className="rp-head">
            <h1>{inst.name}</h1>
            {inst.address && <p>{inst.address}</p>}
            <p className="rp-title">সামগ্রিক সারাংশ রিপোর্ট — {P.label}</p>
            <p>সময়কাল {bnDate(from)} থেকে {bnDate(to)} · প্রিন্টের তারিখ {bnDate(today)}</p>
          </div>

          <h2 className="rp-sec">১. শিক্ষার্থী (আজকের অবস্থা)</h2>
          <div className="rp-kv">
            <div><span>মোট অধ্যয়নরত</span><b>{bn(sum('total'))} জন</b></div>
            <div><span>ছাত্র / ছাত্রী</span><b>{bn(sum('male'))} / {bn(sum('female'))}</b></div>
            {showLillah && <div><span>লিল্লাহ বোর্ডিং</span><b>{bn(sum('lillah'))} জন</b></div>}
            {showHostel && <div><span>আবাসিক (হোস্টেল)</span><b>{bn(hostel.n)} জন</b></div>}
            <div><span>এই সময়ে নতুন ভর্তি</span><b>{bn(newAdm.n)} জন</b></div>
          </div>

          <h2 className="rp-sec">২. ফি — ধার্য, আদায় ও বকেয়া</h2>
          <div className="rp-kv">
            <div><span>এই সময়ের ধার্য ফি</span><b>{taka(billed)}</b></div>
            <div><span>এই সময়ে ফি আদায়</span><b className="ok">{taka(t.fee)}</b></div>
            <div><span>ধার্যের মধ্যে পরিশোধিত</span><b>{taka(paidOfBilled)}</b><span>{bn(pct(paidOfBilled, billed))}% আদায়</span></div>
            <div><span>এই সময়ের ধার্যের বকেয়া</span><b className="bad">{taka(billed - paidOfBilled)}</b></div>
            <div><span>ছাড় / মওকুফ</span><b>{taka(conc.s + waived.s)}</b></div>
            <div><span>{bnDate(to)} পর্যন্ত মোট বকেয়া</span><b className="bad">{taka(outstanding.s)}</b><span>{bn(outstanding.n)} জন</span></div>
          </div>
          <div className="scroll" style={{ marginTop: 10 }}>
            <table className="rp-tbl">
              <thead><tr><th>শ্রেণি</th><th className="r">শিক্ষার্থী</th><th className="r">ছাত্র</th><th className="r">ছাত্রী</th><th className="r">ধার্য</th><th className="r">পরিশোধিত</th><th className="r">বকেয়া</th><th className="r">আদায়ের হার</th></tr></thead>
              <tbody>
                {clsRows.map((r) => {
                  const b = bill.get(r.id);
                  return (
                    <tr key={r.id}>
                      <td>{r.name}</td><td className="r">{bn(r.total)}</td><td className="r">{bn(r.male)}</td><td className="r">{bn(r.female)}</td>
                      <td className="r">{taka(b?.billed ?? 0)}</td><td className="r">{taka(b?.paid ?? 0)}</td>
                      <td className="r">{taka((b?.billed ?? 0) - (b?.paid ?? 0))}</td><td className="r">{b?.billed ? `${bn(pct(b.paid, b.billed))}%` : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot><tr>
                <td>মোট</td><td className="r">{bn(sum('total'))}</td><td className="r">{bn(sum('male'))}</td><td className="r">{bn(sum('female'))}</td>
                <td className="r">{taka(billed)}</td><td className="r">{taka(paidOfBilled)}</td><td className="r">{taka(billed - paidOfBilled)}</td>
                <td className="r">{billed ? `${bn(pct(paidOfBilled, billed))}%` : '—'}</td>
              </tr></tfoot>
            </table>
          </div>

          <h2 className="rp-sec">৩. আয়-ব্যয়</h2>
          <div className="g2">
            <table className="rp-tbl">
              <thead><tr><th>আয়</th><th className="r">টাকা</th></tr></thead>
              <tbody>
                <tr><td>ফি আদায়</td><td className="r">{taka(t.fee)}</td></tr>
                {st.otherIncome.map((x) => <tr key={'o' + x.label}><td>{x.label}</td><td className="r">{taka(x.amount)}</td></tr>)}
                {st.donationsByFund.map((x) => <tr key={'d' + x.label}><td>দান — {x.label}</td><td className="r">{taka(x.amount)}</td></tr>)}
              </tbody>
              <tfoot><tr><td>মোট আয়</td><td className="r">{taka(t.income)}</td></tr></tfoot>
            </table>
            <table className="rp-tbl">
              <thead><tr><th>ব্যয়</th><th className="r">টাকা</th></tr></thead>
              <tbody>
                {st.expenses.map((x) => <tr key={'e' + x.label}><td>{x.label}</td><td className="r">{taka(x.amount)}</td></tr>)}
                {!st.expenses.length && <tr><td className="mute" colSpan={2}>এই সময়ে কোনো ব্যয় নেই</td></tr>}
              </tbody>
              <tfoot><tr><td>মোট ব্যয়</td><td className="r">{taka(t.expense)}</td></tr></tfoot>
            </table>
          </div>
          <div className="rp-kv" style={{ marginTop: 10 }}>
            <div><span>মোট আয়</span><b className="ok">{taka(t.income)}</b></div>
            <div><span>মোট ব্যয়</span><b className="bad">{taka(t.expense)}</b></div>
            <div><span>{t.net >= 0 ? 'উদ্বৃত্ত' : 'ঘাটতি'}</span><b className={t.net < 0 ? 'bad' : ''}>{taka(Math.abs(t.net))}</b></div>
          </div>

          {mon && <>
            <h2 className="rp-sec rp-break">৪. মাসভিত্তিক — {bn(P.kind === 'year' ? P.y : '')}</h2>
            <div className="scroll">
              <table className="rp-tbl">
                <thead><tr><th>মাস</th><th className="r">ধার্য ফি</th><th className="r">ফি আদায়</th><th className="r">অন্যান্য আয়</th>{showDon && <th className="r">দান</th>}<th className="r">ব্যয়</th><th className="r">উদ্বৃত্ত / ঘাটতি</th></tr></thead>
                <tbody>
                  {mon.map((r) => (
                    <tr key={r.m}>
                      <td><Link href={`${here}?p=month&m=${P.kind === 'year' ? P.y : ''}-${String(r.m).padStart(2, '0')}`}>{r.name}</Link></td>
                      <td className="r">{taka(r.billed)}</td><td className="r">{taka(r.fee)}</td><td className="r">{taka(r.inc)}</td>{showDon && <td className="r">{taka(r.don)}</td>}
                      <td className="r">{taka(r.exp)}</td><td className={'r ' + (r.net < 0 ? 'bad' : '')}>{r.net < 0 ? '−' : ''}{taka(Math.abs(r.net))}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot><tr>
                  <td>মোট</td>
                  {(['billed', 'fee', 'inc', 'don', 'exp'] as const).filter((k) => k !== 'don' || showDon).map((k) => <td key={k} className="r">{taka(mon.reduce((a, r) => a + r[k], 0))}</td>)}
                  <td className="r">{mon.reduce((a, r) => a + r.net, 0) < 0 ? '−' : ''}{taka(Math.abs(mon.reduce((a, r) => a + r.net, 0)))}</td>
                </tr></tfoot>
              </table>
            </div>
          </>}

          <p className="sm mute" style={{ marginTop: 12 }}>
            শিক্ষার্থীর সংখ্যা আজকের অবস্থা অনুযায়ী। ধার্য = এই সময়ে যেসব ইনভয়েসের তারিখ পড়েছে; আদায় = এই সময়ে যত টাকা জমা হয়েছে (আগের বকেয়াসহ), বাতিল রসিদ বাদ।
            শ্রেণিভিত্তিক হিসাব শিক্ষার্থীর এখনকার শ্রেণি ধরে।
          </p>
          <div className="rp-sign"><span>হিসাবরক্ষক</span><span>প্রতিষ্ঠান প্রধান</span></div>
        </div>
      </main>
    </>
  );
}
