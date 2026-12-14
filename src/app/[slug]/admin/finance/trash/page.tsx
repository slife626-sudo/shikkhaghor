import Link from 'next/link';
import { FinanceNav } from '@/components/FinanceNav';
import { PageHead } from '@/components/PageHead';
import { SetupNeeded } from '@/components/SetupNeeded';
import { SubmitButton } from '@/components/SubmitButton';
import { isMissingTable } from '@/lib/db-ready';
import { TRASH_KIND, trashList, voidedReceipts } from '@/lib/fin-edit';
import { bn, bnDate, taka } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { permsFor } from '@/lib/perms-server';
import { restoreRecord, unvoidReceipt } from '../edit/actions';

export const metadata = { title: 'বাতিল তালিকা — হিসাব কেন্দ্র' };
const when = (d: Date) => bn(d.toLocaleString('en-GB', { timeZone: 'Asia/Dhaka', dateStyle: 'short', timeStyle: 'short' }));

export default async function Trash({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ ok?: string; e?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst, role, canVoid } = await permsFor(slug, ['admin', 'accountant']);
  const base = `${instBase(slug)}/admin/finance`;

  let items: Awaited<ReturnType<typeof trashList>> = [];
  try { items = await trashList(inst.id); } catch (e) {
    if (isMissingTable(e)) return <SetupNeeded title="বাতিল তালিকা" file="neon-update-7.sql" missing={['fin_trash']} />;
    throw e;
  }
  const voids = await voidedReceipts(inst.id);

  return (
    <>
      <PageHead title="বাতিল তালিকা" sub="বাতিল করা লেনদেন — কারণ, কে, কখন। দরকারে ফেরত আনা যায়।" />
      <main className="page">
        <FinanceNav base={base} active="/trash" admin={role === 'admin'} />
        {sp.ok && <p className="alert ok">{sp.ok}</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}
        {!canVoid && <p className="alert">ফেরত আনার অনুমতি আপনার নেই — শুধু দেখতে পারবেন।</p>}

        <div className="card scroll">
          <h2>আয়-ব্যয়, ভাউচার, স্থানান্তর ও দান</h2>
          {items.length ? (
            <table style={{ fontSize: 14 }}>
              <thead><tr><th>বাতিলের সময়</th><th>ধরন</th><th>লেনদেন</th><th>লেনদেনের তারিখ</th><th className="r">টাকা</th><th>কারণ</th><th>কে</th><th /></tr></thead>
              <tbody>
                {items.map(({ t, who }) => (
                  <tr key={t.id}>
                    <td style={{ whiteSpace: 'nowrap' }}>{when(t.createdAt)}</td>
                    <td className="sm">{TRASH_KIND[t.kind] ?? t.kind}</td>
                    <td>{t.label}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{t.recordDate ? bnDate(t.recordDate) : '—'}</td>
                    <td className="r">{taka(t.amount)}</td>
                    <td className="sm">{t.reason}</td>
                    <td className="sm">{who ?? '—'}</td>
                    <td>{canVoid && <form action={restoreRecord.bind(null, slug, t.id)}><SubmitButton className="btn s">ফেরত আনুন</SubmitButton></form>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="empty">কিছু বাতিল করা হয়নি।</p>}
        </div>

        <div className="card scroll">
          <h2>বাতিল ফি-র রসিদ</h2>
          {voids.length ? (
            <table style={{ fontSize: 14 }}>
              <thead><tr><th>বাতিলের সময়</th><th>রসিদ</th><th>আদায়ের তারিখ</th><th className="r">টাকা</th><th>কারণ</th><th>কে</th><th /></tr></thead>
              <tbody>
                {voids.map((v) => (
                  <tr key={v.v.paymentId}>
                    <td style={{ whiteSpace: 'nowrap' }}>{when(v.v.createdAt)}</td>
                    <td><Link href={`${base}/statement/${v.studentId}`}>{v.no}</Link></td>
                    <td style={{ whiteSpace: 'nowrap' }}>{bnDate(v.date)}</td>
                    <td className="r">{taka(v.v.originalAmount)}</td>
                    <td className="sm">{v.v.reason}</td>
                    <td className="sm">{v.who ?? '—'}</td>
                    <td>{canVoid && <form action={unvoidReceipt.bind(null, slug, v.v.paymentId)}><SubmitButton className="btn s">ফেরত আনুন</SubmitButton></form>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="empty">কোনো রসিদ বাতিল হয়নি।</p>}
          <p className="sm mute">রসিদ ফেরত আনলে টাকা আবার একই বিলগুলোতে বসে। এর মধ্যে সেই বিল নতুন রসিদে পরিশোধ বা মওকুফ হয়ে গেলে ফেরত আনা যায় না — কারণ দেখাবে।</p>
        </div>
      </main>
    </>
  );
}
