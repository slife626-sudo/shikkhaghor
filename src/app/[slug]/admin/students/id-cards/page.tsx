import { and, asc, eq } from 'drizzle-orm';
import Link from 'next/link';
import { db } from '@/db';
import { classes, sections, students } from '@/db/schema';
import { PageHead } from '@/components/PageHead';
import { PrintButton } from '@/components/PrintButton';
import { bn, todayBD } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';
import { activeClasses, getConfig } from '@/lib/config';

export const metadata = { title: 'আইডি কার্ড' };

/** একজনের (?st=) বা একটা শাখার সবার (?s=) আইডি কার্ড — প্রিন্টে পাশাপাশি কয়েকটা */
export default async function IdCards({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ s?: string; st?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst } = await requireMember(slug, ['admin', 'accountant']);
  const off = new Set(getConfig(inst.site, inst.type).inactiveClasses);
  const secs = (await db.select({ id: sections.id, label: sections.name, cls: classes.name, classId: sections.classId }).from(sections)
    .innerJoin(classes, eq(classes.id, sections.classId)).where(eq(sections.institutionId, inst.id)).orderBy(asc(classes.sortOrder), asc(sections.name)))
    .filter((x) => !off.has(x.classId)); // নিষ্ক্রিয় শ্রেণি বাছাইয়ে আসে না
  const secId = sp.st ? undefined : (sp.s ?? secs[0]?.id);
  const list = await db.query.students.findMany({
    where: and(eq(students.institutionId, inst.id), eq(students.status, 'active'), sp.st ? eq(students.id, sp.st) : secId ? eq(students.sectionId, secId) : undefined),
    orderBy: asc(students.roll), with: { class: true, section: true, guardian: true, photo: true },
  });
  const color = inst.site.color ?? '#1240e0';
  const validTill = `৩১ ডিসেম্বর ${bn(todayBD().slice(0, 4))}`;

  return (
    <>
      <PageHead title="আইডি কার্ড"><PrintButton /></PageHead>
      <main className="page">
        {!sp.st && (
          <form className="card row noprint" action={`${instBase(slug)}/admin/students/id-cards`}>
            <label className="lb">শ্রেণি ও শাখা<select name="s" defaultValue={secId}>{secs.map((s) => <option key={s.id} value={s.id}>{s.cls} · {s.label}</option>)}</select></label>
            <button className="btn">দেখুন</button>
          </form>
        )}
        {sp.st && <div className="row noprint"><Link className="btn" href={`${instBase(slug)}/admin/students/${sp.st}`}>← প্রোফাইল</Link><Link className="btn" href={`${instBase(slug)}/admin/students/id-cards`}>পুরো শাখার কার্ড</Link></div>}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 14 }}>
          {list.map((s) => (
            <div key={s.id} style={{ background: '#fff', color: '#111', border: '1px solid #ccd', borderRadius: 14, overflow: 'hidden', breakInside: 'avoid' }}>
              <div style={{ background: color, color: '#fff', padding: '10px 12px', textAlign: 'center' }}>
                <b style={{ fontSize: 16 }}>{inst.name}</b><br /><small>{inst.address}</small>
              </div>
              <div style={{ padding: 14, textAlign: 'center' }}>
                <div className="av" style={{ width: 84, height: 84, margin: '0 auto 8px', background: '#eef2ff', color }}>
                  {s.photo?.url ? <img src={s.photo.url} alt="" /> : s.name[0]}
                </div>
                <b style={{ fontSize: 18 }}>{s.name}</b>
                <table style={{ fontSize: 13, marginTop: 8 }}><tbody>
                  {[['আইডি', bn(s.code)], ['শ্রেণি', `${s.class.name} · ${s.section.name}`], ['রোল', bn(s.roll)], ['রক্তের গ্রুপ', s.bloodGroup || '—'], ['অভিভাবক', bn(s.guardian.phone)], ['মেয়াদ', validTill]]
                    .map(([k, v]) => <tr key={k}><td style={{ padding: '3px 0', color: '#555', border: 0 }}>{k}</td><td style={{ padding: '3px 0', textAlign: 'end', border: 0 }}><b>{v}</b></td></tr>)}
                </tbody></table>
              </div>
            </div>
          ))}
        </div>
        {!list.length && <p className="empty">কোনো শিক্ষার্থী নেই।</p>}
      </main>
    </>
  );
}
