import { asc, eq } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { memberships, users } from '@/db/schema';
import { bn, bnDate } from '@/lib/format';
import { getInstitution, requirePlatform } from '@/lib/tenant';
import { term } from '@/lib/terms';
import { ROLE_LABEL } from '@/lib/users';
import { platformAddMember, platformRemoveMember, platformResetPassword, platformSetRole } from '../../actions';
import { SubmitButton } from '@/components/SubmitButton';
import { instBase } from '@/lib/paths';

const MSG: Record<string, string> = {
  added: 'যোগ হয়েছে। প্রথম লগইনে তিনি নিজের পাসওয়ার্ড বানাবেন।',
  linked: 'যোগ হয়েছে। এই নম্বরে আগে থেকেই অ্যাকাউন্ট ছিল — পুরোনো পাসওয়ার্ডই থাকবে।',
  saved: 'সেভ হয়েছে।',
  reset: 'পাসওয়ার্ড রিসেট হয়েছে। নতুন পাসওয়ার্ডটা তাঁকে জানিয়ে দিন।',
  removed: 'সরানো হয়েছে।',
};

export default async function PlatformInstitution({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ ok?: string; e?: string }>;
}) {
  await requirePlatform();
  const { slug } = await params;
  const sp = await searchParams;
  const inst = await getInstitution(slug);
  if (!inst) notFound();
  const rows = await db
    .select({ mid: memberships.id, role: memberships.role, designation: memberships.designation, uid: users.id, name: users.name, phone: users.phone, lastLogin: users.lastLoginAt })
    .from(memberships).innerJoin(users, eq(users.id, memberships.userId))
    .where(eq(memberships.institutionId, inst.id))
    .orderBy(asc(memberships.role), asc(users.name));
  const back = `/platform/institutions/${slug}`;

  return (
    <main className="page" style={{ margin: '0 auto' }}>
      <div className="hd">
        <div><h1 style={{ margin: 0 }}>{inst.name}</h1><span className="mute">{term(inst.type).label} · /{inst.slug}</span></div>
        <span className="row" style={{ flex: 'none' }}><Link className="btn" href="/platform">← প্রতিষ্ঠানসমূহ</Link><Link className="btn p" href={`${instBase(slug)}/admin`}>প্যানেলে প্রবেশ</Link></span>
      </div>
      {sp.ok && MSG[sp.ok] && <p className="alert ok">{MSG[sp.ok]}</p>}
      {sp.e && <p className="alert bad">{sp.e}</p>}

      <form action={platformAddMember.bind(null, inst.id, back)} className="card">
        <h2>ব্যক্তি যোগ করুন</h2>
        <div className="fg">
          <label>নাম<input name="name" required /></label>
          <label>মোবাইল নম্বর<input name="phone" required inputMode="tel" /></label>
          <label>ভূমিকা<select name="role" defaultValue="admin">{Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label>পদবি<input name="designation" /></label>
          <label>প্রথম পাসওয়ার্ড<input name="password" minLength={8} autoComplete="new-password" /></label>
        </div>
        <div className="actions"><SubmitButton>যোগ করুন</SubmitButton></div>
      </form>

      <div className="card">
        <h2>সদস্য ({bn(rows.length)} জন)</h2>
        <div className="list">
          {rows.map((r) => (
            <div key={r.mid} style={{ display: 'block' }}>
              <div className="hd" style={{ margin: 0 }}>
                <span><b>{r.name}</b><br /><small className="mute">{bn(r.phone)} · {r.designation || '—'} · শেষ লগইন {r.lastLogin ? bnDate(r.lastLogin) : 'কখনো না'}</small></span>
                <span className="chip">{ROLE_LABEL[r.role]}</span>
              </div>
              <details style={{ marginTop: 6 }}>
                <summary className="sm" style={{ cursor: 'pointer', color: 'var(--acc)' }}>ভূমিকা / পাসওয়ার্ড রিসেট / সরান</summary>
                <div className="g2" style={{ marginTop: 10 }}>
                  <form action={platformSetRole.bind(null, r.mid, back)} className="row">
                    <label className="lb">ভূমিকা<select name="role" defaultValue={r.role}>{Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
                    <SubmitButton className="btn s p">সেভ</SubmitButton>
                  </form>
                  <form action={platformResetPassword.bind(null, r.uid, back)} className="row">
                    <label className="lb">নতুন অস্থায়ী পাসওয়ার্ড<input name="password" required minLength={8} autoComplete="new-password" /></label>
                    <button className="btn s">রিসেট</button>
                  </form>
                </div>
                <form action={platformRemoveMember.bind(null, r.mid, back)} style={{ marginTop: 10 }}>
                  <button className="btn s d">এই প্রতিষ্ঠান থেকে সরান</button>
                </form>
              </details>
            </div>
          ))}
          {!rows.length && <p className="empty">কেউ নেই — ওপরের ফর্ম দিয়ে অ্যাডমিন যোগ করুন।</p>}
        </div>
      </div>
    </main>
  );
}
