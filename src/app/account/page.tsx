import { eq } from 'drizzle-orm';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { db } from '@/db';
import { institutions, memberships, users } from '@/db/schema';
import { getSession } from '@/lib/auth';
import { bn } from '@/lib/format';
import { ROLE_LABEL } from '@/lib/users';
import { logout } from '../login/actions';
import { changeOwnPassword, updateOwnProfile } from './actions';
import { SubmitButton } from '@/components/SubmitButton';
import { instBase } from '@/lib/paths';

export const metadata = { title: 'আমার অ্যাকাউন্ট' };

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ force?: string; ok?: string; e?: string; np?: string }> }) {
  const session = await getSession();
  if (!session) redirect('/login?next=/account');
  const sp = await searchParams;
  const me = (await db.query.users.findFirst({ where: eq(users.id, session.uid) }))!;
  const mine = await db
    .select({ slug: institutions.slug, name: institutions.name, role: memberships.role })
    .from(memberships)
    .innerJoin(institutions, eq(institutions.id, memberships.institutionId))
    .where(eq(memberships.userId, me.id));
  const forced = me.mustChangePassword;

  return (
    <main className="page" style={{ margin: '0 auto', maxWidth: 760 }}>
      <div className="hd">
        <h1>আমার অ্যাকাউন্ট</h1>
        <form action={logout}><button className="btn">লগআউট</button></form>
      </div>

      {forced && <p className="alert bad">নিরাপত্তার জন্য আগে নিজের একটা নতুন পাসওয়ার্ড বানান। এটা না করা পর্যন্ত অন্য পাতা খুলবে না।</p>}
      {sp.ok === 'pw' && <p className="alert ok">পাসওয়ার্ড বদলানো হয়েছে। অন্য সব ডিভাইস থেকে লগআউট হয়ে গেছে।</p>}
      {sp.ok === 'profile' && <p className="alert ok">তথ্য সেভ হয়েছে।</p>}
      {sp.e && <p className="alert bad">{sp.e}</p>}
      {sp.np && (
        <div className="alert">
          <b>অভিভাবক পোর্টাল এই অ্যাকাউন্টে খোলে না।</b> পোর্টাল শুধু অভিভাবকের লগইনে খোলে — আপনি এই প্রতিষ্ঠানে কোনো শিক্ষার্থীর অভিভাবক হিসেবে যুক্ত নন।
          <br />অভিভাবককে লগইন দিতে: অ্যাডমিন → শিক্ষার্থী → শিক্ষার্থীর প্রোফাইল → <b>"অভিভাবকের লগইন"</b> অংশে একটা অস্থায়ী পাসওয়ার্ড দিন। অভিভাবক তাঁর মোবাইল নম্বর ও সেই পাসওয়ার্ডে লগইন করবেন।
          {mine.some((m) => m.slug === sp.np) && <><br /><Link className="btn s" style={{ marginTop: 8 }} href={`${instBase(sp.np)}/admin`}>অ্যাডমিন প্যানেলে যান</Link></>}
        </div>
      )}

      <form action={changeOwnPassword} className="card">
        <h2>পাসওয়ার্ড বদলান</h2>
        <div className="fg">
          <label>এখনকার পাসওয়ার্ড<input name="current" type="password" required autoComplete="current-password" /></label>
          <label>নতুন পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর)<input name="next" type="password" required minLength={8} autoComplete="new-password" /></label>
          <label>নতুন পাসওয়ার্ড আবার<input name="confirm" type="password" required minLength={8} autoComplete="new-password" /></label>
        </div>
        <p className="sm mute">পাসওয়ার্ড বদলালে অন্য যেসব মোবাইল বা কম্পিউটারে লগইন করা আছে, সেখান থেকে নিজে নিজে লগআউট হয়ে যাবে।</p>
        <div className="actions"><SubmitButton>পাসওয়ার্ড বদলান</SubmitButton></div>
      </form>

      {!forced && (
        <form action={updateOwnProfile} className="card">
          <h2>নিজের তথ্য</h2>
          <div className="fg">
            <label>নাম<input name="name" defaultValue={me.name} required /></label>
            <label>মোবাইল নম্বর (লগইন আইডি)<input name="phone" defaultValue={me.phone ?? ''} required inputMode="tel" /></label>
            <label>ইমেইল (ঐচ্ছিক — এটা দিয়েও লগইন করা যাবে)<input name="email" type="email" defaultValue={me.email ?? ''} /></label>
          </div>
          <div className="actions"><SubmitButton>সেভ করুন</SubmitButton></div>
        </form>
      )}

      {!forced && (
        <div className="card">
          <h2>আমার প্রতিষ্ঠান</h2>
          <div className="list">
            {me.isPlatformAdmin && <div><span><b>প্ল্যাটফর্ম মালিক</b><br /><small className="mute">সব প্রতিষ্ঠান</small></span><Link className="btn s p" href="/platform">প্ল্যাটফর্ম</Link></div>}
            {mine.map((m) => (
              <div key={m.slug}><span><b>{m.name}</b><br /><small className="mute">{ROLE_LABEL[m.role]}</small></span><Link className="btn s" href={`${instBase(m.slug)}/admin`}>প্রবেশ</Link></div>
            ))}
            {!me.isPlatformAdmin && !mine.length && <p className="mute">কোনো প্রতিষ্ঠানের সাথে যুক্ত নন।</p>}
          </div>
          <p className="sm mute">মোট {bn(mine.length)}টি প্রতিষ্ঠান</p>
        </div>
      )}
    </main>
  );
}
