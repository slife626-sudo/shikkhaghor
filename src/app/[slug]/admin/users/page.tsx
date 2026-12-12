import { asc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { memberships, users } from '@/db/schema';
import { PageHead } from '@/components/PageHead';
import { bn, bnDate } from '@/lib/format';
import { requireMember } from '@/lib/tenant';
import { onlyInInstitution, ROLE_LABEL } from '@/lib/users';
import { addStaff, removeStaff, resetStaffPassword, updateStaff } from './actions';
import { SubmitButton } from '@/components/SubmitButton';

export const metadata = { title: 'কর্মচারী ও লগইন' };

const MSG: Record<string, string> = {
  added: 'যোগ হয়েছে। নতুন ব্যক্তি প্রথম লগইনে নিজের পাসওয়ার্ড বানাবেন।',
  linked: 'যোগ হয়েছে। এই নম্বরে আগে থেকেই অ্যাকাউন্ট ছিল — তিনি তাঁর পুরোনো পাসওয়ার্ড দিয়েই ঢুকবেন।',
  saved: 'সেভ হয়েছে।',
  reset: 'পাসওয়ার্ড রিসেট হয়েছে। নতুন পাসওয়ার্ডটা তাঁকে জানিয়ে দিন — প্রথম লগইনে তিনি নিজেরটা বানাবেন।',
  removed: 'প্রতিষ্ঠান থেকে সরানো হয়েছে। তিনি আর এই প্রতিষ্ঠানে ঢুকতে পারবেন না।',
};

export default async function StaffPage({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ ok?: string; e?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst, session } = await requireMember(slug, ['admin']);

  const rows = await db
    .select({
      mid: memberships.id, role: memberships.role, designation: memberships.designation,
      uid: users.id, name: users.name, phone: users.phone, lastLogin: users.lastLoginAt, pending: users.mustChangePassword,
    })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(eq(memberships.institutionId, inst.id))
    .orderBy(asc(memberships.role), asc(users.name));
  const own = new Map(await Promise.all(rows.map(async (r) => [r.uid, await onlyInInstitution(r.uid, inst.id)] as const)));

  return (
    <>
      <PageHead title="কর্মচারী ও লগইন" />
      <main className="page">
        {sp.ok && MSG[sp.ok] && <p className="alert ok">{MSG[sp.ok]}</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}

        <form action={addStaff.bind(null, slug)} className="card">
          <h2>নতুন কর্মচারী যোগ করুন</h2>
          <div className="fg">
            <label>নাম<input name="name" required /></label>
            <label>মোবাইল নম্বর (লগইন আইডি)<input name="phone" required inputMode="tel" placeholder="01XXXXXXXXX" /></label>
            <label>ভূমিকা
              <select name="role" defaultValue="teacher">
                <option value="teacher">শিক্ষক — হাজিরা, নম্বর, নোটিশ দেখা</option>
                <option value="accountant">হিসাবরক্ষক — ফি আদায়, রসিদ, বকেয়া</option>
                <option value="admin">অ্যাডমিন — সবকিছু, কর্মচারী ব্যবস্থাপনাসহ</option>
              </select>
            </label>
            <label>পদবি<input name="designation" placeholder="যেমন সহকারী শিক্ষক" /></label>
            <label>প্রথম পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর)<input name="password" minLength={8} autoComplete="new-password" /></label>
          </div>
          <p className="sm mute">প্রথম পাসওয়ার্ডটা কর্মচারীকে জানিয়ে দিন। প্রথম লগইনেই তাঁকে নিজের পাসওয়ার্ড বানাতে বলা হবে।</p>
          <div className="actions"><SubmitButton>যোগ করুন</SubmitButton></div>
        </form>

        <div className="card">
          <h2>এই প্রতিষ্ঠানের সবাই ({bn(rows.length)} জন)</h2>
          <div className="list">
            {rows.map((r) => {
              const isMe = r.uid === session.uid;
              const editable = own.get(r.uid) && !isMe;
              return (
                <div key={r.mid} style={{ display: 'block' }}>
                  <div className="hd" style={{ margin: 0 }}>
                    <span>
                      <b>{r.name}</b>{isMe && ' (আপনি)'}<br />
                      <small className="mute">{bn(r.phone)} · {r.designation || '—'} · শেষ লগইন {r.lastLogin ? bnDate(r.lastLogin) : 'কখনো না'}</small>
                    </span>
                    <span>
                      <span className="chip">{ROLE_LABEL[r.role]}</span>
                      {r.pending && <span className="chip">নিজের পাসওয়ার্ড বানানো বাকি</span>}
                    </span>
                  </div>
                  {isMe ? (
                    <p className="sm mute" style={{ margin: '6px 0 0' }}>নিজের পাসওয়ার্ড বা নম্বর বদলাতে <a href="/account">আমার অ্যাকাউন্ট</a> পাতায় যান।</p>
                  ) : (
                    <details style={{ marginTop: 6 }}>
                      <summary className="sm" style={{ cursor: 'pointer', color: 'var(--acc)' }}>সম্পাদনা / পাসওয়ার্ড রিসেট / সরান</summary>
                      <div className="g2" style={{ marginTop: 10 }}>
                        <form action={updateStaff.bind(null, slug, r.mid)}>
                          <div className="fg" style={{ gridTemplateColumns: '1fr' }}>
                            {editable && <label>নাম<input name="name" defaultValue={r.name} required /></label>}
                            {editable && <label>মোবাইল নম্বর<input name="phone" defaultValue={r.phone ?? ''} required inputMode="tel" /></label>}
                            <label>ভূমিকা
                              <select name="role" defaultValue={r.role}>
                                {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                              </select>
                            </label>
                            <label>পদবি<input name="designation" defaultValue={r.designation ?? ''} /></label>
                          </div>
                          <div className="actions"><SubmitButton className="btn s p">সেভ</SubmitButton></div>
                        </form>
                        <div>
                          {editable ? (
                            <form action={resetStaffPassword.bind(null, slug, r.mid)}>
                              <label className="lb">নতুন অস্থায়ী পাসওয়ার্ড<input name="password" required minLength={8} autoComplete="new-password" /></label>
                              <div className="actions"><button className="btn s">পাসওয়ার্ড রিসেট</button></div>
                            </form>
                          ) : (
                            <p className="sm mute">এই ব্যক্তি অন্য প্রতিষ্ঠানেও যুক্ত, তাই তাঁর নাম, নম্বর বা পাসওয়ার্ড এখান থেকে বদলানো যায় না। প্রয়োজনে সিস্টেম পরিচালকের সাথে যোগাযোগ করুন।</p>
                          )}
                          <form action={removeStaff.bind(null, slug, r.mid)} style={{ marginTop: 14 }}>
                            <button className="btn s d">এই প্রতিষ্ঠান থেকে সরান</button>
                          </form>
                        </div>
                      </div>
                    </details>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </main>
    </>
  );
}
