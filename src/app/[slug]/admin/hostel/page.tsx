import { and, asc, eq } from 'drizzle-orm';
import Link from 'next/link';
import { db } from '@/db';
import { classes, hostelResidents, hostelRooms, students } from '@/db/schema';
import { PageHead } from '@/components/PageHead';
import { SubmitButton } from '@/components/SubmitButton';
import { bn, bnDate, MONTHS, taka, todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';
import { addResident, addRoom, generateHostelFees, removeResident, updateRoom } from './actions';

export const metadata = { title: 'হোস্টেল' };

export default async function HostelPage({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ ok?: string; e?: string; n?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst, role } = await requireMember(slug, ['admin', 'accountant']);
  const [rooms, residents, stu] = await Promise.all([
    db.query.hostelRooms.findMany({ where: eq(hostelRooms.institutionId, inst.id), orderBy: asc(hostelRooms.name) }),
    db.query.hostelResidents.findMany({ where: and(eq(hostelResidents.institutionId, inst.id), eq(hostelResidents.active, true)), with: { student: { with: { class: true } } } }),
    db.select({ id: students.id, name: students.name, roll: students.roll, cls: classes.name, order: classes.sortOrder })
      .from(students).innerJoin(classes, eq(classes.id, students.classId))
      .where(and(eq(students.institutionId, inst.id), eq(students.status, 'active'))).orderBy(asc(classes.sortOrder), asc(students.roll)),
  ]);
  const living = new Set(residents.map((r) => r.studentId));
  const free = stu.filter((s) => !living.has(s.id));
  const cap = rooms.reduce((a, r) => a + r.capacity, 0);
  const today = todayBD();
  const [y, m] = [+today.slice(0, 4), +today.slice(5, 7)];
  const nm = m === 12 ? 1 : m + 1, ny = m === 12 ? y + 1 : y;

  return (
    <>
      <PageHead title="হোস্টেল / আবাসিক" sub={`${bn(rooms.length)}টি কক্ষ · ${bn(residents.length)} / ${bn(cap)} আসন পূর্ণ`} />
      <main className="page">
        {sp.ok === 'fees' && <p className="alert ok">{bn(sp.n ?? 0)}টি নতুন হোস্টেল ফি-র ইনভয়েস তৈরি হয়েছে (আগে থেকে থাকাগুলো বাদ)। আদায় হবে সাধারণ "ফি ও বকেয়া" থেকেই।</p>}
        {sp.ok && sp.ok !== 'fees' && <p className="alert ok">সেভ হয়েছে।</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}

        <div className="tiles">
          <div className="tile hi"><span>আবাসিক শিক্ষার্থী</span><b>{bn(residents.length)}</b><span>মোট আসন {bn(cap)}</span></div>
          <div className="tile"><span>খালি আসন</span><b>{bn(Math.max(0, cap - residents.length))}</b></div>
          <div className="tile"><span>মাসিক হোস্টেল ফি (মোট)</span><b>{taka(residents.reduce((a, r) => a + (rooms.find((x) => x.id === r.roomId)?.monthlyFee ?? 0), 0))}</b></div>
        </div>

        <div className="g2">
          {role === 'admin' && (
            <form action={addRoom.bind(null, slug)} className="card">
              <h2>নতুন কক্ষ</h2>
              <div className="fg">
                <label>কক্ষের নাম/নম্বর<input name="name" required placeholder="যেমন ১০১ বা আবু বকর (রা.) কক্ষ" /></label>
                <label>আসন সংখ্যা<input name="capacity" type="number" min={1} defaultValue={6} /></label>
                <label>মাসিক হোস্টেল ফি (জনপ্রতি)<input name="monthlyFee" type="number" min={0} defaultValue={0} /></label>
              </div>
              <div className="actions"><SubmitButton>যোগ করুন</SubmitButton></div>
            </form>
          )}
          <div className="card">
            <h2>মাসিক হোস্টেল ফি</h2>
            <p>সব আবাসিক শিক্ষার্থীর জন্য কক্ষের ফি অনুযায়ী ইনভয়েস তৈরি হয়। দুবার চাপলেও ডুপ্লিকেট হয় না। লিল্লাহ বোর্ডিংয়ের শিক্ষার্থী বাদ যায়।</p>
            <div className="row">
              <form action={generateHostelFees.bind(null, slug, y, m)}><button className="btn">{MONTHS[m - 1]} {bn(y)}</button></form>
              <form action={generateHostelFees.bind(null, slug, ny, nm)}><button className="btn p">{MONTHS[nm - 1]} {bn(ny)}</button></form>
            </div>
            <p className="sm mute">খাবার ও অন্যান্য খরচ "আয়-ব্যয়" পাতায় "হোস্টেল খরচ" খাতে লিখুন।</p>
          </div>
        </div>

        {rooms.map((room) => {
          const rs = residents.filter((r) => r.roomId === room.id);
          return (
            <section key={room.id} className="card">
              <div className="hd">
                <div><h2 style={{ margin: 0 }}>{room.name}</h2><span className="mute sm">{bn(rs.length)} / {bn(room.capacity)} জন · জনপ্রতি {taka(room.monthlyFee)}</span></div>
                {rs.length >= room.capacity && <span className="chip">পূর্ণ</span>}
              </div>
              <div className="list">
                {rs.map((r) => (
                  <div key={r.id}>
                    <span><Link href={`${instBase(slug)}/admin/students/${r.studentId}`}><b>{r.student.name}</b></Link> <small className="mute">· {r.student.class.name} · রোল {bn(r.student.roll)} · {bnDate(r.fromDate)} থেকে</small></span>
                    <form action={removeResident.bind(null, slug, r.id)}><button className="btn s d">হোস্টেল ছেড়েছে</button></form>
                  </div>
                ))}
                {!rs.length && <p className="mute">কেউ নেই।</p>}
              </div>
              {rs.length < room.capacity && free.length > 0 && (
                <form action={addResident.bind(null, slug, room.id)} className="row" style={{ marginTop: 8 }}>
                  <select name="studentId" aria-label="শিক্ষার্থী">{free.map((s) => <option key={s.id} value={s.id}>{s.cls} · রোল {bn(s.roll)} · {s.name}</option>)}</select>
                  <SubmitButton className="btn s p">এই কক্ষে তুলুন</SubmitButton>
                </form>
              )}
              {role === 'admin' && (
                <details style={{ marginTop: 8 }}>
                  <summary className="sm" style={{ cursor: 'pointer', color: 'var(--acc)' }}>কক্ষের তথ্য বদলান</summary>
                  <form action={updateRoom.bind(null, slug, room.id)} className="row" style={{ marginTop: 8 }}>
                    <label className="lb">নাম<input name="name" defaultValue={room.name} required /></label>
                    <label className="lb">আসন<input name="capacity" type="number" min={1} defaultValue={room.capacity} /></label>
                    <label className="lb">মাসিক ফি<input name="monthlyFee" type="number" min={0} defaultValue={room.monthlyFee} /></label>
                    <SubmitButton className="btn s p">সেভ</SubmitButton>
                  </form>
                </details>
              )}
            </section>
          );
        })}
        {!rooms.length && <p className="empty">এখনো কোনো কক্ষ যোগ করা হয়নি।</p>}
      </main>
    </>
  );
}
