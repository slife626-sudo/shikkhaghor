import { bn } from '@/lib/format';
import type { StudentResult } from '@/lib/results';

type Inst = { name: string; address: string | null; eiin: string | null };

/** ছাপার মতো রিপোর্ট কার্ড — অ্যাডমিন প্যানেল আর অভিভাবক পোর্টাল দুই জায়গাতেই ব্যবহার হয় */
export function ReportCard({ inst, examName, className, subjects, r, outOf, headTitle }: {
  inst: Inst; examName: string; className: string; subjects: { id: string; name: string; fullMarks: number }[];
  r: StudentResult; outOf: number; headTitle: string;
}) {
  const name = new Map(subjects.map((s) => [s.id, s]));
  return (
    <div className="paper" style={{ breakInside: 'avoid', pageBreakAfter: 'always', marginBottom: 20 }}>
      <div className="ph">
        <b>{inst.name}</b>{inst.address}{inst.eiin ? ` · EIIN ${bn(inst.eiin)}` : ''}
        <br /><span>{examName} — একাডেমিক ট্রান্সক্রিপ্ট</span>
      </div>
      <table style={{ fontSize: 14, marginBottom: 10 }}><tbody>
        <tr><td>নাম: <b>{r.student.name}</b></td><td className="r">রোল: <b>{bn(r.student.roll)}</b></td></tr>
        <tr><td>শ্রেণি: <b>{className}{r.section ? ` · ${r.section}` : ''}</b></td><td className="r">আইডি: <b>{bn(r.student.code)}</b></td></tr>
        <tr><td colSpan={2}>পিতা/অভিভাবক: <b>{r.father}</b></td></tr>
      </tbody></table>
      <table>
        <thead><tr><th>বিষয়</th><th className="r">পূর্ণমান</th><th className="r">প্রাপ্ত</th><th className="r">গ্রেড</th><th className="r">পয়েন্ট</th></tr></thead>
        <tbody>
          {r.detail.map((d) => (
            <tr key={d.subjectId}>
              <td>{name.get(d.subjectId)?.name}</td>
              <td className="r">{bn(d.fullMarks)}</td>
              <td className="r">{d.marks == null ? '—' : bn(d.marks)}</td>
              <td className="r">{d.letter ?? '—'}</td>
              <td className="r">{d.point == null ? '—' : d.point.toFixed(2)}</td>
            </tr>
          ))}
          <tr>
            <td><b>মোট</b></td><td className="r">{bn(subjects.reduce((a, s) => a + s.fullMarks, 0))}</td>
            <td className="r"><b>{bn(r.total)}</b></td><td className="r"><b>{r.letter ?? '—'}</b></td>
            <td className="r"><b>{r.gpa == null ? '—' : r.gpa.toFixed(2)}</b></td>
          </tr>
        </tbody>
      </table>
      <p style={{ fontSize: 14 }}>
        {r.gpa == null
          ? `${bn(r.missing)}টি বিষয়ের নম্বর এখনো দেওয়া হয়নি।`
          : <>ফলাফল: <b>{r.fail ? 'অকৃতকার্য' : 'উত্তীর্ণ'}</b> · শ্রেণিতে মেধাক্রম: <b>{bn(r.merit ?? 0)}</b> / {bn(outOf)}</>}
      </p>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 36, fontSize: 14 }}>
        <span style={{ borderTop: '1px solid #111', paddingTop: 4 }}>শ্রেণি শিক্ষক</span>
        <span style={{ borderTop: '1px solid #111', paddingTop: 4 }}>অভিভাবক</span>
        <span style={{ borderTop: '1px solid #111', paddingTop: 4 }}>{headTitle}</span>
      </div>
    </div>
  );
}
