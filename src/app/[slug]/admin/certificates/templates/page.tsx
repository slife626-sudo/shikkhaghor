import Link from 'next/link';
import { PageHead } from '@/components/PageHead';
import { SubmitButton } from '@/components/SubmitButton';
import { CERT_FIELDS, CERT_KINDS, DEFAULT_TEMPLATES } from '@/lib/certificate';
import { getConfig } from '@/lib/config';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';
import { saveTemplates } from '../actions';

export const metadata = { title: 'সনদের লেখা' };

export default async function Templates({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ ok?: string }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst } = await requireMember(slug, ['admin']);
  const t = getConfig(inst.site, inst.type).certTemplates;
  return (
    <>
      <PageHead title="সনদের লেখা"><Link className="btn" href={`${instBase(slug)}/admin/certificates`}>← সনদপত্র</Link></PageHead>
      <main className="page">
        {sp.ok && <p className="alert ok">সেভ হয়েছে — এরপর নতুন সনদে এই লেখা আসবে। আগে ইস্যু হওয়া সনদ বদলায় না।</p>}
        <form className="card" action={saveTemplates.bind(null, slug)}>
          <p className="sm mute">বন্ধনীর ঘরগুলো শিক্ষার্থীর তথ্যে বদলে যায়: {CERT_FIELDS.map((f) => <span key={f.key} style={{ marginInlineEnd: 10 }}><code>{`{${f.key}}`}</code> {f.label}</span>)}। ফাঁকা রাখলে ডিফল্ট লেখা থাকে। খালি লাইন দিয়ে অনুচ্ছেদ আলাদা হয়।</p>
          {CERT_KINDS.map((k) => (
            <label key={k.key} className="lb" style={{ marginTop: 12 }}>{k.title}
              <textarea name={`t_${k.key}`} rows={8} defaultValue={t[k.key] ?? ''} placeholder={DEFAULT_TEMPLATES[k.key]} style={{ width: '100%', fontFamily: 'inherit', lineHeight: 1.6 }} />
            </label>
          ))}
          <div style={{ marginTop: 12 }}><SubmitButton>সেভ করুন</SubmitButton></div>
        </form>
      </main>
    </>
  );
}
