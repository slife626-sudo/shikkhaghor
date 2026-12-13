import { and, desc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { saLeaves, saMembers } from '@/db/schema-staff';
import { PageHead } from '@/components/PageHead';
import { StaffAttNav } from '@/components/StaffAttNav';
import { SubmitButton } from '@/components/SubmitButton';
import { getConfig } from '@/lib/config';
import { bn, bnDate } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { activeMembers, leaveBalance } from '@/lib/staff-att';
import { bdParts } from '@/lib/staff-att-engine';
import { requireMember } from '@/lib/tenant';
import { adminAddLeave, decideLeave, deleteLeave } from '../actions';
import '../staff-att.css';

export const metadata = { title: 'কর্মচারীদের ছুটি' };
const ST: Record<string, string> = { pending: 'অপেক্ষমাণ', approved: 'অনুমোদিত', rejected: 'বাতিল' };

export default async function Leaves({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ ok?: string; e?: string }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst } = await requireMember(slug, ['admin']);
  const base = `${instBase(slug)}/admin/staff-attendance`;
  const types = getConfig(inst.site, inst.type).staffAtt.leaveTypes;
  const year = bdParts(new Date()).date.slice(0, 4);
  const [rows, members] = await Promise.all([
    db.select({ l: saLeaves, m: saMembers }).from(saLeaves).innerJoin(saMembers, eq(saMembers.id, saLeaves.memberId))
      .where(eq(saLeaves.institutionId, inst.id)).orderBy(desc(saLeaves.createdAt)).limit(150),
    activeMembers(inst),
  ]);
  const pending = rows.filter((r) => r.l.status === 'pending');
  // অপেক্ষমাণ আবেদনকারীদের বছরের হিসাব (সিদ্ধান্ত নিতে সুবিধা)
  const bal = new Map<string, Awaited<ReturnType<typeof leaveBalance>>>();
  for (const r of pending) if (!bal.has(r.m.id)) bal.set(r.m.id, await leaveBalance(inst, r.m, r.l.from.slice(0, 4)));

  return (
    <>
      <PageHead title="কর্মচারীদের ছুটি" sub={`${bn(pending.length)}টি আবেদন অপেক্ষমাণ`} />
      <main className="page">
        <StaffAttNav base={base} active="/leaves" pending={pending.length} />
        {sp.ok && <p className="alert ok">{sp.ok}</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}

        {pending.length > 0 && (
          <section className="card">
            <h2>অপেক্ষমাণ আবেদন</h2>
            {pending.map(({ l, m }) => {
              const b = bal.get(m.id)?.bal.find((x) => x.name === l.type);
              const need = bal.get(m.id)?.days(l) ?? 0;
              return (
                <div key={l.id} className="card" style={{ marginBottom: 10 }}>
                  <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <div>
                      <b>{m.name}</b> <small className="mute">({bn(m.code)})</small> — <b>{l.type}</b>
                      <br />{bnDate(l.from)}{l.to !== l.from ? ` – ${bnDate(l.to)}` : ''} · <b>{bn(need)}</b> কর্মদিবস
                      {l.reason && <><br /><span className="mute">কারণ: {l.reason}</span></>}
                      {b && <><br /><small className="mute">{bn(l.from.slice(0, 4))}: ব্যবহৃত {bn(b.used)}{b.days != null ? ` / ${bn(b.days)}` : ''} দিন{b.left != null && need > b.left ? <b className="sa-late"> — বরাদ্দের চেয়ে {bn(need - b.left)} দিন বেশি</b> : ''}</small></>}
                    </div>
                    <form action={decideLeave.bind(null, slug, l.id)} className="row" style={{ flex: 'none', alignItems: 'end' }}>
                      <label className="lb">মন্তব্য (ঐচ্ছিক)<input name="note" maxLength={200} /></label>
                      <button name="status" value="approved" className="btn p s">অনুমোদন</button>
                      <button name="status" value="rejected" className="btn d s">বাতিল</button>
                    </form>
                  </div>
                </div>
              );
            })}
          </section>
        )}

        <details className="card">
          <summary style={{ cursor: 'pointer', fontWeight: 700 }}>+ অফিস থেকে ছুটি দিন</summary>
          <form action={adminAddLeave.bind(null, slug)} className="fg" style={{ marginTop: 12 }}>
            <label>কর্মী<select name="memberId" required><option value="">বাছাই করুন</option>{members.map((m) => <option key={m.id} value={m.id}>{m.code} · {m.name}</option>)}</select></label>
            <label>ধরন<select name="type">{types.map((t) => <option key={t.name}>{t.name}</option>)}</select></label>
            <label>থেকে<input type="date" name="from" required /></label>
            <label>পর্যন্ত<input type="date" name="to" /></label>
            <label>কারণ<input name="reason" maxLength={300} /></label>
            <div style={{ alignSelf: 'end' }}><SubmitButton>ছুটি দিন</SubmitButton></div>
          </form>
        </details>

        <section className="card">
          <h2>সব ছুটি</h2>
          <div className="scroll">
            <table className="sa-table">
              <thead><tr><th>কর্মী</th><th>ধরন</th><th>তারিখ</th><th>অবস্থা</th><th></th></tr></thead>
              <tbody>
                {rows.filter((r) => r.l.status !== 'pending').map(({ l, m }) => (
                  <tr key={l.id}>
                    <td>{m.name} <small className="mute">({bn(m.code)})</small></td>
                    <td>{l.type}{l.reason && <><br /><small className="mute">{l.reason}</small></>}</td>
                    <td>{bnDate(l.from)}{l.to !== l.from ? ` – ${bnDate(l.to)}` : ''}</td>
                    <td><span className={`sa-tag ${l.status}`}>{ST[l.status] ?? l.status}</span>{l.note && <><br /><small className="mute">{l.note}</small></>}</td>
                    <td><form action={deleteLeave.bind(null, slug, l.id)}><button className="btn s d">মুছুন</button></form></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length === pending.length && <p className="empty">এখনো কোনো ছুটি নেই।</p>}
          <p className="sm mute">{bn(year)} সালের হিসাবে সাপ্তাহিক ছুটি আর প্রতিষ্ঠানের ছুটির দিন গোনা হয় না।</p>
        </section>
      </main>
    </>
  );
}
