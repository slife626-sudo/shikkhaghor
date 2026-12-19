import { bn, bnDate } from '@/lib/format';
import { qrSvgPath } from '@/lib/qr';

type Inst = { name: string; nameEn?: string | null; address: string | null; phone?: string | null; eiin?: string | null; logo?: { url: string | null } | null };

/** A4 সনদ — বর্ডার, লোগো, ক্রমিক, তারিখ, লেখা, স্বাক্ষর, QR যাচাই */
export function CertificatePaper({ inst, title, serial, issuedOn, body, signUrl, signTitle, verifyUrl, voided, color }: {
  inst: Inst; title: string; serial: string; issuedOn: string; body: string; signUrl?: string; signTitle: string; verifyUrl: string; voided?: string | null; color: string;
}) {
  const qr = qrSvgPath(verifyUrl);
  return (
    <div className="cert" style={{ ['--c' as string]: color }}>
      <div className="cert-in">
        {voided && <div className="cert-void">বাতিল</div>}
        <div className="cert-head">
          {inst.logo?.url ? <img src={inst.logo.url} alt="" className="cert-logo" /> : <div className="cert-logo ph">{inst.name[0]}</div>}
          <div>
            <h1>{inst.name}</h1>
            {inst.nameEn && <div className="en">{inst.nameEn}</div>}
            <div className="sm">{[inst.address, inst.eiin ? `EIIN ${bn(inst.eiin)}` : '', inst.phone ? `ফোন ${bn(inst.phone)}` : ''].filter(Boolean).join(' · ')}</div>
          </div>
        </div>
        <div className="cert-meta"><span>ক্রমিক নং: <b>{serial}</b></span><span>তারিখ: <b>{bnDate(issuedOn)}</b></span></div>
        <h2 className="cert-title"><span>{title}</span></h2>
        <div className="cert-body">{body.split(/\n{2,}/).map((p, i) => <p key={i}>{p}</p>)}</div>
        <div className="cert-foot">
          <div className="cert-qr">
            <svg viewBox={`0 0 ${qr.size} ${qr.size}`} width={84} height={84} shapeRendering="crispEdges" role="img" aria-label="যাচাইয়ের QR"><rect width={qr.size} height={qr.size} fill="#fff" /><path d={qr.d} fill="#000" /></svg>
            <small>QR স্ক্যান করে যাচাই করুন</small>
          </div>
          <div className="cert-sign">
            {signUrl ? <img src={signUrl} alt="" /> : <div style={{ height: 46 }} />}
            <div className="ln">{signTitle}</div>
            <small>{inst.name}</small>
          </div>
        </div>
      </div>
    </div>
  );
}
