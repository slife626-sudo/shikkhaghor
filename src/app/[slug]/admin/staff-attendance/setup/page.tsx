import { asc, desc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { saHolidays, saShifts, saSites } from '@/db/schema-staff';
import { PageHead } from '@/components/PageHead';
import { SiteLocationPicker } from '@/components/SiteLocationPicker';
import { StaffAttNav } from '@/components/StaffAttNav';
import { SubmitButton } from '@/components/SubmitButton';
import { getConfig } from '@/lib/config';
import { bn, bnDate } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { WEEKDAYS } from '@/lib/staff-att-engine';
import { requireMember } from '@/lib/tenant';
import { addHoliday, deleteHoliday, deleteShift, deleteSite, saveAttSettings, saveShift, saveSite } from '../actions';
import '../staff-att.css';

export const metadata = { title: 'হাজিরার লোকেশন ও শিফট' };

export default async function Setup({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ ok?: string; e?: string }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst } = await requireMember(slug, ['admin']);
  const base = `${instBase(slug)}/admin/staff-attendance`;
  const opt = getConfig(inst.site, inst.type).staffAtt;
  const [sites, shifts, hols] = await Promise.all([
    db.select().from(saSites).where(eq(saSites.institutionId, inst.id)).orderBy(asc(saSites.createdAt)),
    db.select().from(saShifts).where(eq(saShifts.institutionId, inst.id)).orderBy(asc(saShifts.createdAt)),
    db.select().from(saHolidays).where(eq(saHolidays.institutionId, inst.id)).orderBy(desc(saHolidays.from)).limit(60),
  ]);
  const ShiftForm = ({ s }: { s?: typeof shifts[number] }) => (
    <form action={saveShift.bind(null, slug)} style={{ display: 'grid', gap: 10 }}>
      {s && <input type="hidden" name="id" value={s.id} />}
      <div className="fg">
        <label>শিফটের নাম<input name="name" defaultValue={s?.name ?? ''} required placeholder="যেমন সকাল, দিবা, নৈশপ্রহরী" /></label>
        <label>শুরু<input type="time" name="start" defaultValue={s?.start ?? '08:00'} required /></label>
        <label>শেষ<input type="time" name="end" defaultValue={s?.end ?? '16:00'} required /></label>
        <label>দেরির ছাড় (মিনিট)<input name="grace" inputMode="numeric" defaultValue={s?.graceMin ?? 10} /></label>
      </div>
      <div className="row" style={{ alignItems: 'center', gap: 12 }}>
        <span className="sm mute">সাপ্তাহিক ছুটি:</span>
        {WEEKDAYS.map((w, i) => (
          <label key={i} style={{ display: 'inline-flex', gap: 6, alignItems: 'center', flex: 'none', color: 'var(--ink)' }}>
            <input type="checkbox" name="off" value={i} defaultChecked={(s?.weeklyOff ?? [5]).includes(i)} style={{ width: 18, minHeight: 18 }} />{w}
          </label>
        ))}
      </div>
      <div><SubmitButton>{s ? 'সেভ' : 'শিফট যোগ করুন'}</SubmitButton></div>
    </form>
  );
  const rows = [...opt.leaveTypes, { name: '', days: null, paid: true }, { name: '', days: null, paid: true }];

  return (
    <>
      <PageHead title="লোকেশন, শিফট ও নিয়ম" />
      <main className="page">
        <StaffAttNav base={base} active="/setup" />
        {sp.ok && <p className="alert ok">{sp.ok}</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}

        <section className="card">
          <h2>হাজিরার লোকেশন</h2>
          <p className="sm mute">প্রতিটি লোকেশনের চারপাশে একটি বৃত্ত — কর্মী এর ভেতরে থাকলেই চেক-ইন/আউট নেওয়া হয়। একাধিক ক্যাম্পাস / শাখা থাকলে আলাদা আলাদা যোগ করুন।</p>
          {sites.map((s) => (
            <details key={s.id} className="card" style={{ marginBottom: 10, opacity: s.active ? 1 : 0.6 }}>
              <summary style={{ cursor: 'pointer' }}><b>{s.name}</b> · সীমা {bn(s.radius)} মি{s.active ? '' : ' · বন্ধ'} · <a href={`https://maps.google.com/?q=${s.lat},${s.lng}`} target="_blank" rel="noreferrer">ম্যাপে দেখুন</a></summary>
              <form action={saveSite.bind(null, slug)} style={{ display: 'grid', gap: 10, marginTop: 12 }}>
                <input type="hidden" name="id" value={s.id} />
                <label className="lb">নাম<input name="name" defaultValue={s.name} required /></label>
                <SiteLocationPicker lat={s.lat} lng={s.lng} radius={s.radius} />
                <label className="lb">অবস্থা<select name="active" defaultValue={s.active ? 'on' : 'off'}><option value="on">চালু</option><option value="off">বন্ধ</option></select></label>
                <div className="row"><SubmitButton>সেভ</SubmitButton></div>
              </form>
              {s.active && <form action={deleteSite.bind(null, slug, s.id)} style={{ marginTop: 8 }}><button className="btn s d">বন্ধ করুন</button></form>}
            </details>
          ))}
          <details className="card" open={!sites.length}>
            <summary style={{ cursor: 'pointer', fontWeight: 700 }}>+ নতুন লোকেশন</summary>
            <form action={saveSite.bind(null, slug)} style={{ display: 'grid', gap: 10, marginTop: 12 }}>
              <label className="lb">নাম<input name="name" required placeholder="যেমন মূল ক্যাম্পাস" defaultValue={sites.length ? '' : 'মূল ক্যাম্পাস'} /></label>
              <SiteLocationPicker />
              <div><SubmitButton>লোকেশন যোগ করুন</SubmitButton></div>
            </form>
            <p className="sm mute">সবচেয়ে সহজ: প্রতিষ্ঠানের মাঝখানে দাঁড়িয়ে মোবাইল থেকে এই পাতা খুলে "আমার এখনকার লোকেশন" চাপুন।</p>
          </details>
        </section>

        <section className="card">
          <h2>শিফট</h2>
          <p className="sm mute">দেরির ছাড় পেরিয়ে এলে "দেরিতে" ধরা হয়, আর দেরি গোনা হয় শিফট শুরু থেকে। শেষের সময় শুরুর আগে হলে (যেমন ২২:০০–০৬:০০) রাতের শিফট ধরা হয়।</p>
          {shifts.map((s) => (
            <details key={s.id} className="card" style={{ marginBottom: 10 }}>
              <summary style={{ cursor: 'pointer' }}><b>{s.name}</b> · {bn(s.start)}–{bn(s.end)} · ছাড় {bn(s.graceMin)} মিনিট · সাপ্তাহিক ছুটি {s.weeklyOff.map((w) => WEEKDAYS[w]).join(', ') || 'নেই'}</summary>
              <div style={{ marginTop: 12 }}><ShiftForm s={s} /></div>
              <form action={deleteShift.bind(null, slug, s.id)} style={{ marginTop: 8 }}><button className="btn s d">মুছুন</button></form>
            </details>
          ))}
          <details className="card" open={!shifts.length}>
            <summary style={{ cursor: 'pointer', fontWeight: 700 }}>+ নতুন শিফট</summary>
            <div style={{ marginTop: 12 }}><ShiftForm /></div>
          </details>
        </section>

        <section className="card">
          <h2>ছুটির দিন (প্রতিষ্ঠান বন্ধ)</h2>
          <form action={addHoliday.bind(null, slug)} className="row" style={{ alignItems: 'end' }}>
            <label className="lb">থেকে<input type="date" name="from" required /></label>
            <label className="lb">পর্যন্ত<input type="date" name="to" /></label>
            <label className="lb" style={{ flex: '2 1 220px' }}>নাম<input name="name" required placeholder="যেমন বিজয় দিবস, ঈদুল ফিতরের ছুটি" /></label>
            <SubmitButton>যোগ করুন</SubmitButton>
          </form>
          <div className="list" style={{ marginTop: 10 }}>
            {hols.map((h) => (
              <div key={h.id}><span><b>{h.name}</b> · {bnDate(h.from)}{h.to !== h.from ? ` – ${bnDate(h.to)}` : ''}</span><form action={deleteHoliday.bind(null, slug, h.id)}><button className="btn s d">মুছুন</button></form></div>
            ))}
          </div>
          {!hols.length && <p className="mute sm">কোনো ছুটির দিন যোগ করা নেই।</p>}
        </section>

        <section className="card">
          <h2>নিয়ম ও ছুটির ধরন</h2>
          <form action={saveAttSettings.bind(null, slug)} style={{ display: 'grid', gap: 14 }}>
            <div className="fg">
              <label>GPS নির্ভুলতার সীমা (মিটার)<input name="maxAccuracy" inputMode="numeric" defaultValue={opt.maxAccuracy} /></label>
            </div>
            <label style={{ display: 'flex', gap: 10, alignItems: 'center' }}><input type="checkbox" name="deviceLock" defaultChecked={opt.deviceLock} style={{ width: 20, minHeight: 20 }} /> <span><b>মোবাইল-লক</b> — প্রত্যেকে শুধু নিজের নিবন্ধিত মোবাইল থেকে হাজিরা দিতে পারবেন (অন্যের হয়ে হাজিরা ঠেকায়)</span></label>
            <label style={{ display: 'flex', gap: 10, alignItems: 'center' }}><input type="checkbox" name="selfLeave" defaultChecked={opt.selfLeave} style={{ width: 20, minHeight: 20 }} /> <span><b>কর্মী নিজে ছুটির আবেদন করতে পারবেন</b> (মোবাইলের হাজিরা পাতা থেকে)</span></label>
            <div>
              <b>ছুটির ধরন</b>
              <div className="scroll"><table className="sa-table" style={{ marginTop: 6 }}>
                <thead><tr><th>নাম</th><th>বছরে কত দিন (ফাঁকা = সীমা নেই)</th><th>বেতন</th></tr></thead>
                <tbody>
                  {rows.map((t, i) => (
                    <tr key={i}>
                      <td><input name="lt_name" defaultValue={t.name} placeholder={i >= opt.leaveTypes.length ? 'নতুন ধরন (ঐচ্ছিক)' : ''} /></td>
                      <td><input name="lt_days" defaultValue={t.days ?? ''} inputMode="numeric" /></td>
                      <td><select name="lt_paid" defaultValue={t.paid ? 'yes' : 'no'}><option value="yes">সবেতন</option><option value="no">বিনা বেতনে</option></select></td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
              <p className="sm mute">কোনো ধরন বাদ দিতে নামের ঘর ফাঁকা করে সেভ করুন। আগে দেওয়া ছুটি মুছে যাবে না।</p>
            </div>
            <div><SubmitButton>নিয়ম সেভ করুন</SubmitButton></div>
          </form>
        </section>
      </main>
    </>
  );
}
