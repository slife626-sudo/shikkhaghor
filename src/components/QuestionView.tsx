import { BN_LETTERS, bnNum, type CreativeBody, type McqBody, type QBody, type QKind, type TextBody } from '@/lib/qpaper';

/** একটা প্রশ্ন দেখানো — প্রশ্নপত্র, প্রিভিউ ও প্রিন্টে একই রূপ */
export function QuestionView({ no, kind, body, marks, showAnswer = false }: {
  no: number; kind: QKind; body: QBody; marks: number; showAnswer?: boolean;
}) {
  const n = `${bnNum(no)}।`;
  if (kind === 'mcq') {
    const b = body as McqBody;
    return (
      <div className="qv qv-mcq">
        <div className="qv-q"><b className="qv-n">{n}</b><span dir="auto">{b.q}</span></div>
        <ol className="qv-opts">
          {b.opts.map((o, i) => (
            <li key={i} className={showAnswer && i === b.ans ? 'ans' : ''}><b>({BN_LETTERS[i]})</b> <span dir="auto">{o}</span></li>
          ))}
        </ol>
      </div>
    );
  }
  if (kind === 'creative') {
    const b = body as CreativeBody;
    return (
      <div className="qv qv-cq">
        <div className="qv-q"><b className="qv-n">{n}</b><p className="qv-stem" dir="auto">{b.stem}</p></div>
        <table className="qv-parts"><tbody>
          {b.parts.map((p, i) => (
            <tr key={i}><td className="l">{BN_LETTERS[i]}.</td><td dir="auto">{p.t}</td><td className="m">{bnNum(p.m)}</td></tr>
          ))}
        </tbody></table>
      </div>
    );
  }
  const b = body as TextBody;
  return (
    <div className="qv">
      <div className="qv-q"><b className="qv-n">{n}</b><span dir="auto" style={{ flex: 1 }}>{b.q}</span><b className="qv-m">{bnNum(marks)}</b></div>
      {showAnswer && b.ans && <p className="sm qv-ans" dir="auto">উত্তর: {b.ans}</p>}
    </div>
  );
}
