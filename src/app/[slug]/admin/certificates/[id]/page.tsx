import { and, eq } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/db';
import { certificates } from '@/db/schema-extra';
import { CertificatePaper } from '@/components/CertificatePaper';
import { PageHead } from '@/components/PageHead';
import { PrintButton } from '@/components/PrintButton';
import { SubmitButton } from '@/components/SubmitButton';
import '@/components/certificate.css';
import { bnDate } from '@/lib/format';
import { siteOrigin } from '@/lib/origin';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';
import { term } from '@/lib/terms';
import { voidCertificate } from '../actions';

export const metadata = { title: 'সনদপত্র — প্রিন্ট' };

export default async function CertView({ params, searchParams }: {
  params: Promise<{ slug: string; id: string }>; searchParams: Promise<{ ok?: string; e?: string }>;
}) {
  const { slug, id } = await params;
  const sp = await searchParams;
  const { inst } = await requireMember(slug, ['admin']);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [c] = await db.select().from(certificates).where(and(eq(certificates.id, id), eq(certificates.institutionId, inst.id)));
  if (!c) notFound();
  const ic = inst.site.idCard ?? {};
  const url = `${await siteOrigin()}/v/c/${c.code}`;

  return (
    <>
      <PageHead title={`${c.title} — ${c.data.name ?? ''}`} sub={`${c.serial} · ${bnDate(c.issuedOn)}${c.voidedAt ? ' · বাতিল' : ''}`}>
        <Link className="btn" href={`${instBase(slug)}/admin/certificates`}>← রেজিস্টার</Link>
        <PrintButton fileName={c.serial} />
      </PageHead>
      <main className="page">
        {sp.ok === 'issued' && <p className="alert ok noprint">সনদ ইস্যু হয়েছে ({c.serial}) — রেজিস্টারে জমা আছে। প্রিন্টের সময় A4, স্কেল 100%, "Background graphics" চালু রাখুন।</p>}
        {sp.ok === 'voided' && <p className="alert ok noprint">সনদ বাতিল হয়েছে — যাচাইয়ের পাতায় "বাতিল" দেখাবে।</p>}
        {sp.e && <p className="alert bad noprint">{sp.e}</p>}
        {c.voidedAt && <p className="alert bad noprint">বাতিল: {c.voidReason}</p>}
        <CertificatePaper inst={inst} title={c.title} serial={c.serial} issuedOn={c.issuedOn} body={c.body}
          signUrl={ic.signUrl} signTitle={ic.signTitle || term(inst.type, inst.site).head} verifyUrl={url} voided={c.voidedAt ? 'yes' : null}
          color={inst.site.color ?? '#0f6b4f'} />
        {!c.voidedAt && (
          <form className="card noprint row" action={voidCertificate.bind(null, slug, c.id)} style={{ marginTop: 16 }}>
            <label className="lb" style={{ flex: 1 }}>ভুল হলে বাতিল করুন (রেকর্ড থাকে)<input name="reason" placeholder="বাতিলের কারণ" /></label>
            <SubmitButton className="btn s">বাতিল</SubmitButton>
          </form>
        )}
        <p className="sm mute noprint">স্বাক্ষর আর পদবি আসে "আইডি কার্ড → কার্ডের সেটিং" থেকে। যাচাইয়ের লিংক: {url}</p>
      </main>
    </>
  );
}
