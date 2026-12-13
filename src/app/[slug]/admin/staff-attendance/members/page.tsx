import { asc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { memberships, users } from '@/db/schema';
import { saMembers, saShifts, saSites } from '@/db/schema-staff';
import { PageHead } from '@/components/PageHead';
import { StaffAttNav } from '@/components/StaffAttNav';
import { SubmitButton } from '@/components/SubmitButton';
import { bn } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';
import { importLoginUsers, resetDevice, saveMember } from '../actions';
import '../staff-att.css';

export const metadata = { title: 'হাজিরার কর্মী' };

type M = typeof saMembers.$inferSelect;

export default async function Members({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ ok?: string; e?: string }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst } = await requireMember(slug, ['admin']);
  const base = `${instBase(slug)}/admin/staff-attendance`;
  const [list, sites, shifts, logins] = await Promise.all([
    db.select().from(saMembers).where(eq(saMembers.institutionId, inst.id)).orderBy(asc(saMembers.code)),
    db.select().from(saSites).where(eq(saSites.institutionId, inst.id)),
    db.select().from(saShifts).where(eq(saShifts.institutionId, inst.id)),
    db.select({ id: memberships.id, name: users.name, phone: users.phone }).from(memberships).innerJoin(users, eq(users.id, memberships.userId)).where(eq(memberships.institutionId, inst.id)),
  ]);
  const sorted = [...list].sort((a, b) => Number(b.active) - Number(a.active) || a.code.localeCompare(b.code, 'en', { numeric: true }));
  const nextCode = String(Math.max(100, ...list.map((m) => Number(m.code)).filter(Number.isFinite)) + 1);
  const linked = new Set(list.map((m) => m.membershipId).filter(Boolean));
  const notLinked = logins.filter((l) => !linked.has(l.id)).length;

  const Form = ({ m }: { m?: M }) => (
    <form action={saveMember.bind(null, slug)} style={{ display: 'grid', gap: 10 }}>
      {m && <input type="hidden" name="id" value={m.id} />}
      <div className="fg">
        <label>কর্মী-কোড<input name="code" defaultValue={m?.code ?? nextCode} required inputMode="numeric" /></label>
        <label>নাম<input name="name" defaultValue={m?.name} required /></label>
        <label>পদবি<input name="designation" defaultValue={m?.designation ?? ''} placeholder="যেমন সহকারী শিক্ষক, দারোয়ান" /></label>
        <label>মোবাইল<input name="phone" defaultValue={m?.phone ?? ''} inputMode="tel" /></label>
        <label>{m ? 'নতুন PIN (বদলাতে চাইলে)' : 'PIN (৪–৮ অঙ্ক)'}<input name="pin" inputMode="numeric" pattern="[0-9০-৯]{4,8}" required={!m} autoComplete="off" /></label>
        <label>হাজিরার লোকেশন<select name="siteId" defaultValue={m?.siteId ?? sites.find((s) => s.active)?.id ?? ''}><option value="">— বাছাই করুন —</option>{sites.filter((s) => s.active || s.id === m?.siteId).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <label>শিফট<select name="shiftId" defaultValue={m?.shiftId ?? shifts[0]?.id ?? ''}><option value="">সাধারণ (৮টা–৪টা)</option>{shifts.map((s) => <option key={s.id} value={s.id}>{s.name} ({bn(s.start)}–{bn(s.end)})</option>)}</select></label>
        <label>লগইন অ্যাকাউন্ট (থাকলে)<select name="membershipId" defaultValue={m?.membershipId ?? ''}><option value="">নেই — শুধু কোড ও PIN</option>{logins.filter((l) => !linked.has(l.id) || l.id === m?.membershipId).map((l) => <option key={l.id} value={l.id}>{l.name}{l.phone ? ` (${l.phone})` : ''}</option>)}</select></label>
        <label>যোগদানের তারিখ<input type="date" name="joinDate" defaultValue={m?.joinDate ?? ''} /></label>
        <label>শেষ কর্মদিবস<input type="date" name="leaveDate" defaultValue={m?.leaveDate ?? ''} /></label>
        {m && <label>অবস্থা<select name="active" defaultValue={m.active ? 'on' : 'off'}><option value="on">সক্রিয়</option><option value="off">নিষ্ক্রিয় (হাজিরা দিতে পারবেন না)</option></select></label>}
      </div>
      <div><SubmitButton>{m ? 'সেভ করুন' : 'কর্মী যোগ করুন'}</SubmitButton></div>
    </form>
  );

  return (
    <>
      <PageHead title="হাজিরার কর্মী" sub={`${bn(list.filter((m) => m.active).length)} জন সক্রিয়`} />
      <main className="page">
        <StaffAttNav base={base} active="/members" />
        {sp.ok && <p className="alert ok">{sp.ok}</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}
        {!sites.length && <p className="alert">আগে <a href={`${base}/setup`}>লোকেশন ও শিফট</a> পাতায় হাজিরার লোকেশন যোগ করুন — লোকেশন ছাড়া কেউ হাজিরা দিতে পারবেন না।</p>}

        <details className="card" open={!list.length}>
          <summary style={{ cursor: 'pointer', fontWeight: 700 }}>+ নতুন কর্মী (দারোয়ান, বাবুর্চি, অফিস সহকারী সহ যে কেউ)</summary>
          <div style={{ marginTop: 12 }}><Form /></div>
        </details>

        {notLinked > 0 && (
          <form action={importLoginUsers.bind(null, slug)} className="card row" style={{ alignItems: 'end' }}>
            <p style={{ flex: '1 1 100%', margin: 0 }}>সিস্টেমে লগইন থাকা <b>{bn(notLinked)}</b> জন (শিক্ষক, হিসাবরক্ষক, অ্যাডমিন) এখনো হাজিরার তালিকায় নেই। একবারে আনুন — কোড নিজে থেকে বসবে, সবাই একই শুরুর PIN পাবেন। তাঁরা নিজেদের লগইন দিয়েও হাজিরা দিতে পারবেন।</p>
            <label className="lb">শুরুর PIN<input name="pin" inputMode="numeric" required pattern="[0-9০-৯]{4,8}" /></label>
            <label className="lb">লোকেশন<select name="siteId">{sites.filter((s) => s.active).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}<option value="">পরে ঠিক করব</option></select></label>
            <label className="lb">শিফট<select name="shiftId"><option value="">সাধারণ</option>{shifts.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
            <SubmitButton>সবাইকে আনুন</SubmitButton>
          </form>
        )}

        <div className="card">
          <div className="scroll">
            <table className="sa-table">
              <thead><tr><th>কোড</th><th>কর্মী</th><th>লোকেশন · শিফট</th><th>মোবাইল</th><th></th></tr></thead>
              <tbody>
                {sorted.map((m) => (
                  <tr key={m.id} style={m.active ? undefined : { opacity: 0.55 }}>
                    <td><b>{bn(m.code)}</b></td>
                    <td><b>{m.name}</b>{!m.active && <span className="sa-tag A" style={{ marginLeft: 6 }}>নিষ্ক্রিয়</span>}<br /><small className="mute">{[m.designation, m.phone, m.membershipId ? 'লগইন আছে' : ''].filter(Boolean).join(' · ')}</small></td>
                    <td>{sites.find((s) => s.id === m.siteId)?.name ?? <span className="sa-late">লোকেশন নেই</span>}<br /><small className="mute">{shifts.find((s) => s.id === m.shiftId)?.name ?? 'সাধারণ'}</small></td>
                    <td>
                      {m.deviceId ? <>✓ নিবন্ধিত<form action={resetDevice.bind(null, slug, m.id)}><button className="btn s" title="নতুন মোবাইলে হাজিরা দিতে চাইলে">মোবাইল রিসেট</button></form></> : <span className="mute">এখনো লগইন করেননি</span>}
                    </td>
                    <td>
                      <details>
                        <summary className="btn s">সম্পাদনা</summary>
                        <div style={{ marginTop: 10, minWidth: 'min(80vw, 760px)' }}><Form m={m} /></div>
                      </details>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!list.length && <p className="empty">এখনো কোনো কর্মী নেই।</p>}
          <p className="sm mute">PIN নিরাপদভাবে (হ্যাশ করে) রাখা হয় — ভুলে গেলে "সম্পাদনা" থেকে নতুন PIN দিন। মোবাইল-লক চালু থাকলে প্রত্যেকে শুধু নিজের নিবন্ধিত মোবাইল থেকেই হাজিরা দিতে পারেন।</p>
        </div>
      </main>
    </>
  );
}
