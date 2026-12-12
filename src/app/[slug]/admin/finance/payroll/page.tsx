import { asc, eq } from 'drizzle-orm';
import Link from 'next/link';
import { db } from '@/db';
import { memberships, users } from '@/db/schema';
import { finStaff } from '@/db/schema-finance';
import { FinanceNav } from '@/components/FinanceNav';
import { PageHead } from '@/components/PageHead';
import { SubmitButton } from '@/components/SubmitButton';
import { linesToText, salaryOf } from '@/lib/finance-engine';
import { bn, bnDate, taka, todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';
import { saveStaff } from '../actions';

export const metadata = { title: 'বেতন-ভাতা — হিসাব কেন্দ্র' };

type Staff = typeof finStaff.$inferSelect;

function StaffFields({ s, members }: { s?: Staff; members: { id: string; name: string; designation: string | null }[] }) {
  return (
    <>
      <div className="fg">
        <label>নাম<input name="name" required defaultValue={s?.name} /></label>
        <label>পদবি<input name="designation" defaultValue={s?.designation ?? ''} placeholder="যেমন সহকারী শিক্ষক" /></label>
        <label>মোবাইল<input name="phone" defaultValue={s?.phone ?? ''} inputMode="tel" /></label>
        <label>লগইন অ্যাকাউন্ট (ঐচ্ছিক)
          <select name="membershipId" defaultValue={s?.membershipId ?? ''}>
            <option value="">— নেই (যেমন আয়া, দারোয়ান)</option>
            {members.map((m) => <option key={m.id} value={m.id}>{m.name}{m.designation ? ` (${m.designation})` : ''}</option>)}
          </select>
        </label>
        <label>মূল বেতন (৳)<input name="basic" inputMode="numeric" required defaultValue={s?.basic ?? ''} /></label>
        <label>বেতন যায় (ব্যাংক/বিকাশ নম্বর)<input name="payAccount" defaultValue={s?.payAccount ?? ''} /></label>
        <label>যোগদান<input name="joinDate" type="date" defaultValue={s?.joinDate ?? ''} /></label>
        {s && <label style={{ alignSelf: 'end' }}><span><input type="checkbox" name="active" defaultChecked={s.active} /> কর্মরত</span></label>}
      </div>
      <div className="g2" style={{ marginTop: 10 }}>
        <label className="lb">ভাতা (প্রতি লাইনে: নাম টাকা)<textarea name="allowances" rows={4} defaultValue={s ? linesToText(s.allowances) : ''} placeholder={'বাড়িভাড়া 5000\nচিকিৎসা 1000'} style={{ width: '100%' }} /></label>
        <label className="lb">প্রতি মাসের কর্তন (প্রতি লাইনে: নাম টাকা)<textarea name="deductions" rows={4} defaultValue={s ? linesToText(s.deductions) : ''} placeholder={'ভবিষ্য তহবিল 1000'} style={{ width: '100%' }} /></label>
      </div>
    </>
  );
}

export default async function Payroll({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ ok?: string; e?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst } = await requireMember(slug, ['admin']);
  const [staff, mem] = await Promise.all([
    db.select().from(finStaff).where(eq(finStaff.institutionId, inst.id)).orderBy(asc(finStaff.name)),
    db.select({ id: memberships.id, name: users.name, designation: memberships.designation }).from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId)).where(eq(memberships.institutionId, inst.id)).orderBy(asc(users.name)),
  ]);
  const linked = new Set(staff.map((s) => s.membershipId).filter(Boolean));
  const active = staff.filter((s) => s.active);
  const monthly = active.reduce((a, s) => a + salaryOf(s.basic, s.allowances, s.deductions).net, 0);
  const base = `${instBase(slug)}/admin/finance`;
  const ym = todayBD().slice(0, 7);

  return (
    <>
      <PageHead title="বেতন-ভাতা" sub={`${bn(active.length)} জন কর্মরত · মাসে নিট ${taka(monthly)}`}>
        <Link className="btn p" href={`${base}/payroll/sheet?m=${ym}`}>এ মাসের বেতন শিট</Link>
      </PageHead>
      <main className="page">
        <FinanceNav base={base} active="/payroll" admin />
        {sp.ok && <p className="alert ok">{sp.ok}</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}
        <div className="card scroll">
          <h2>শিক্ষক ও কর্মচারী</h2>
          {staff.length ? (
            <table style={{ fontSize: 14 }}>
              <thead><tr><th>নাম</th><th className="r">মূল</th><th className="r">ভাতা</th><th className="r">কর্তন</th><th className="r">নিট</th><th /></tr></thead>
              <tbody>
                {staff.map((s) => {
                  const x = salaryOf(s.basic, s.allowances, s.deductions);
                  return (
                    <tr key={s.id} style={s.active ? undefined : { opacity: 0.5 }}>
                      <td><b>{s.name}</b>{!s.active && ' (অব্যাহতি)'}<br /><small className="mute">{s.designation}{s.phone ? ` · ${bn(s.phone)}` : ''}{s.joinDate ? ` · যোগদান ${bnDate(s.joinDate)}` : ''}</small></td>
                      <td className="r">{taka(s.basic)}</td>
                      <td className="r">{taka(x.gross - s.basic)}</td>
                      <td className="r">{x.deduct ? taka(x.deduct) : '—'}</td>
                      <td className="r"><b>{taka(x.net)}</b></td>
                      <td>
                        <details>
                          <summary className="btn s">সম্পাদনা</summary>
                          <form action={saveStaff.bind(null, slug, s.id)} style={{ marginTop: 10, minWidth: 520 }}>
                            <StaffFields s={s} members={mem.filter((m) => m.id === s.membershipId || !linked.has(m.id))} />
                            <div className="actions"><SubmitButton>সেভ</SubmitButton></div>
                          </form>
                        </details>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : <p className="empty">এখনো কেউ যোগ হয়নি।</p>}
        </div>
        <form className="card" action={saveStaff.bind(null, slug, null)}>
          <h2>নতুন শিক্ষক / কর্মচারী</h2>
          <StaffFields members={mem.filter((m) => !linked.has(m.id))} />
          <p className="sm mute">লগইন না থাকা কর্মচারীও (আয়া, বাবুর্চি, দারোয়ান) যোগ করা যায়। বেতন কাঠামো বদলালে শুধু পরের শিটে খাটে — আগের শিট বদলায় না।</p>
          <div className="actions"><SubmitButton>যোগ করুন</SubmitButton></div>
        </form>
      </main>
    </>
  );
}
