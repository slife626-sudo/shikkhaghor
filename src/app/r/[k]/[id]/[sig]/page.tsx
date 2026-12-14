import { notFound } from 'next/navigation';
import { PrintButton } from '@/components/PrintButton';
import { ShareButtons } from '@/components/ShareButtons';
import { getConfig } from '@/lib/config';
import { buildDoc, instOfShare, verifyShare, type ShareKind } from '@/lib/share';

/**
 * WhatsApp-এ পাঠানো লিংক — লগইন ছাড়াই রসিদ/ভাউচার/বিল দেখা, প্রিন্ট ও ছবি নামানো যায়।
 * ঠিকানায় স্বাক্ষর থাকে, তাই শুধু যাঁকে লিংক পাঠানো হয়েছে তিনিই খুলতে পারেন।
 */
export const metadata = { title: 'রসিদ', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function SharedDoc({ params }: { params: Promise<{ k: string; id: string; sig: string }> }) {
  const { k, id, sig } = await params;
  if (!verifyShare(k, id, sig)) notFound();
  const inst = await instOfShare(k as ShareKind, id);
  if (!inst || !getConfig(inst.site, inst.type).share.publicLink) notFound();
  const r = await buildDoc(inst, k as ShareKind, id);
  if (!r) notFound();
  const d = r.doc;
  return (
    <main style={{ maxWidth: 720, margin: '0 auto', padding: 16, display: 'grid', gap: 14 }}>
      <div className="row noprint" style={{ justifyContent: 'flex-end' }}>
        <ShareButtons doc={d} label="ছবি শেয়ার করুন" />
        <PrintButton />
      </div>
      <div className="paper" style={{ position: 'relative', maxWidth: 'none' }}>
        {d.stamp && <div aria-hidden="true" style={{ position: 'absolute', top: '38%', left: 0, right: 0, textAlign: 'center', transform: 'rotate(-12deg)', fontSize: 64, fontWeight: 700, color: 'rgba(200,0,0,.3)', pointerEvents: 'none' }}>{d.stamp}</div>}
        <div className="ph" style={{ borderColor: d.color }}><b style={{ color: d.color }}>{d.org}</b>{d.orgLine}<br /><span>{d.title}</span></div>
        <table style={{ fontSize: 15, marginBottom: 10 }}><tbody>
          <tr><td>নং: <b>{d.no}</b></td><td className="r">তারিখ: <b>{d.date}</b></td></tr>
          {d.party.map(([a, b]) => <tr key={a}><td colSpan={2}>{a}: <b>{b}</b></td></tr>)}
        </tbody></table>
        <table><thead><tr><th>বিবরণ</th><th className="r">টাকা</th></tr></thead><tbody>
          {d.rows.map((x, i) => <tr key={i}><td>{x.label}</td><td className="r">{x.amount}</td></tr>)}
          <tr><td><b>{d.totalLabel}</b></td><td className="r"><b>{d.total}</b></td></tr>
        </tbody></table>
        {d.words && <p className="sm">কথায়: <b>{d.words}</b></p>}
        {d.notes.map((n) => <p key={n} className="sm" style={{ margin: '4px 0' }}>{n}</p>)}
        <p className="sm mute" style={{ textAlign: 'center', marginTop: 24 }}>কম্পিউটারে তৈরি — সই ছাড়াই বৈধ</p>
      </div>
    </main>
  );
}
