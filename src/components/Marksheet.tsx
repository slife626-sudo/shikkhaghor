import { DEFAULT_MARKSHEET, type MarksheetOptions } from '@/lib/config';
import type { GradeRule, SubjectDetail } from '@/db/schema-results';
import { bn } from '@/lib/format';
import { qrSvgPath } from '@/lib/qr';
import { sortScale } from '@/lib/result-engine';

type Inst = { name: string; address: string | null; eiin: string | null };
type Rec = {
  total: number; fullTotal: number; gpa: number | null; gpaPlain: number | null; letter: string | null;
  status: 'passed' | 'failed' | 'incomplete'; meritClass: number | null; meritSection: number | null; detail: SubjectDetail[]; verifyCode: string;
};

const g2 = (x: number | null) => (x == null ? '—' : x.toFixed(2));

/**
 * ফলাফল কেন্দ্রের মার্কশিট — অংশভিত্তিক নম্বর, ৪র্থ বিষয়, গ্রেস, মেধাক্রম, গ্রেড চার্ট আর যাচাইয়ের QR।
 * অ্যাডমিন প্যানেল ও অভিভাবক পোর্টাল দুই জায়গাতেই।
 */
export function Marksheet({ inst, examName, className, section, student, father, rec, scale, verifyUrl, headTitle, outOf, opt = DEFAULT_MARKSHEET }: {
  inst: Inst; examName: string; className: string; section: string;
  student: { name: string; roll: number; code: string }; father: string;
  rec: Rec; scale: GradeRule[]; verifyUrl: string; headTitle: string; outOf: number;
  /** অ্যাডমিন → কনফিগারেশন → মার্কশিট; না দিলে আগের মতো সব দেখায় */
  opt?: MarksheetOptions;
}) {
  const signs = [opt.sign1, opt.sign2, opt.sign3 || headTitle].filter((x) => x.trim());
  const qr = qrSvgPath(verifyUrl);
  const multi = rec.detail.some((d) => d.components.length > 1);
  return (
    <div className="paper" style={{ breakInside: 'avoid', pageBreakAfter: 'always', marginBottom: 20 }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
        <div className="ph" style={{ flex: 1 }}>
          <b>{inst.name}</b>{inst.address}{inst.eiin ? ` · EIIN ${bn(inst.eiin)}` : ''}
          <br /><span>{examName} — একাডেমিক ট্রান্সক্রিপ্ট</span>
        </div>
        {opt.qr && (
          <svg viewBox={`0 0 ${qr.size} ${qr.size}`} width={92} height={92} role="img" aria-label="যাচাইয়ের QR কোড" shapeRendering="crispEdges">
            <rect width={qr.size} height={qr.size} fill="#fff" />
            <path d={qr.d} fill="#000" />
          </svg>
        )}
      </div>
      <table style={{ fontSize: 14, marginBottom: 10 }}><tbody>
        <tr><td>নাম: <b>{student.name}</b></td><td className="r">রোল: <b>{bn(student.roll)}</b></td></tr>
        <tr><td>শ্রেণি: <b>{className}{section ? ` · ${section}` : ''}</b></td><td className="r">আইডি: <b>{bn(student.code)}</b></td></tr>
        <tr><td>পিতা/অভিভাবক: <b>{father}</b></td><td className="r">যাচাই কোড: <b style={{ fontFamily: 'monospace' }}>{rec.verifyCode}</b></td></tr>
      </tbody></table>
      <table style={{ fontSize: 13 }}>
        <thead>
          <tr>
            <th>বিষয়</th>
            {multi && <th>অংশ</th>}
            <th className="r">পূর্ণমান</th><th className="r">প্রাপ্ত</th><th className="r">গ্রেড</th><th className="r">পয়েন্ট</th>
          </tr>
        </thead>
        <tbody>
          {rec.detail.map((d) => (
            <tr key={d.subjectId}>
              <td>{d.name}{d.isFourth ? ' (৪র্থ বিষয়)' : d.kind === 'non_gpa' ? ' *' : ''}</td>
              {multi && (
                <td className="sm">
                  {d.components.length > 1 ? d.components.map((c) => `${c.label.replace(/ \(.*\)/, '')} ${c.absent ? 'AB' : bn(c.marks ?? '—')}`).join(' · ') : ''}
                </td>
              )}
              <td className="r">{bn(d.full)}</td>
              <td className="r">
                {d.total == null ? '—' : d.absent ? 'অনুপস্থিত' : bn(d.total)}
                {d.grace > 0 && <small> (গ্রেস {bn(d.grace)})</small>}
              </td>
              <td className="r">{d.letter ?? '—'}</td>
              <td className="r">{g2(d.point)}</td>
            </tr>
          ))}
          <tr>
            <td colSpan={multi ? 2 : 1}><b>মোট</b></td><td className="r">{bn(rec.fullTotal)}</td>
            <td className="r"><b>{bn(rec.total)}</b></td><td className="r"><b>{rec.letter ?? '—'}</b></td><td className="r"><b>{g2(rec.gpa)}</b></td>
          </tr>
        </tbody>
      </table>
      <div style={{ display: 'flex', gap: 16, justifyContent: 'space-between', flexWrap: 'wrap', fontSize: 14, marginTop: 8 }}>
        <p style={{ margin: 0 }}>
          {rec.status === 'incomplete' ? 'ফলাফল অসম্পূর্ণ — কিছু বিষয়ের নম্বর বাকি।' : (
            <>
              ফলাফল: <b>{rec.status === 'passed' ? 'উত্তীর্ণ' : 'অকৃতকার্য'}</b> · GPA <b>{g2(rec.gpa)}</b>
              {opt.gpaPlain && rec.gpaPlain != null && rec.gpaPlain !== rec.gpa ? <> (৪র্থ বিষয় ছাড়া {g2(rec.gpaPlain)})</> : null}
              {(opt.merit || opt.sectionMerit) && <br />}
              {opt.merit && <>মেধাক্রম: শ্রেণিতে <b>{rec.meritClass ? bn(rec.meritClass) : '—'}</b> / {bn(outOf)}</>}
              {opt.sectionMerit && rec.meritSection ? <>{opt.merit ? ' · ' : 'মেধাক্রম: '}শাখায় <b>{bn(rec.meritSection)}</b></> : null}
            </>
          )}
        </p>
        {opt.scale && <table style={{ fontSize: 11, width: 'auto' }}>
          <tbody>
            <tr>{sortScale(scale).map((r) => <td key={r.letter} style={{ padding: '1px 5px' }}>{bn(r.min)}%+ {r.letter} {r.point.toFixed(2)}</td>)}</tr>
          </tbody>
        </table>}
      </div>
      {rec.detail.some((d) => d.kind === 'non_gpa') && <p className="sm" style={{ margin: '6px 0 0' }}>* GPA-বহির্ভূত বিষয়</p>}
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 36, fontSize: 14 }}>
        {signs.map((t, i) => <span key={i} style={{ borderTop: '1px solid #111', paddingTop: 4 }}>{t}</span>)}
      </div>
      {opt.qr && <p style={{ fontSize: 11, margin: '10px 0 0', color: '#555' }}>যাচাই করুন: QR স্ক্যান করুন অথবা {verifyUrl}</p>}
    </div>
  );
}
