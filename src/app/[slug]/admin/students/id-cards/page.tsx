import { and, asc, eq } from 'drizzle-orm';
import { Noto_Serif_Bengali } from 'next/font/google';
import Link from 'next/link';
import { db } from '@/db';
import { classes, sections, students } from '@/db/schema';
import { ImageUpload } from '@/components/ImageUpload';
import { PageHead } from '@/components/PageHead';
import { PrintButton } from '@/components/PrintButton';
import { SubmitButton } from '@/components/SubmitButton';
import '@/components/id-card.css';
import { getConfig } from '@/lib/config';
import { bn, MONTHS } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { getCurrentYear, requireMember } from '@/lib/tenant';
import { term } from '@/lib/terms';
import { saveIdCard } from './actions';

export const metadata = { title: 'আইডি কার্ড' };

/** কার্ডের ছোট লেখায় সংখ্যা (বিশেষ করে ১) স্পষ্ট রাখতে Noto Serif Bengali — সাইটের বাকি অংশ আগের ফন্টেই */
const cardFont = Noto_Serif_Bengali({ subsets: ['bengali', 'latin'], weight: ['500', '600', '700', '800'], display: 'swap' });

const EN_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** একজনের (?st=) বা একটা শাখার সবার (?s=) আইডি কার্ড — স্ট্যান্ডার্ড মাপ, প্রিন্টে A4-এ ৯টি */
export default async function IdCards({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ s?: string; st?: string; saved?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst, role } = await requireMember(slug, ['admin', 'accountant']);
  const off = new Set(getConfig(inst.site, inst.type).inactiveClasses);
  const secs = (await db.select({ id: sections.id, label: sections.name, cls: classes.name, classId: sections.classId }).from(sections)
    .innerJoin(classes, eq(classes.id, sections.classId)).where(eq(sections.institutionId, inst.id)).orderBy(asc(classes.sortOrder), asc(sections.name)))
    .filter((x) => !off.has(x.classId)); // নিষ্ক্রিয় শ্রেণি বাছাইয়ে আসে না
  const secId = sp.st ? undefined : (sp.s ?? secs[0]?.id);
  const [list, year] = await Promise.all([
    db.query.students.findMany({
      where: and(eq(students.institutionId, inst.id), eq(students.status, 'active'), sp.st ? eq(students.id, sp.st) : secId ? eq(students.sectionId, secId) : undefined),
      orderBy: asc(students.roll), with: { class: true, section: true, guardian: true, photo: true },
    }),
    getCurrentYear(inst.id),
  ]);

  const ic = inst.site.idCard ?? {};
  const en = ic.lang === 'en';
  const color = inst.site.color ?? '#1240e0';
  const endY = +(year?.endDate ?? `${new Date().getFullYear()}-12-31`).slice(0, 4);
  const endM = +(year?.endDate ?? '0000-12').slice(5, 7);
  const validTill = ic.validTill || (en ? `${EN_MONTHS[endM - 1]} ${endY}` : `${MONTHS[endM - 1]} ${bn(endY)}`);
  const signTitle = ic.signTitle || (en ? 'Principal' : term(inst.type, inst.site).head);
  const num = (v: string | number) => (en ? String(v) : bn(v));
  const orgName = en ? inst.nameEn || inst.name : inst.name;
  const L = en
    ? { father: "Guardian", phone: 'Mobile', cls: 'Class', roll: 'Roll', id: 'ID No', blood: 'Blood', exp: 'Date of Expiry', eiin: 'EIIN' }
    : { father: 'পিতা / অভিভাবক', phone: 'মোবাইল', cls: 'শ্রেণি', roll: 'রোল', id: 'আইডি নং', blood: 'রক্তের গ্রুপ', exp: 'মেয়াদ', eiin: 'EIIN' };
  const back = sp.st ? `?st=${sp.st}` : secId ? `?s=${secId}` : '';

  return (
    <>
      <PageHead title="আইডি কার্ড" sub={`${bn(list.length)}টি কার্ড · স্ট্যান্ডার্ড মাপ ৫৪ × ৮৫.৬ মিমি`}><PrintButton fileName="id-cards" /></PageHead>
      <main className="page">
        {sp.saved && <p className="alert ok noprint">আইডি কার্ডের সেটিং সেভ হয়েছে।</p>}
        {!sp.st && (
          <form className="card row noprint" action={`${instBase(slug)}/admin/students/id-cards`}>
            <label className="lb">শ্রেণি ও শাখা<select name="s" defaultValue={secId}>{secs.map((s) => <option key={s.id} value={s.id}>{s.cls} · {s.label}</option>)}</select></label>
            <button className="btn">দেখুন</button>
          </form>
        )}
        {sp.st && <div className="row noprint"><Link className="btn" href={`${instBase(slug)}/admin/students/${sp.st}`}>← প্রোফাইল</Link><Link className="btn" href={`${instBase(slug)}/admin/students/id-cards`}>পুরো শাখার কার্ড</Link></div>}

        {role === 'admin' && (
          <details className="card noprint">
            <summary style={{ cursor: 'pointer', fontWeight: 600 }}>কার্ডের সেটিং — স্বাক্ষর, পদবি, মেয়াদ, ভাষা</summary>
            <form action={saveIdCard.bind(null, slug, back)} style={{ marginTop: 12 }}>
              <div className="fg">
                <label>স্বাক্ষরকারীর পদবি<input name="signTitle" defaultValue={ic.signTitle ?? ''} placeholder={signTitle} /></label>
                <label>মেয়াদ<input name="validTill" defaultValue={ic.validTill ?? ''} placeholder={validTill} /></label>
                <label>কার্ডের ভাষা<select name="lang" defaultValue={en ? 'en' : 'bn'}><option value="bn">বাংলা</option><option value="en">English (ইংরেজি নাম থাকলে)</option></select></label>
                <label><input type="checkbox" name="blood" defaultChecked={ic.blood !== false} /> রক্তের গ্রুপ দেখাও</label>
              </div>
              <div style={{ marginTop: 12 }}>
                <ImageUpload slug={slug} institutionId={inst.id} name="signFileId" label="প্রধানের স্বাক্ষর (সাদা কাগজে কালো কালিতে স্বাক্ষর করে ছবি তুলুন)" initialUrl={ic.signUrl} />
                {ic.signUrl && <label className="sm" style={{ marginTop: 6 }}><input type="checkbox" name="removeSign" /> স্বাক্ষর সরিয়ে দাও</label>}
              </div>
              <p className="sm mute">মেয়াদ ফাঁকা থাকলে চলতি শিক্ষাবর্ষের শেষ মাস বসে। লোগো, নাম, EIIN আর রং আসে সেটিংস থেকে। ইংরেজি কার্ডে শিক্ষার্থীর ইংরেজি নাম (না থাকলে বাংলা) আর প্রতিষ্ঠানের ইংরেজি নাম বসে।</p>
              <SubmitButton>সেভ করুন</SubmitButton>
            </form>
          </details>
        )}

        <div className={`idc-sheet ${cardFont.className}`}>
          {list.map((s) => {
            const name = en ? s.nameEn || s.name : s.name;
            const rows: [string, string][] = [
              [L.father, s.guardian.name],
              [L.phone, num(s.guardian.phone)],
              [L.cls, `${s.class.name} · ${s.section.name}`],
              [L.roll, num(s.roll)],
              [L.id, num(s.code)],
              ...(ic.blood !== false && s.bloodGroup ? [[L.blood, s.bloodGroup] as [string, string]] : []),
            ];
            return (
              <div key={s.id} className={'idc' + (en ? ' en' : '')} style={{ ['--c' as string]: color }}>
                <div className="idc-top">
                  <div className="idc-logo">{inst.logo?.url ? <img src={inst.logo.url} alt="" /> : <b>{inst.name[0]}</b>}</div>
                  <div className="idc-org">
                    <b>{orgName}</b>
                    {inst.eiin && <small>{L.eiin}: {num(inst.eiin)}</small>}
                    {inst.address && <small>{inst.address}</small>}
                  </div>
                </div>
                <div className="idc-dots" />
                <div className="idc-photo">{s.photo?.url ? <img src={s.photo.url} alt="" /> : <span>{s.name[0]}</span>}</div>
                <div className="idc-body">
                  <div className={'idc-name' + (name.length > 20 ? ' long' : '')}>{name}</div>
                  <table className="idc-rows"><tbody>
                    {rows.map(([k, v]) => <tr key={k}><td>{k}</td><td>:</td><td>{v}</td></tr>)}
                  </tbody></table>
                </div>
                <div className="idc-sign">
                  {ic.signUrl ? <img src={ic.signUrl} alt="" /> : <div className="blank" />}
                  <div className="ln">{signTitle}</div>
                </div>
                <div className="idc-foot">{L.exp}: {validTill}</div>
              </div>
            );
          })}
        </div>
        {!list.length && <p className="empty">কোনো শিক্ষার্থী নেই।</p>}
      </main>
    </>
  );
}
