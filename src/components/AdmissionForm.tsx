'use client';
import { useRef, useState, useTransition } from 'react';
import {
  ageText, BLOOD_GROUPS, DIVISIONS, DOC_KINDS, DOC_MAX_SIDE, FATHER_JOBS, FILE_MAX_BYTES, GUARDIAN_IS, MOTHER_JOBS,
  ORPHAN, parseApplication, PHOTO_MAX, RELIGIONS, RESIDENCE, TOTAL_MAX_BYTES,
} from '@/lib/admission';
import './admission.css';

type Props = {
  slug: string;
  classes: { id: string; name: string }[];
  branches: string[];
  program: string;
  today: string;
  madrasa: boolean;
  photoRequired: boolean;
  photoNote?: string;
  docsRequired: string[];
  /** ছবি / কাগজ আপলোডের ঘর দেখাবে কি না */
  photoUpload: boolean;
  docsUpload: boolean;
  /** ভর্তির সময় যা সাথে আনতে হবে */
  bringList: string[];
  submit: (slug: string, fd: FormData) => Promise<{ error?: string; field?: string; url?: string }>;
};

/** ছবি ছোট করা: photo হলে ৩:৪ মাপে কেটে ৩০০×৪০০, কাগজ হলে লম্বা দিক সর্বোচ্চ ১৪০০px */
async function shrink(file: File, mode: 'photo' | 'doc'): Promise<File> {
  const bmp = await createImageBitmap(file);
  const c = document.createElement('canvas');
  const g = c.getContext('2d')!;
  if (mode === 'photo') {
    c.width = PHOTO_MAX.w; c.height = PHOTO_MAX.h;
    const want = PHOTO_MAX.w / PHOTO_MAX.h;
    let sw = bmp.width, sh = bmp.height;
    if (sw / sh > want) sw = sh * want; else sh = sw / want;
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(bmp, (bmp.width - sw) / 2, (bmp.height - sh) / 2, sw, sh, 0, 0, c.width, c.height);
  } else {
    const k = Math.min(1, DOC_MAX_SIDE / Math.max(bmp.width, bmp.height));
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(bmp, 0, 0, c.width, c.height);
  }
  const enc = (type: string, q: number) => new Promise<Blob | null>((res) => c.toBlob(res, type, q));
  let b = await enc('image/webp', mode === 'photo' ? 0.85 : 0.72);
  if (!b || b.type !== 'image/webp') b = await enc('image/jpeg', 0.8); // পুরোনো Safari
  for (let q = 0.6; b && b.size > FILE_MAX_BYTES && q > 0.2; q -= 0.15) b = await enc('image/jpeg', q);
  if (!b) throw new Error('ছবি পড়া যায়নি');
  if (b.size > FILE_MAX_BYTES) throw new Error('ছবিটা অনেক বড় — অন্য ছবি দিন');
  return new File([b], `${mode}.${b.type === 'image/webp' ? 'webp' : 'jpg'}`, { type: b.type });
}

function Picker({ name, label, mode, required, hint, err }: { name: string; label: string; mode: 'photo' | 'doc'; required?: boolean; hint?: string; err?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState('');
  const [state, setState] = useState('');
  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget;
    const f = input.files?.[0];
    if (!f) { setUrl(''); return; }
    setState('ছবি প্রস্তুত হচ্ছে…');
    try {
      const small = await shrink(f, mode);
      const dt = new DataTransfer();
      dt.items.add(small);
      input.files = dt.files;
      setUrl(URL.createObjectURL(small)); setState('');
    } catch (x) {
      input.value = ''; setUrl('');
      setState(x instanceof Error ? x.message : 'ছবি পড়া যায়নি');
    }
  }
  return (
    <div className={`ad-pick ${mode}${err ? ' has-err' : ''}`} data-field={name}>
      <button type="button" className="ad-thumb" onClick={() => ref.current?.click()} aria-label={label}>
        {url ? <img src={url} alt="" /> : <span>{mode === 'photo' ? '৩০০ × ৪০০' : '＋'}</span>}
      </button>
      <div>
        <b>{label}{required && <i className="req"> *</i>}</b>
        {hint && <small>{hint}</small>}
        <input ref={ref} type="file" name={name} accept="image/jpeg,image/png,image/webp,image/heic" onChange={pick} tabIndex={-1} />
        <button type="button" className="pick-btn" onClick={() => ref.current?.click()}>{url ? 'বদলান' : mode === 'photo' ? 'ছবি দিন' : 'ছবি তুলুন / বাছাই করুন'}</button>
        {state && <small className="ad-warn">{state}</small>}
        {err && <small className="ad-err">{err}</small>}
      </div>
    </div>
  );
}

