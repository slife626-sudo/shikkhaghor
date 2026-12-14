import { DOC_KINDS, docsList, REVIEW, sections, type ReviewKey } from '@/lib/admission';
import { bn, bnDate } from '@/lib/format';
import type { getInstitution } from '@/lib/tenant';
import { term } from '@/lib/terms';
import type { admissionApplications } from '@/db/schema';
import './admission.css';

type Inst = NonNullable<Awaited<ReturnType<typeof getInstitution>>>;
type App = typeof admissionApplications.$inferSelect;

const show = (k: string, v: string) => (k.includes('জন্ম তারিখ') ? bnDate(v) : /নম্বর|মোবাইল|হোয়াটসঅ্যাপ|পরিচয়পত্র/.test(k) ? bn(v) : v);

/** ছাপার কাগজ বাঁচাতে পাশাপাশি দুই ঘর; লম্বা লেখা (ঠিকানা ইত্যাদি) পুরো সারি নেয় */
function pairs(rows: [string, string][]) {
  const out: [string, string][][] = [];
  let cur: [string, string][] = [];
  for (const r of rows) {
    if (r[1].length > 34) { if (cur.length) out.push(cur); out.push([r]); cur = []; continue; }
    cur.push(r);
    if (cur.length === 2) { out.push(cur); cur = []; }
  }
  if (cur.length) out.push(cur);
  return out;
}

/** আবেদনের অবস্থা — শিক্ষার্থী/অভিভাবক ও অ্যাডমিন দুজনেই একই লেখা দেখে */
export function statusOf(a: Pick<App, 'status' | 'data'>): { text: string; tone: '' | 'ok' | 'bad' | 'wait' } {
  if (a.status === 'admitted') return { text: 'ভর্তি সম্পন্ন', tone: 'ok' };
  if (a.status === 'rejected') return { text: 'আবেদন বাতিল', tone: 'bad' };
  const r = (a.data.review ?? '') as ReviewKey;
  if (r === 'selected') return { text: 'ভর্তির জন্য নির্বাচিত', tone: 'ok' };
  if (r === 'waiting') return { text: 'অপেক্ষমাণ তালিকায়', tone: 'wait' };
  if (r === 'failed') return { text: REVIEW.failed, tone: 'bad' };
  return { text: 'আবেদন গৃহীত — যাচাই চলছে', tone: '' };
}

/**
 * আবেদনের প্রিন্ট কপি — প্রতিষ্ঠানের ছাপা ভর্তি ফর্মের ধাঁচে:
 * ওপরে পূর্ণ আবেদন, নিচে কেটে রাখার প্রবেশপত্র।
 */
export type PaperPart = 'all' | 'form' | 'admit';

/** প্রবেশপত্র দেখানো যাবে কি না — সেটিংসে "রোল বসার পর" বাছাই করা থাকলে রোল লাগবে */
export function admitReady(inst: Inst, a: Pick<App, 'status' | 'data'>) {
  if (a.status === 'rejected') return false;
  return inst.site.admissionAdmitWhen === 'roll' ? !!a.data.roll : true;
}

