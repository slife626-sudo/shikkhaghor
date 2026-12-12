import { sql } from 'drizzle-orm';
import Link from 'next/link';
import { db } from '@/db';
import { institutions, students } from '@/db/schema';
import { bn, bnDate } from '@/lib/format';
import { requirePlatform } from '@/lib/tenant';
import { TERMS, term } from '@/lib/terms';
import { SubmitButton } from '@/components/SubmitButton';
import { logout } from '../login/actions';
import { addInstitution, setStatus } from './actions';
import { instBase } from '@/lib/paths';

export const metadata = { title: 'প্ল্যাটফর্ম' };

export default async function PlatformPage({ searchParams }: { searchParams: Promise<{ e?: string; ok?: string }> }) {
  await requirePlatform();
  const sp = await searchParams;
  const rows = await db
    .select({
      id: institutions.id, slug: institutions.slug, name: institutions.name, type: institutions.type,
      status: institutions.status, createdAt: institutions.createdAt,
      students: sql<number>`(select count(*) from ${students} where ${students.institutionId} = ${institutions.id} and ${students.status} = 'active')`.mapWith(Number),
    })
    .from(institutions)
    .orderBy(institutions.createdAt);

  return (
    <main className="page" style={{ margin: '0 auto' }}>
      <div className="hd"><h1>প্ল্যাটফর্ম — প্রতিষ্ঠানসমূহ</h1><span className="row" style={{ flex: 'none' }}><Link className="btn" href="/platform/users">সব ব্যবহারকারী</Link><Link className="btn" href="/account">আমার অ্যাকাউন্ট</Link><form action={logout}><button className="btn">লগআউট</button></form></span></div>
      {sp.e && <p className="alert bad">{sp.e}</p>}
      {sp.ok && <p className="alert ok">প্রতিষ্ঠান তৈরি হয়েছে।</p>}
      <div className="tiles">
        <div className="tile hi"><span>প্রতিষ্ঠান</span><b>{bn(rows.length)}</b><span>ট্রায়ালে {bn(rows.filter((r) => r.status === 'trial').length)}টি</span></div>
        <div className="tile"><span>মোট শিক্ষার্থী</span><b>{bn(rows.reduce((a, r) => a + r.students, 0))}</b></div>
      </div>
      <div className="card scroll">
        <table className="stack">
          <thead><tr><th>প্রতিষ্ঠান</th><th>ধরন</th><th>শিক্ষার্থী</th><th>তৈরি</th><th>অবস্থা</th><th /></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td><b>{r.name}</b><br /><small className="mute">/{r.slug}</small></td>
                <td>{term(r.type).label}</td>
                <td>{bn(r.students)}</td>
                <td>{bnDate(r.createdAt)}</td>
                <td><span className="chip">{r.status === 'active' ? 'সক্রিয়' : r.status === 'trial' ? 'ট্রায়াল' : 'বন্ধ'}</span></td>
                <td className="r">
                  <form action={setStatus} style={{ display: 'inline' }}>
                    <input type="hidden" name="id" value={r.id} />
                    <select name="status" defaultValue={r.status} aria-label="অবস্থা" style={{ width: 'auto', minHeight: 36 }}>
                      <option value="trial">ট্রায়াল</option><option value="active">সক্রিয়</option><option value="suspended">বন্ধ</option>
                    </select>{' '}
                    <button className="btn s">বদলান</button>
                  </form>{' '}
                  <Link className="btn s" href={`/platform/institutions/${r.slug}`}>ব্যবহারকারী</Link>{' '}
                  <Link className="btn p s" href={`${instBase(r.slug)}/admin`}>প্রবেশ</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="card">
        <h2>নতুন প্রতিষ্ঠান নিবন্ধন</h2>
        <form action={addInstitution}>
          <div className="fg">
            <label>প্রতিষ্ঠানের নাম<input name="name" required /></label>
            <label>ধরন<select name="type">{Object.entries(TERMS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></label>
            <label>ওয়েব ঠিকানা (ইংরেজি ছোট হাতের, - চলবে)<input name="slug" required pattern="[a-z0-9-]{3,40}" placeholder="sobujbag-school" /></label>
            <label>ঠিকানা<input name="address" /></label>
            <label>প্রতিষ্ঠানের ফোন<input name="phone" /></label>
            <label>প্রধানের নাম<input name="headName" /></label>
            <label>অ্যাডমিনের নাম<input name="adminName" required /></label>
            <label>অ্যাডমিনের মোবাইল (লগইন আইডি)<input name="adminPhone" required inputMode="tel" /></label>
            <label>অ্যাডমিনের প্রথম পাসওয়ার্ড<input name="adminPassword" required minLength={8} /></label>
          </div>
          {sp.e && <p className="alert bad" style={{ marginTop: 12 }}>{sp.e}</p>}
          <div className="actions"><SubmitButton pendingText="তৈরি হচ্ছে… (কয়েক সেকেন্ড লাগতে পারে)">নিবন্ধন করুন</SubmitButton></div>
        </form>
      </div>
    </main>
  );
}