type ErrFn = (f: string) => string | undefined;

function Field({ e, label, name, req, children, wide, hint }: { e: ErrFn; label: string; name: string; req?: boolean; children: React.ReactNode; wide?: boolean; hint?: string }) {
  const m = e(name);
  return (
    <label className={`ad-f${wide ? ' wide' : ''}${m ? ' has-err' : ''}`}>
      <span>{label}{req && <i className="req"> *</i>}</span>
      {children}
      {hint && !m && <small>{hint}</small>}
      {m && <small className="ad-err">{m}</small>}
    </label>
  );
}

const opts = (xs: readonly string[], ph = 'বাছাই করুন') => [<option key="" value="">{ph}</option>, ...xs.map((x) => <option key={x} value={x}>{x}</option>)];

function Address({ e, pre, div, setDiv, req }: { e: ErrFn; pre: 'per' | 'pre'; div: string; setDiv: (v: string) => void; req: boolean }) {
  return (
    <div className="ad-grid">
      <Field e={e} label="গ্রাম / মহল্লা / বাসা" name={pre + 'Village'} req={req}><input name={pre + 'Village'} required={req} maxLength={120} /></Field>
      <Field e={e} label="ডাকঘর" name={pre + 'Post'} req={req}><input name={pre + 'Post'} required={req} maxLength={120} /></Field>
      <Field e={e} label="থানা / উপজেলা" name={pre + 'Thana'} req={req}><input name={pre + 'Thana'} required={req} maxLength={120} /></Field>
      <Field e={e} label="বিভাগ" name={pre + 'Division'} req={req}>
        <select name={pre + 'Division'} required={req} value={div} onChange={(x: React.ChangeEvent<HTMLSelectElement>) => setDiv(x.target.value)}>{opts(Object.keys(DIVISIONS))}</select>
      </Field>
      <Field e={e} label="জেলা" name={pre + 'District'} req={req}>
        <select name={pre + 'District'} required={req} key={div} defaultValue="" disabled={!div}>{opts(DIVISIONS[div] ?? [], div ? 'বাছাই করুন' : 'আগে বিভাগ বাছাই করুন')}</select>
      </Field>
    </div>
  );
}