export function AdmissionPaper({ inst, a, className, today, showDocs, part = 'all' }: { inst: Inst; a: App; className: string; today: string; showDocs?: boolean; part?: PaperPart }) {
  const d = a.data;
  const created = a.createdAt instanceof Date ? a.createdAt.toISOString().slice(0, 10) : String(a.createdAt).slice(0, 10);
  const secs = sections(d, { studentName: a.studentName, className, phone: a.phone, today: created });
  const father = d.fatherBn || a.guardianName;
  const testDate = d.testDate || inst.site.admissionTestDate || '';
  const Head = ({ small, noPhoto }: { small?: boolean; noPhoto?: boolean }) => (
    <div className="pf-head" style={small ? { gridTemplateColumns: '54px 1fr', borderBottomWidth: 1 } : noPhoto ? { gridTemplateColumns: '70px 1fr 70px' } : undefined}>
      {inst.logo?.url ? <img className="logo" src={inst.logo.url} alt="" style={small ? { width: 48, height: 48 } : undefined} /> : <span />}
      <div>
        <h1 style={small ? { fontSize: 18 } : undefined}>{inst.name}</h1>
        {inst.nameEn && <div className="en">{inst.nameEn.toUpperCase()}</div>}
        <div>{[inst.address, inst.phone && `☎ ${bn(inst.phone)}`, inst.email].filter(Boolean).join(' · ')}</div>
      </div>
      {!small && noPhoto && <span />}
      {!small && !noPhoto && <div className="pf-photo">{d.photoUrl ? <img src={d.photoUrl} alt="শিক্ষার্থীর ছবি" /> : 'ছবি'}</div>}
    </div>
  );
  const showForm = part !== 'admit', showSlip = part !== 'form';
  return (
    <div className={`ad-paper${part === 'admit' ? ' admit-only' : ''}`}>
      {showForm && (
        <>
      <Head />
      <div className="pf-title"><b>ভর্তির আবেদন ফর্ম{inst.site.admissionSession ? ` · ${bn(inst.site.admissionSession)}` : ''}</b></div>
      <div className="pf-meta">
        <span>আবেদন নম্বর: <b>{a.appNo}</b></span>
        <span>আবেদনের তারিখ: {bnDate(created)}</span>
        {d.roll && <span>রোল: <b>{bn(d.roll)}</b></span>}
      </div>
      <table>
        <tbody>
          {secs.map((s) => [
            <tr key={s.title}><th className="sec" colSpan={4}>{s.title}</th></tr>,
            ...pairs(s.rows).map((pr, i) => (
              <tr key={s.title + i}>
                {pr.map(([k, v]) => [
                  <td key={k + 'k'} className="k">{k}</td>,
                  <td key={k + 'v'} colSpan={pr.length === 1 ? 3 : 1}>{show(k, v)}</td>,
                ])}
              </tr>
            )),
          ])}
        </tbody>
      </table>
      {showDocs && (
        <div className="pf-docs ad-noprint">
          {DOC_KINDS.map((k) => d['doc_' + k.key] ? <a key={k.key} href={d['doc_' + k.key]} target="_blank" rel="noreferrer">📎 {k.label}</a> : null)}
        </div>
      )}
      <div className="pf-decl">
        <b>অঙ্গীকারনামা: </b>আমি/আমরা প্রত্যয়ন করছি যে ওপরের সব তথ্য আমার/আমাদের জানামতে সত্য। প্রতিষ্ঠানের সব নিয়মকানুন মেনে চলব। ভুল বা অসত্য তথ্য দিলে আবেদন ও ভর্তি বাতিল হতে পারে।
      </div>
      <div className="pf-bring">
        <b>ভর্তির সময় যা জমা দিতে হবে</b> <small>(অফিস মিলিয়ে টিক দেবে)</small>
        <ul>{docsList(inst.site).map((x, i) => <li key={i}><span className="bx" aria-hidden="true" />{x}</li>)}</ul>
      </div>
      <div className="pf-sign"><span>অভিভাবকের স্বাক্ষর</span><span>শিক্ষার্থীর স্বাক্ষর</span><span>একাডেমিক দায়িত্বপ্রাপ্তের স্বাক্ষর</span></div>

        </>
      )}
      {showSlip && (
      <div className="pf-slip">
      {part === 'all' && <div className="pf-cut" />}
      <Head small={part === 'all'} noPhoto />
      <div className="pf-title"><b>প্রবেশপত্র — ভর্তি পরীক্ষা</b></div>
      <div className="pf-admit">
        <dl>
          <dt>আবেদন নম্বর</dt><dd>{a.appNo}</dd>
          <dt>রোল নম্বর</dt><dd>{d.roll ? bn(d.roll) : ' '}</dd>
          <dt>পরীক্ষার তারিখ</dt><dd>{testDate ? bn(testDate) : ' '}</dd>
          <dt>নাম</dt><dd>{a.studentName}{d.nameEn ? ` (${d.nameEn})` : ''}</dd>
          <dt>পিতার নাম</dt><dd>{father}</dd>
          <dt>জন্ম তারিখ</dt><dd>{d.dob ? bnDate(d.dob) : ' '}</dd>
          <dt>যে শ্রেণিতে ভর্তি</dt><dd>{className}{d.branch ? ` · ${d.branch}` : ''}{inst.site.admissionSession ? ` · ${bn(inst.site.admissionSession)}` : ''}</dd>
          <dt>ঠিকানা</dt><dd>{d.address || ' '}</dd>
        </dl>
        <div className="pf-photo">{d.photoUrl ? <img src={d.photoUrl} alt="" /> : 'ছবি'}</div>
      </div>
      <div className="pf-sign"><span>একাডেমিক দায়িত্বপ্রাপ্তের স্বাক্ষর</span><span>{term(inst.type, inst.site).head}-এর স্বাক্ষর</span></div>
      <p style={{ fontSize: 12, marginTop: 14 }}>পরীক্ষার দিন এই প্রবেশপত্র সাথে আনতে হবে। ছাপা তারিখ: {bnDate(today)}</p>
      </div>
      )}
    </div>
  );
}
