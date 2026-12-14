import { ImageUpload } from '@/components/ImageUpload';
import { RichTextEditor } from '@/components/RichTextEditor';
import { editorHtml, textToRich } from '@/lib/rich-text';
import { PageHead } from '@/components/PageHead';
import { requireMember } from '@/lib/tenant';
import { term } from '@/lib/terms';
import { saveSettings } from './actions';
import { SubmitButton } from '@/components/SubmitButton';
import { instBase } from '@/lib/paths';

export default async function SettingsPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ saved?: string }> }) {
  const { slug } = await params;
  const { saved } = await searchParams;
  const { inst } = await requireMember(slug, ['admin']);
  const s = inst.site;
  const T = term(inst.type, inst.site);

  return (
    <>
      <PageHead title="সেটিংস ও ওয়েবসাইট">
        <a className="btn" href={`${instBase(slug)}/admin/settings/config`}>⚙ কনফিগারেশন — মডিউল, পরীক্ষার ধরন, মার্কশিট</a>
        <a className="btn p" href={`${instBase(slug)}/admin/settings/website`}>ওয়েবসাইটের বিষয়বস্তু — গ্যালারি, বিভাগ, অনুষ্ঠান, ম্যাপ →</a>
      </PageHead>
      <main className="page">
        {saved && <p className="alert ok">সেভ হয়েছে।</p>}
        <form action={saveSettings.bind(null, slug)} className="card">
          <h2>প্রতিষ্ঠানের তথ্য</h2>
          <div className="fg">
            <label>নাম<input name="name" defaultValue={inst.name} required /></label>
            <label>নাম (ইংরেজি)<input name="nameEn" defaultValue={inst.nameEn ?? ''} /></label>
            <label>ঠিকানা<input name="address" defaultValue={inst.address ?? ''} /></label>
            <label>ফোন<input name="phone" defaultValue={inst.phone ?? ''} /></label>
            <label>ইমেইল<input name="email" type="email" defaultValue={inst.email ?? ''} /></label>
            <label>EIIN<input name="eiin" defaultValue={inst.eiin ?? ''} /></label>
            <label>প্রতিষ্ঠান-প্রধানের পদবি
              <input name="headTitle" list="head-titles" defaultValue={s.headTitle ?? ''} placeholder={term(inst.type).head} maxLength={30} />
              <datalist id="head-titles">{['পরিচালক', 'অধ্যক্ষ', 'উপাধ্যক্ষ', 'সুপার', 'প্রধান শিক্ষক', 'মুহতামিম', 'চেয়ারম্যান'].map((x) => <option key={x} value={x} />)}</datalist>
              <small className="mute">ওয়েবসাইট, মার্কশিট, রসিদ, প্রবেশপত্র — সব জায়গায় এই পদবি বসবে। ফাঁকা রাখলে “{term(inst.type).head}”।</small>
            </label>
            <label>{T.head}-এর নাম<input name="headName" defaultValue={inst.headName ?? ''} /></label>
            <label>প্রতিষ্ঠার সাল<input name="established" type="number" defaultValue={inst.established ?? ''} /></label>
          </div>
          <div style={{ marginTop: 14 }}><ImageUpload slug={slug} institutionId={inst.id} name="logoFileId" label="লোগো" initialUrl={inst.logo?.url} /></div>

          <h2 style={{ marginTop: 24 }}>ওয়েবসাইট</h2>
          <div className="fg" style={{ gridTemplateColumns: '1fr' }}>
            <label>প্রধান শিরোনাম<input name="heroTitle" defaultValue={s.heroTitle ?? ''} /></label>
            <label>উপশিরোনাম<textarea name="heroSubtitle" defaultValue={s.heroSubtitle ?? ''} /></label>
            <div className="lb" style={{ display: 'grid', gap: 6 }}>{T.head}-এর বাণী
              <RichTextEditor name="headMessageHtml" initial={s.headMessageHtml ?? textToRich(s.headMessage ?? '')} placeholder={`${T.head}-এর বাণী লিখুন…`} />
            </div>
            <label>অফিস সময় (যোগাযোগ পাতায় দেখাবে)<textarea name="officeHours" defaultValue={s.officeHours ?? ''} placeholder={'শনি – বৃহস্পতিবার, সকাল ৮টা – বিকাল ৪টা\nশুক্রবার বন্ধ'} /></label>
            <div className="lb" style={{ display: 'grid', gap: 6 }}>অভিভাবকদের জন্য টাকা পাঠানোর নির্দেশনা (পোর্টালে দেখাবে)
              <RichTextEditor name="paymentNote" initial={editorHtml(s.paymentNote)} minHeight={110} maxLength={3000} placeholder="যেমন: বিকাশ মার্চেন্ট 01XXXXXXXXX-এ Payment করুন, রেফারেন্সে শিক্ষার্থীর আইডি লিখুন।" />
            </div>
          </div>
          <div className="fg" style={{ marginTop: 12 }}>
            <label>থিমের রং<input name="color" type="color" defaultValue={s.color ?? '#1240e0'} style={{ padding: 4 }} /></label>
            <label style={{ display: 'flex', gap: 10, alignItems: 'center', color: 'inherit' }}>
              <input type="checkbox" name="admissionOpen" defaultChecked={s.admissionOpen ?? true} style={{ width: 22, minHeight: 22 }} /> অনলাইন ভর্তি চালু
            </label>
            <label style={{ display: 'flex', gap: 10, alignItems: 'center', color: 'inherit' }}>
              <input type="checkbox" name="showResults" defaultChecked={s.showResults ?? true} style={{ width: 22, minHeight: 22 }} /> ওয়েবসাইটে ফলাফল খোঁজার পাতা
            </label>
          </div>
          <div className="actions"><a className="btn" href={instBase(slug) || '/'} target="_blank">ওয়েবসাইট দেখুন ↗</a><SubmitButton>সেভ করুন</SubmitButton></div>
        </form>
      </main>
    </>
  );
}
