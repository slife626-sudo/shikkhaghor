import { desc, eq, ilike, inArray, or } from 'drizzle-orm';
import Link from 'next/link';
import { db } from '@/db';
import { institutions, memberships, users } from '@/db/schema';
import { bn, bnDate, normalizePhone } from '@/lib/format';
import { requirePlatform } from '@/lib/tenant';
import { ROLE_LABEL } from '@/lib/users';
import { platformResetPassword, platformUpdateUser } from '../actions';
import { SubmitButton } from '@/components/SubmitButton';

export const metadata = { title: 'সব ব্যবহারকারী' };

const MSG: Record<string, string> = {
  reset: 'পাসওয়ার্ড রিসেট হয়েছে। নতুন পাসওয়ার্ডটা তাঁকে জানিয়ে দিন — প্রথম লগইনে তিনি নিজেরটা বানাবেন।',
  saved: 'সেভ হয়েছে।',
};

export default async function PlatformUsers({ searchParams }: { searchParams: Promise<{ q?: string; ok?: string; e?: string }> }) {
  const session = await requirePlatform();
  const { q = '', ok, e } = await searchParams;
  const phone = normalizePhone(q);
  const list = await db.query.users.findMany({
    where: q ? or(ilike(users.name, `%${q}%`), phone.length >= 4 ? ilike(users.phone, `%${phone}%`) : undefined, ilike(users.email, `%${q}%`)) : undefined,
    orderBy: desc(users.createdAt),
    limit: 50,
  });
  const ms = list.length
    ? await db.select({ uid: memberships.userId, role: memberships.role, name: institutions.name, slug: institutions.slug })
        .from(memberships).innerJoin(institutions, eq(institutions.id, memberships.institutionId))
        .where(inArray(memberships.userId, list.map((u) => u.id)))
    : [];

  return (
    <main className="page" style={{ margin: '0 auto' }}>
      <div className="hd"><h1>সব ব্যবহারকারী</h1><Link className="btn" href="/platform">← প্রতিষ্ঠানসমূহ</Link></div>
      {ok && MSG[ok] && <p className="alert ok">{MSG[ok]}</p>}
      {e && <p className="alert bad">{e}</p>}
      <form className="card row">
        <label className="lb">নাম, মোবাইল নম্বর বা ইমেইল দিয়ে খুঁজুন<input name="q" defaultValue={q} /></label>
        <button className="btn">খুঁজুন</button>
      </form>
      <div className="card">
        <p className="sm mute">{q ? `${bn(list.length)} জন পাওয়া গেছে` : 'সর্বশেষ ৫০ জন'}</p>
        <div className="list">
          {list.map((u) => {
            const mine = ms.filter((m) => m.uid === u.id);
            const isMe = u.id === session.uid;
            return (
              <div key={u.id} style={{ display: 'block' }}>
                <div className="hd" style={{ margin: 0 }}>
                  <span><b>{u.name}</b>{isMe && ' (আপনি)'}<br /><small className="mute">{bn(u.phone)}{u.email ? ` · ${u.email}` : ''} · শেষ লগইন {u.lastLoginAt ? bnDate(u.lastLoginAt) : 'কখনো না'}</small></span>
                  <span>
                    {u.isPlatformAdmin && <span className="chip">প্ল্যাটফর্ম মালিক</span>}
                    {mine.map((m) => <Link key={m.slug} className="chip" href={`/platform/institutions/${m.slug}`}>{m.name} · {ROLE_LABEL[m.role]}</Link>)}
                    {u.mustChangePassword && <span className="chip">নিজের পাসওয়ার্ড বানানো বাকি</span>}
                  </span>
                </div>
                {isMe ? (
                  <p className="sm mute" style={{ margin: '6px 0 0' }}>নিজের তথ্য বদলাতে <Link href="/account">আমার অ্যাকাউন্ট</Link> পাতায় যান।</p>
                ) : (
                  <details style={{ marginTop: 6 }}>
                    <summary className="sm" style={{ cursor: 'pointer', color: 'var(--acc)' }}>সম্পাদনা / পাসওয়ার্ড রিসেট</summary>
                    <div className="g2" style={{ marginTop: 10 }}>
                      <form action={platformUpdateUser.bind(null, u.id, '/platform/users')}>
                        <div className="fg" style={{ gridTemplateColumns: '1fr' }}>
                          <label>নাম<input name="name" defaultValue={u.name} required /></label>
                          <label>মোবাইল নম্বর<input name="phone" defaultValue={u.phone ?? ''} required inputMode="tel" /></label>
                        </div>
                        <div className="actions"><SubmitButton className="btn s p">সেভ</SubmitButton></div>
                      </form>
                      <form action={platformResetPassword.bind(null, u.id, '/platform/users')}>
                        <label className="lb">নতুন অস্থায়ী পাসওয়ার্ড<input name="password" required minLength={8} autoComplete="new-password" /></label>
                        <div className="actions"><button className="btn s">পাসওয়ার্ড রিসেট</button></div>
                      </form>
                    </div>
                  </details>
                )}
              </div>
            );
          })}
          {!list.length && <p className="empty">কাউকে পাওয়া যায়নি।</p>}
        </div>
      </div>
    </main>
  );
}
