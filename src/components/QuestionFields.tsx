import { BN_LETTERS, KINDS, PART_MARKS, type CreativeBody, type McqBody, type QBody, type QKind, type TextBody } from '@/lib/qpaper';

/**
 * প্রশ্ন লেখার ঘর — ধরন অনুযায়ী। আরবি/ইংরেজি/বাংলা যেকোনো ভাষায় লেখা যায় (dir="auto")।
 * নাম: MCQ q,o0–o3,ans · সৃজনশীল stem,p0–p3,m0–m3 · অন্যগুলো q,ansText,marks
 */
export function QuestionFields({ kind, body, marks, chapter, showChapter = true }: {
  kind: QKind; body?: QBody; marks?: number; chapter?: string | null; showChapter?: boolean;
}) {
  const def = KINDS.find((k) => k.key === kind)!.marks;
  const ta = { dir: 'auto' as const, style: { width: '100%', minHeight: 70, fontFamily: 'inherit' } };
  return (
    <div className="qf">
      {kind === 'mcq' && (() => {
        const b = body as McqBody | undefined;
        return <>
          <label>প্রশ্ন *<textarea name="q" required defaultValue={b?.q} {...ta} /></label>
          <div className="qf-opts">
            {[0, 1, 2, 3].map((i) => (
              <label key={i} className="qf-opt">
                <span><input type="radio" name="ans" value={i} defaultChecked={b?.ans === i} required /> {BN_LETTERS[i]}) সঠিক</span>
                <input name={`o${i}`} required defaultValue={b?.opts[i]} dir="auto" placeholder={`উত্তর ${BN_LETTERS[i]}`} />
              </label>
            ))}
          </div>
          <label style={{ maxWidth: 160 }}>নম্বর<input name="marks" inputMode="decimal" defaultValue={marks ?? def} /></label>
        </>;
      })()}
      {kind === 'creative' && (() => {
        const b = body as CreativeBody | undefined;
        return <>
          <label>উদ্দীপক *<textarea name="stem" required defaultValue={b?.stem} {...ta} style={{ ...ta.style, minHeight: 110 }} /></label>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="qf-part">
              <label>{BN_LETTERS[i]}. প্রশ্ন *<input name={`p${i}`} required defaultValue={b?.parts[i]?.t} dir="auto" /></label>
              <label>নম্বর<input name={`m${i}`} inputMode="decimal" defaultValue={b?.parts[i]?.m ?? PART_MARKS[i]} /></label>
            </div>
          ))}
        </>;
      })()}
      {kind !== 'mcq' && kind !== 'creative' && (() => {
        const b = body as TextBody | undefined;
        return <>
          <label>প্রশ্ন *<textarea name="q" required defaultValue={b?.q} {...ta} /></label>
          <div className="qf-part">
            <label>উত্তর / উত্তর-সংকেত (ঐচ্ছিক, উত্তরমালায় আসে)<input name="ansText" defaultValue={b?.ans} dir="auto" /></label>
            <label>নম্বর<input name="marks" inputMode="decimal" defaultValue={marks ?? def} /></label>
          </div>
        </>;
      })()}
      {showChapter && <label style={{ maxWidth: 360 }}>অধ্যায় / পাঠ (ঐচ্ছিক)<input name="chapter" defaultValue={chapter ?? ''} placeholder="যেমন: অধ্যায় ৩ — সালাত" /></label>}
      <p className="sm mute">আরবি, বাংলা বা ইংরেজি — যেকোনো ভাষায় লিখুন; আরবি নিজে থেকে ডান দিক থেকে দেখাবে। নতুন লাইন যেমন দেবেন তেমনই ছাপা হবে।</p>
    </div>
  );
}
