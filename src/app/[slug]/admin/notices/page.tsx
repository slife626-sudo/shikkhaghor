import { RichView } from '@/components/RichView';
import { RichTextEditor } from '@/components/RichTextEditor';
import { and, desc, eq } from 'drizzle-orm';
import Link from 'next/link';
import { db } from '@/db';
import { notices } from '@/db/schema';
import { PageHead } from '@/components/PageHead';
import { PdfUpload } from '@/components/PdfUpload';
import { bnDate } from '@/lib/format';
import { permsFor } from '@/lib/perms-server';
import { createNotice, deleteNotice } from './actions';
import { SubmitButton } from '@/components/SubmitButton';
import { instBase } from '@/lib/paths';

const AUD = { all: 'সবার জন্য', guardian: 'অভিভাবক', teacher: 'শিক্ষক' } as const;

export default async function NoticesPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ e?: string }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst, role, canDelete } = await permsFor(slug);
  const list = await db.query.notices.findMany({
    where: and(eq(notices.institutionId, inst.id)),
    orderBy: desc(notices.publishedOn),
    with: { attachment: true },
    limit: 100,
  });

  return (
    <>
      <PageHead title="নোটিশ" />
      <main className="page">
        {sp.e && <p className="alert bad">{sp.e}</p>}
        {role === 'admin' && (
          <form action={createNotice.bind(null, slug)} className="card">
            <h2>নতুন নোটিশ</h2>
            <div className="fg" style={{ gridTemplateColumns: '1fr' }}>
              <label>শিরোনাম<input name="title" required /></label>
              <div className="lb" style={{ display: 'grid', gap: 6 }}>বিস্তারিত
                <RichTextEditor name="body" initial="" minHeight={160} placeholder="নোটিশের বিস্তারিত লিখুন…" />
              </div>
            </div>
            <div className="fg" style={{ marginTop: 12 }}>
              <label>কাদের জন্য<select name="audience">{Object.entries(AUD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
              <label style={{ display: 'flex', gap: 10, alignItems: 'center', color: 'inherit' }}>
                <input type="checkbox" name="isPublic" defaultChecked style={{ width: 22, minHeight: 22 }} /> ওয়েবসাইটেও প্রকাশ করুন
              </label>
            </div>
            <div style={{ marginTop: 12 }}><PdfUpload slug={slug} name="attachmentFileId" /></div>
            <div className="actions"><SubmitButton>প্রকাশ করুন</SubmitButton></div>
          </form>
        )}
        <div className="card">
          <div className="list">
            {list.length ? list.map((n) => (
              <div key={n.id} style={{ display: 'block' }}>
                <div className="hd" style={{ margin: 0 }}>
                  <h3 style={{ margin: 0 }}>{n.title}</h3>
                  <span><span className="chip">{AUD[n.audience]}</span>{n.isPublic && <span className="chip">ওয়েবসাইটে</span>}</span>
                </div>
                {n.body && <RichView style={{ margin: '.3em 0' }} value={n.body} />}
                <small className="mute">{bnDate(n.publishedOn)}</small>
                {n.attachment && <> · <Link className="sm" href={`${instBase(slug)}/docs/${n.attachment.id}`} target="_blank">সংযুক্ত PDF দেখুন</Link></>}
                {role === 'admin' && canDelete && (
                  <form action={deleteNotice.bind(null, slug, n.id)} style={{ display: 'inline', marginLeft: 10 }}>
                    <button className="btn s d">মুছুন</button>
                  </form>
                )}
              </div>
            )) : <p className="empty">কোনো নোটিশ নেই।</p>}
          </div>
        </div>
      </main>
    </>
  );
}