export function AdmissionForm(p: Props) {
  const [err, setErr] = useState<{ field?: string; error: string } | null>(null);
  const [pending, start] = useTransition();
  const [dob, setDob] = useState('');
  const [orphan, setOrphan] = useState<keyof typeof ORPHAN>('no');
  const [gIs, setGIs] = useState<keyof typeof GUARDIAN_IS>('father');
  const [same, setSame] = useState(true);
  const [perDiv, setPerDiv] = useState('');
  const [preDiv, setPreDiv] = useState('');
  const [agree, setAgree] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  const noFather = orphan === 'father' || orphan === 'both';
  const noMother = orphan === 'mother' || orphan === 'both';
  const guardian = (noFather && gIs === 'father') || (noMother && gIs === 'mother') ? 'other' : gIs;
  const e = (f: string) => (err?.field === f ? err.error : undefined);

  function show(x: { field?: string; error: string }) {
    setErr(x);
    requestAnimationFrame(() => {
      const el = x.field ? form.current?.querySelector<HTMLElement>(`[name="${x.field}"], [data-field="${x.field}"]`) : null;
      (el?.closest('.ad-f, .ad-pick, .ad-pledge') ?? document.getElementById('ad-top'))?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (el && 'focus' in el) el.focus({ preventScroll: true });
    });
  }

  function onSubmit(ev: React.FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const fd = new FormData(ev.currentTarget);
    const raw: Record<string, string> = {};
    fd.forEach((v, k) => { if (typeof v === 'string') raw[k] = v; });
    const r = parseApplication(raw, { today: p.today, branches: p.branches });
    if (!r.ok) return show(r);
    const has = (k: string) => { const f = fd.get(k); return f instanceof File && f.size > 0; };
    if (p.photoUpload && p.photoRequired && !has('photo')) return show({ field: 'photo', error: 'শিক্ষার্থীর ছবি দিন' });
    if (p.docsUpload) for (const k of p.docsRequired) if (!has('doc_' + k)) return show({ field: 'doc_' + k, error: 'এই কাগজের ছবি দিন' });
    let total = 0;
    fd.forEach((v) => { if (v instanceof File) total += v.size; });
    if (total > TOTAL_MAX_BYTES) return show({ field: 'doc_extra', error: 'ছবিগুলো মিলিয়ে অনেক বড় — "অন্যান্য কাগজ" বাদ দিন বা ছোট ছবি দিন' });
    setErr(null);
    start(async () => {
      try {
        const res = await p.submit(p.slug, fd);
        if (res.url) window.location.assign(res.url);
        else show({ field: res.field, error: res.error || 'আবেদন জমা হয়নি — আবার চেষ্টা করুন' });
      } catch {
        show({ error: 'সংযোগে সমস্যা — ইন্টারনেট দেখে আবার "আবেদন জমা দিন" চাপুন' });
      }
    });
  }

  return (
    <form ref={form} onSubmit={onSubmit} noValidate className="ad-form" encType="multipart/form-data">
      <div id="ad-top" />
      {err && !err.field && <p className="ad-alert" role="alert">{err.error}</p>}
      {err?.field && <p className="ad-alert" role="alert">ফর্মে একটি ভুল আছে: {err.error}</p>}

      <section className="ad-sec" id="s-student">
        <h2><em>১</em> শিক্ষার্থীর তথ্য</h2>
        <div className={p.photoUpload ? 'ad-split' : undefined}>
          {p.photoUpload && <Picker name="photo" label="শিক্ষার্থীর ছবি" mode="photo" required={p.photoRequired} err={e('photo')}
            hint={`সাম্প্রতিক রঙিন ছবি; নিজে থেকে ৩০০×৪০০ মাপে কেটে ছোট হবে। পরিচয়পত্রে এই ছবিই ব্যবহার হবে।${p.photoNote ? ' ' + p.photoNote : ''}`} />}
          <div className="ad-grid">
            <Field e={e} label="নাম (বাংলায়)" name="studentName" req wide><input name="studentName" required maxLength={80} placeholder="যেমন: মোঃ আব্দুল্লাহ" /></Field>
            <Field e={e} label="নাম (ইংরেজি বড় হাতের অক্ষরে)" name="nameEn" req wide hint="জন্ম নিবন্ধন সনদের বানান অনুযায়ী">
              <input name="nameEn" required maxLength={80} placeholder="MD. ABDULLAH" style={{ textTransform: 'uppercase' }} autoCapitalize="characters" lang="en" />
            </Field>
            <Field e={e} label="জন্ম তারিখ" name="dob" req hint={dob ? `বয়স আজ: ${ageText(dob, p.today) || '—'}` : 'জন্ম নিবন্ধন অনুযায়ী'}>
              <input name="dob" type="date" required max={p.today} value={dob} onChange={(x: React.ChangeEvent<HTMLInputElement>) => setDob(x.target.value)} />
            </Field>
            <Field e={e} label="জন্ম নিবন্ধন নম্বর" name="birthReg" hint="১৭ সংখ্যা"><input name="birthReg" inputMode="numeric" maxLength={25} /></Field>
            <div className={`ad-f${e('gender') ? ' has-err' : ''}`} data-field="gender">
              <span>লিঙ্গ<i className="req"> *</i></span>
              <div className="ad-seg">
                <label><input type="radio" name="gender" value="male" defaultChecked /> ছাত্র</label>
                <label><input type="radio" name="gender" value="female" /> ছাত্রী</label>
              </div>
            </div>
            <Field e={e} label="রক্তের গ্রুপ" name="blood"><select name="blood">{opts(BLOOD_GROUPS, 'জানা নেই')}</select></Field>
            <Field e={e} label="ধর্ম" name="religion"><select name="religion" defaultValue="ইসলাম">{opts(RELIGIONS)}</select></Field>
            <Field e={e} label="জাতীয়তা" name="nationality"><input name="nationality" defaultValue="বাংলাদেশী" maxLength={40} /></Field>
          </div>
        </div>
      </section>

      <section className="ad-sec" id="s-academic">
        <h2><em>২</em> ভর্তির তথ্য</h2>
        <div className="ad-grid">
          <Field e={e} label={`যে ${p.program}তে ভর্তি হতে চায়`} name="classId" req>
            <select name="classId" required defaultValue="">{[<option key="" value="">বাছাই করুন</option>, ...p.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)]}</select>
          </Field>
          {p.branches.length > 0 && <Field e={e} label="শাখা" name="branch" req><select name="branch" required>{opts(p.branches)}</select></Field>}
          <Field e={e} label="আবাসিক / অনাবাসিক" name="residence"><select name="residence">{opts(RESIDENCE)}</select></Field>
          <Field e={e} label="ইয়াতীম কি না" name="orphan">
            <select name="orphan" value={orphan} onChange={(x: React.ChangeEvent<HTMLSelectElement>) => setOrphan(x.target.value as keyof typeof ORPHAN)}>
              {Object.entries(ORPHAN).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          {p.madrasa && <Field e={e} label="কুরআন তিলাওয়াত / হিফজ" name="hifz" hint="যেমন: নাজেরা সম্পন্ন, ১০ পারা হিফজ"><input name="hifz" maxLength={120} /></Field>}
          <Field e={e} label="পূর্ববর্তী প্রতিষ্ঠানের নাম" name="prevInst" wide><input name="prevInst" maxLength={120} /></Field>
          <Field e={e} label="পূর্ববর্তী শ্রেণি" name="prevClass"><input name="prevClass" maxLength={60} /></Field>
          <Field e={e} label="পূর্ববর্তী ফলাফল (GPA / বিভাগ)" name="prevResult"><input name="prevResult" maxLength={60} /></Field>
        </div>
      </section>

      <section className="ad-sec" id="s-parents">
        <h2><em>৩</em> পিতা-মাতার তথ্য</h2>
        <h3>পিতা</h3>
        <div className="ad-grid">
          <Field e={e} label="পিতার নাম (বাংলা)" name="fatherBn" req={!noFather}><input name="fatherBn" required={!noFather} maxLength={80} /></Field>
          <Field e={e} label="পিতার নাম (ইংরেজি)" name="fatherEn"><input name="fatherEn" maxLength={80} lang="en" /></Field>
          <Field e={e} label="পেশা" name="fatherJob"><select name="fatherJob">{opts(FATHER_JOBS)}</select></Field>
          <Field e={e} label="শিক্ষাগত যোগ্যতা" name="fatherEdu"><input name="fatherEdu" maxLength={60} /></Field>
          <Field e={e} label="মাসিক আয় (সকল উৎস, টাকা)" name="fatherIncome"><input name="fatherIncome" inputMode="numeric" maxLength={12} /></Field>
          <Field e={e} label="জাতীয় পরিচয়পত্র নম্বর" name="fatherNid"><input name="fatherNid" inputMode="numeric" maxLength={25} /></Field>
          <Field e={e} label="মোবাইল" name="fatherMobile"><input name="fatherMobile" inputMode="tel" placeholder="01XXXXXXXXX" maxLength={16} /></Field>
          <Field e={e} label="হোয়াটসঅ্যাপ" name="fatherWhatsapp"><input name="fatherWhatsapp" inputMode="tel" maxLength={16} /></Field>
          <Field e={e} label="ইমেইল" name="fatherEmail"><input name="fatherEmail" type="email" maxLength={80} /></Field>
        </div>
        <h3>মাতা</h3>
        <div className="ad-grid">
          <Field e={e} label="মাতার নাম (বাংলা)" name="motherBn" req={!noMother}><input name="motherBn" required={!noMother} maxLength={80} /></Field>
          <Field e={e} label="মাতার নাম (ইংরেজি)" name="motherEn"><input name="motherEn" maxLength={80} lang="en" /></Field>
          <Field e={e} label="পেশা" name="motherJob"><select name="motherJob">{opts(MOTHER_JOBS)}</select></Field>
          <Field e={e} label="জাতীয় পরিচয়পত্র নম্বর" name="motherNid"><input name="motherNid" inputMode="numeric" maxLength={25} /></Field>
          <Field e={e} label="মোবাইল" name="motherMobile"><input name="motherMobile" inputMode="tel" maxLength={16} /></Field>
          <Field e={e} label="হোয়াটসঅ্যাপ" name="motherWhatsapp"><input name="motherWhatsapp" inputMode="tel" maxLength={16} /></Field>
        </div>
      </section>

      <section className="ad-sec" id="s-guardian">
        <h2><em>৪</em> অভিভাবক ও যোগাযোগ</h2>
        <div className="ad-f" data-field="guardianIs">
          <span>শিক্ষার্থীর অভিভাবক কে?</span>
          <div className="ad-seg">
            {(Object.keys(GUARDIAN_IS) as (keyof typeof GUARDIAN_IS)[]).map((k) => {
              const off = (k === 'father' && noFather) || (k === 'mother' && noMother);
              return <label key={k} className={off ? 'off' : undefined}><input type="radio" name="guardianIs" value={k} checked={guardian === k} disabled={off} onChange={() => setGIs(k)} /> {GUARDIAN_IS[k]}</label>;
            })}
          </div>
        </div>
        {guardian === 'other' && (
          <div className="ad-grid">
            <Field e={e} label="অভিভাবকের নাম" name="gName" req><input name="gName" required maxLength={80} /></Field>
            <Field e={e} label="শিক্ষার্থীর সাথে সম্পর্ক" name="gRelation" req><input name="gRelation" required maxLength={40} placeholder="যেমন: চাচা, মামা, দাদা" /></Field>
            <Field e={e} label="অভিভাবকের মোবাইল" name="gMobile"><input name="gMobile" inputMode="tel" maxLength={16} /></Field>
            <Field e={e} label="অভিভাবকের ঠিকানা" name="gAddress" wide><input name="gAddress" maxLength={200} /></Field>
          </div>
        )}
        <div className="ad-grid">
          <Field e={e} label="এসএমএস পাওয়ার মোবাইল নম্বর" name="smsPhone" req hint="ভর্তি পরীক্ষা, ফলাফল ও সব নোটিশ এই নম্বরে যাবে; আবেদনের অবস্থা দেখতেও লাগবে">
            <input name="smsPhone" required inputMode="tel" placeholder="01XXXXXXXXX" maxLength={16} />
          </Field>
        </div>
      </section>

      <section className="ad-sec" id="s-address">
        <h2><em>৫</em> ঠিকানা</h2>
        <h3>স্থায়ী ঠিকানা</h3>
        <Address e={e} pre="per" div={perDiv} setDiv={setPerDiv} req />
        <label className="ad-check"><input type="checkbox" name="preSame" value="yes" checked={same} onChange={(x: React.ChangeEvent<HTMLInputElement>) => setSame(x.target.checked)} /> বর্তমান ঠিকানা স্থায়ী ঠিকানার মতোই</label>
        {!same && <><h3>বর্তমান ঠিকানা</h3><Address e={e} pre="pre" div={preDiv} setDiv={setPreDiv} req={false} /></>}
      </section>

      <section className="ad-sec" id="s-docs">
        <h2><em>৬</em> প্রয়োজনীয় কাগজপত্র</h2>
        <p className="ad-note">ভর্তির সময় নিচের কাগজপত্র সাথে আনতে হবে। এই তালিকা আবেদনের প্রিন্ট কপিতেও থাকবে।</p>
        <ol className="ad-bring">{p.bringList.map((x, i) => <li key={i}>{x}</li>)}</ol>
        {p.docsUpload && (
          <>
            <p className="ad-note" style={{ marginTop: 16 }}>চাইলে এখনই ছবি তুলে দিতে পারেন — মোবাইলে তোলা পরিষ্কার ছবি দিলেই চলবে, নিজে থেকে ছোট হয়ে যাবে।</p>
            <div className="ad-docs">
              {DOC_KINDS.map((d) => <Picker key={d.key} name={'doc_' + d.key} label={d.label} mode="doc" required={p.docsRequired.includes(d.key)} err={e('doc_' + d.key)} />)}
            </div>
          </>
        )}
      </section>

      <section className="ad-sec" id="s-pledge">
        <h2><em>৭</em> অঙ্গীকারনামা</h2>
        <label className="ad-f wide"><span>কিছু জানাতে চাইলে</span><textarea name="note" maxLength={500} rows={3} /></label>
        <label className={`ad-pledge${e('pledge') ? ' has-err' : ''}`}>
          <input type="checkbox" name="pledge" value="yes" checked={agree} onChange={(x: React.ChangeEvent<HTMLInputElement>) => setAgree(x.target.checked)} />
          <span>আমি/আমরা প্রত্যয়ন করছি যে ওপরের সব তথ্য আমার/আমাদের জানামতে সত্য। প্রতিষ্ঠানের সব নিয়মকানুন মেনে চলব। ভুল বা অসত্য তথ্য দিলে আবেদন ও ভর্তি বাতিল হতে পারে।</span>
        </label>
        {/* বটের জন্য ফাঁদ — মানুষ এটা দেখতে পায় না */}
        <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: 'absolute', left: -9999, width: 1, height: 1 }} />
        <div className="ad-actions">
          <button className="ws-btn acc" disabled={!agree || pending} aria-busy={pending}>{pending ? 'জমা হচ্ছে… অপেক্ষা করুন' : 'আবেদন জমা দিন →'}</button>
          {!agree && <small>অঙ্গীকারনামায় টিক দিলে বোতাম চালু হবে</small>}
        </div>
      </section>
    </form>
  );
}
