import { and, eq } from 'drizzle-orm';
import Link from 'next/link';
import { db } from '@/db';
import { exams, memberships, users } from '@/db/schema';
import { ExamTypesEditor } from '@/components/ExamTypesEditor';
import { PageHead } from '@/components/PageHead';
import { SubmitButton } from '@/components/SubmitButton';
import { appShortName, getConfig, MODULES, PERM_LABEL } from '@/lib/config';
import { effectiveOwners } from '@/lib/perms';
import { QUICK } from '@/lib/quick';
import { instBase } from '@/lib/paths';
import { SCALE_PRESETS } from '@/lib/result-engine';
import { requireMember } from '@/lib/tenant';
import { term } from '@/lib/terms';
import { resetPart, saveDashboard, saveExamTypes, saveFinance, saveMarksheet, saveMobile, saveModules, savePerms, saveResultDefaults, saveShare } from './actions';

export const metadata = { title: 'কনফিগারেশন' };

const OK: Record<string, string> = {
  modules: 'মডিউল সেভ হয়েছে — মেনু এখনই বদলে গেছে।', examTypes: 'পরীক্ষার ধরন সেভ হয়েছে।',
  result: 'ফলাফলের ডিফল্ট সেভ হয়েছে — নতুন পরীক্ষায় প্রযোজ্য।', marksheet: 'মার্কশিটের সেটিংস সেভ হয়েছে।',
  mobile: 'মোবাইল অ্যাপের সেটিংস সেভ হয়েছে।', perms: 'অনুমতি সেভ হয়েছে — এখনই কার্যকর।',
  finance: 'হিসাবের সেটিংস সেভ হয়েছে।', share: 'WhatsApp-এর সেটিংস সেভ হয়েছে।', dashboard: 'ড্যাশবোর্ডের দ্রুত কাজ সেভ হয়েছে।',
};
const CORE = ['ড্যাশবোর্ড', 'শিক্ষার্থী', 'পরীক্ষা ও ফলাফল', 'একাডেমিক সেটআপ', 'ফি ও বকেয়া', 'কর্মচারী ও লগইন', 'সেটিংস'];

export default async function ConfigPage({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ ok?: string; e?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst } = await requireMember(slug, ['admin']);
  const cfg = getConfig(inst.site, inst.type);
  const [ids, admins] = await Promise.all([
    db.select({ id: exams.id }).from(exams).where(eq(exams.institutionId, inst.id)),
    db.select({ id: users.id, name: users.name, phone: users.phone, designation: memberships.designation }).from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId)).where(and(eq(memberships.institutionId, inst.id), eq(memberships.role, 'admin'))),
  ]);
  const used: Record<string, number> = {};
  for (const { id } of ids) { const k = inst.site.examTypeOf?.[id]; if (k) used[k] = (used[k] ?? 0) + 1; }
  const m = cfg.marksheet;
  const mo = cfg.mobile;
  const pm = cfg.perms;
  const owners = effectiveOwners(pm.owners, admins.map((a) => a.id));
  const LevelSel = ({ name, value, staff = true }: { name: string; value: string; staff?: boolean }) => (
    <select name={name} defaultValue={value}>
      {(staff ? ['owners', 'admins', 'staff'] as const : ['owners', 'admins'] as const).map((k) => <option key={k} value={k}>{PERM_LABEL[k]}</option>)}
    </select>
  );
  const r = cfg.result;
  const Reset = ({ part }: { part: 'modules' | 'examTypes' | 'result' | 'marksheet' | 'mobile' | 'dashboard' }) => (
    <form action={resetPart.bind(null, slug, part)}><button className="cf-reset">ডিফল্টে ফেরান</button></form>
  );
  const Sw = ({ name, on, title, desc }: { name: string; on: boolean; title: string; desc?: string }) => (
    <label className="rs-switch"><input type="checkbox" name={name} defaultChecked={on} /><span><b>{title}</b>{desc && <small>{desc}</small>}</span></label>
  );

  return (
    <>
      <PageHead title="কনফিগারেশন" sub="কোড ছাড়াই প্রতিষ্ঠানের মতো করে সাজান">
        <Link className="btn" href={`${instBase(slug)}/admin/settings`}>← সেটিংস</Link>
      </PageHead>
      <main className="page cf-wrap">
        {sp.ok && OK[sp.ok] && <p className="alert ok">{OK[sp.ok]}</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}
        <nav className="row" aria-label="অংশ">
          <a className="btn s" href="#modules">মডিউল</a><a className="btn s" href="#examTypes">পরীক্ষার ধরন</a>
          <a className="btn s" href="#result">ফলাফলের নিয়ম</a><a className="btn s" href="#marksheet">মার্কশিট</a><a className="btn s" href="#dashboard">ড্যাশবোর্ড</a><a className="btn s" href="#mobile">মোবাইল অ্যাপ</a><a className="btn s" href="#perms">অনুমতি</a><a className="btn s" href="#finance">হিসাব ও ভাউচার</a><a className="btn s" href="#share">WhatsApp</a>
          <Link className="btn s" href={`${instBase(slug)}/admin/settings/website`}>ওয়েবসাইট ↗</Link>
          <Link className="btn s" href={`${instBase(slug)}/admin/admissions/settings`}>ভর্তি ফর্ম ↗</Link>
        </nav>

        <section className="card cf-card" id="modules">
          <div className="hd">
            <div><h2>মডিউল চালু / বন্ধ</h2><p>যেটা আপনার প্রতিষ্ঠানে লাগে না, বন্ধ করলে মেনু থেকে সরে যায়। তথ্য মোছে না — আবার চালু করলে সব ফিরে আসে।</p></div>
            <Reset part="modules" />
          </div>
          <div className="cf-core"><span>সবসময় চালু (আবশ্যিক):</span>{CORE.map((c) => <span key={c} className="chip">{c}</span>)}</div>
          <form action={saveModules.bind(null, slug)}>
            <div className="cf-mods">
              {MODULES.map((x) => <div key={x.key} className="cf-mod"><Sw name={'m_' + x.key} on={cfg.modules[x.key]} title={x.label} desc={x.desc} /></div>)}
            </div>
            <div className="cf-foot"><p>বন্ধ মডিউলের পাতা লিংক জানা থাকলে খোলা যায়, শুধু মেনুতে দেখায় না।</p><SubmitButton>মডিউল সেভ করুন</SubmitButton></div>
          </form>
        </section>

        <section className="card cf-card" id="examTypes">
          <div className="hd">
            <div><h2>পরীক্ষার ধরন</h2><p>নতুন পরীক্ষা তৈরির সময় এই তালিকা থেকে ধরন বাছাই করা হয়। নিজের মতো ধরন যোগ করুন, অপ্রয়োজনীয়গুলো বন্ধ রাখুন।</p></div>
            <Reset part="examTypes" />
          </div>
          <form action={saveExamTypes.bind(null, slug)}>
            <ExamTypesEditor initial={cfg.examTypes} used={used} />
            <div className="cf-foot">
              <p><b>বারবার হয়</b> — নামের শেষে ক্রমিক বসে (ক্লাস টেস্ট ১, ২…)। <b>ফলাফল কেন্দ্র</b> — তৈরির সময়ই CQ/MCQ, অনুমোদনের ধাপ ও QR মার্কশিট চালু হয়; বন্ধ থাকলে সহজ নম্বর এন্ট্রি।</p>
              <SubmitButton>ধরন সেভ করুন</SubmitButton>
            </div>
          </form>
        </section>

        <section className="card cf-card" id="result">
          <div className="hd">
            <div><h2>ফলাফলের ডিফল্ট নিয়ম</h2><p>নতুন পরীক্ষায় ফলাফল কেন্দ্র চালু হলে এই নিয়ম বসে। প্রতিটি পরীক্ষার "নিয়ম ও বিষয়" পাতায় আলাদা করে বদলানো যায়; আগের পরীক্ষা বদলায় না।</p></div>
            <Reset part="result" />
          </div>
          <form action={saveResultDefaults.bind(null, slug)}>
            <div className="fg" style={{ marginTop: 12 }}>
              <label>গ্রেড স্কেল<select name="preset" defaultValue={r.preset}>{Object.entries(SCALE_PRESETS).map(([k, p]) => <option key={k} value={k}>{p.label}</option>)}</select></label>
              <label>পাস নম্বর (%)<input name="passPct" inputMode="numeric" defaultValue={r.passPct} /></label>
              <label>৪র্থ বিষয়ের GP থেকে বাদ<input name="optionalBonus" inputMode="decimal" defaultValue={r.optionalBonus} /></label>
              <label>গ্রেস — এক বিষয়ে সর্বোচ্চ<input name="graceMax" inputMode="numeric" defaultValue={r.graceMax} /></label>
              <label>গ্রেস — সর্বোচ্চ কয়টি বিষয়ে<input name="graceSubjects" inputMode="numeric" defaultValue={r.graceSubjects} /></label>
            </div>
            <div style={{ marginTop: 12 }}><Sw name="componentPass" on={r.componentPass} title="প্রতিটি অংশে আলাদা পাস" desc="CQ, MCQ ও ব্যবহারিক — প্রতিটি অংশে পাস নম্বর লাগবে" /></div>
            <div className="cf-foot"><p>নিজের মতো স্কেল লাগলে পরীক্ষার "নিয়ম ও বিষয়" পাতায় বানান।</p><SubmitButton>নিয়ম সেভ করুন</SubmitButton></div>
          </form>
        </section>

        <section className="card cf-card" id="marksheet">
          <div className="hd">
            <div><h2>মার্কশিটে কী দেখাবে</h2><p>ফলাফল কেন্দ্রের মার্কশিট — অ্যাডমিনের প্রিন্ট ও অভিভাবক পোর্টাল দুই জায়গাতেই।</p></div>
            <Reset part="marksheet" />
          </div>
          <form action={saveMarksheet.bind(null, slug)}>
            <div className="cf-checks">
              <div className="cf-mod"><Sw name="merit" on={m.merit} title="শ্রেণিতে মেধাক্রম" /></div>
              <div className="cf-mod"><Sw name="sectionMerit" on={m.sectionMerit} title="শাখায় মেধাক্রম" /></div>
              <div className="cf-mod"><Sw name="gpaPlain" on={m.gpaPlain} title="৪র্থ বিষয় ছাড়া GPA" /></div>
              <div className="cf-mod"><Sw name="scale" on={m.scale} title="গ্রেড স্কেলের ছোট তালিকা" /></div>
              <div className="cf-mod"><Sw name="qr" on={m.qr} title="যাচাইয়ের QR কোড ও লিংক" /></div>
            </div>
            <div className="fg">
              <label>স্বাক্ষর ১<input name="sign1" defaultValue={m.sign1} placeholder="ফাঁকা = ঘর থাকবে না" /></label>
              <label>স্বাক্ষর ২<input name="sign2" defaultValue={m.sign2} placeholder="ফাঁকা = ঘর থাকবে না" /></label>
              <label>স্বাক্ষর ৩<input name="sign3" defaultValue={m.sign3} placeholder={term(inst.type, inst.site).head} /></label>
            </div>
            <div className="cf-foot"><p>স্বাক্ষর ৩ ফাঁকা থাকলে “{term(inst.type, inst.site).head}” বসে।</p><SubmitButton>মার্কশিট সেভ করুন</SubmitButton></div>
          </form>
        </section>
        <section className="card cf-card" id="dashboard">
          <div className="hd">
            <div><h2>ড্যাশবোর্ডের দ্রুত কাজ</h2><p>ড্যাশবোর্ডের ওপরে বোতাম — যেগুলো বেশি লাগে। যাঁর যে কাজের অনুমতি নেই বা যে মডিউল বন্ধ, তাঁর ড্যাশবোর্ডে সেটা নিজে থেকে দেখায় না। মোবাইলে প্রথম চারটি।</p></div>
            <Reset part="dashboard" />
          </div>
          <form action={saveDashboard.bind(null, slug)}>
            <div className="cf-checks">
              {QUICK.map((q) => (
                <div key={q.key} className="cf-mod"><Sw name={'q_' + q.key} on={cfg.dashboard.quick.includes(q.key)} title={q.label}
                  desc={q.roles.length === 3 ? 'সবার জন্য' : q.roles.map((r) => ({ admin: 'অ্যাডমিন', teacher: 'শিক্ষক', accountant: 'হিসাবরক্ষক' })[r]).join(', ')} /></div>
              ))}
            </div>
            <div className="cf-foot"><p>"ফি আদায়"-এ সরাসরি শিক্ষার্থী খোঁজা যায় — নাম, রোল, আইডি বা অভিভাবকের মোবাইল।</p><SubmitButton>দ্রুত কাজ সেভ করুন</SubmitButton></div>
          </form>
        </section>

        <section className="card cf-card" id="perms">
          <div className="hd">
            <div><h2>অনুমতি — কে কী পারবেন</h2><p>টাকার লেনদেন সম্পাদনা ও বাতিল, আর অন্যান্য তথ্য মোছার ক্ষমতা। বাতিল করা লেনদেন মুছে যায় না — "বাতিল তালিকা"-য় কারণসহ থাকে, দরকারে ফেরত আনা যায়। সব কাজ অডিট লগে থাকে।</p></div>
          </div>
          <form action={savePerms.bind(null, slug)}>
            <h3 style={{ margin: '0 0 6px' }}>মূল অ্যাডমিন / প্রতিষ্ঠান-প্রধান</h3>
            <div className="cf-checks">
              {admins.map((a) => (
                <div key={a.id} className="cf-mod">
                  <label className="rs-switch"><input type="checkbox" name="owners" value={a.id} defaultChecked={pm.owners.includes(a.id)} />
                    <span><b>{a.name}</b><small>{[a.designation, a.phone].filter(Boolean).join(' · ') || 'অ্যাডমিন'}</small></span></label>
                </div>
              ))}
            </div>
            <p className="sm mute" style={{ margin: '0 0 12px' }}>
              {pm.owners.length ? `এখন মূল অ্যাডমিন: ${admins.filter((a) => owners.includes(a.id)).map((a) => a.name).join(', ')}।` : 'কাউকে বাছাই করা নেই — তাই এখন সব অ্যাডমিনই মূল অ্যাডমিন।'}
              {' '}অনুমতির এই অংশ শুধু মূল অ্যাডমিন বদলাতে পারেন।
            </p>
            <div className="fg">
              <label>টাকার লেনদেন সম্পাদনা<LevelSel name="finEdit" value={pm.finEdit} /></label>
              <label>টাকার লেনদেন বাতিল ও ফেরত<LevelSel name="finVoid" value={pm.finVoid} /></label>
              <label>অন্যান্য তথ্য মোছা<LevelSel name="otherDelete" value={pm.otherDelete} staff={false} /></label>
              <label>খরচের আবেদন অনুমোদন<LevelSel name="approve" value={pm.approve} staff={false} /></label>
            </div>
            <div className="cf-foot"><p>টাকার লেনদেন = ফি-র রসিদ, ভাউচার, আয়-ব্যয়, স্থানান্তর ও দান। অন্যান্য = নোটিশ, পরীক্ষা, শ্রেণি/শাখা/বিষয়, ভর্তি আবেদন ও শিক্ষার্থী।</p><SubmitButton>অনুমতি সেভ করুন</SubmitButton></div>
          </form>
        </section>

        <section className="card cf-card" id="finance">
          <div className="hd"><div><h2>হিসাব ও ভাউচার</h2><p>ভাউচারের বাড়তি সুবিধা আর খরচ অনুমোদনের ধাপ। "অন্যদের বিল" চালু/বন্ধ ওপরের মডিউল অংশে।</p></div></div>
          <form action={saveFinance.bind(null, slug)}>
            <div className="cf-checks">
              <div className="cf-mod"><Sw name="voucherLines" on={cfg.finance.voucherLines} title="এক ভাউচারে একাধিক লাইন" desc="যেমন একই দোকান থেকে কয়েকটা জিনিস — মোট নিজে থেকে যোগ হয়" /></div>
              <div className="cf-mod"><Sw name="voucherPhoto" on={cfg.finance.voucherPhoto} title="বিল / রসিদের ছবি যুক্ত করা" desc="মোবাইলে তোলা ছবি ছোট করে রাখে" /></div>
            </div>
            <div className="fg">
              <label>খরচের অনুমোদন<select name="approval" defaultValue={cfg.finance.approval}>
                <option value="off">বন্ধ — সাথে সাথে ভাউচার</option>
                <option value="accountant">হিসাবরক্ষকের লেখা খরচ অনুমোদনের পর</option>
                <option value="all">সবার লেখা খরচ অনুমোদনের পর</option>
              </select></label>
            </div>
            <div className="cf-foot"><p>অনুমোদনের অপেক্ষায় থাকা খরচ কোনো হিসাবে পড়ে না। যিনি অনুমোদন দিতে পারেন (অনুমতি অংশ দেখুন) তিনি লিখলে সরাসরি ভাউচার হয়।</p><SubmitButton>হিসাবের সেটিংস সেভ করুন</SubmitButton></div>
          </form>
        </section>

        <section className="card cf-card" id="share">
          <div className="hd"><div><h2>WhatsApp-এ রসিদ পাঠানো</h2><p>ফি-র রসিদ, দানের রসিদ, ভাউচার, বিল ও বিলের রসিদ — ছবি বানিয়ে WhatsApp-এ। আলাদা কোনো সেবা বা খরচ লাগে না, ফোনের সাধারণ WhatsApp দিয়েই।</p></div></div>
          <form action={saveShare.bind(null, slug)}>
            <div className="cf-checks">
              <div className="cf-mod"><Sw name="whatsapp" on={cfg.share.whatsapp} title="WhatsApp বোতাম দেখাবে" desc="মোবাইলে ছবি শেয়ার; অভিভাবক/দাতার নম্বর থাকলে সরাসরি চ্যাট" /></div>
              <div className="cf-mod"><Sw name="publicLink" on={cfg.share.publicLink} title="বার্তায় রসিদ দেখার লিংক" desc="লগইন ছাড়াই খোলে; অনুমান করা যায় না এমন ঠিকানা। বন্ধ করলে আগের সব লিংকও বন্ধ হয়।" /></div>
            </div>
            <div className="cf-foot"><p>লিংক বন্ধ থাকলে শুধু ছবি আর লেখা যায়।</p><SubmitButton>WhatsApp-এর সেটিংস সেভ করুন</SubmitButton></div>
          </form>
        </section>

        <section className="card cf-card" id="mobile">
          <div className="hd">
            <div><h2>মোবাইল অ্যাপ</h2><p>মোবাইলের ব্রাউজারে অ্যাপের মতো চেহারা, আর প্লে স্টোর ছাড়াই হোম স্ক্রিনে ইনস্টল। শুধু মোবাইলে বদলায় — কম্পিউটারে সব আগের মতো।</p></div>
            <Reset part="mobile" />
          </div>
          <form action={saveMobile.bind(null, slug)}>
            <div className="cf-checks">
              <div className="cf-mod"><Sw name="pwa" on={mo.pwa} title="হোম স্ক্রিনে ইনস্টল (PWA)" desc="প্রতিষ্ঠানের রং ও লোগোর আইকন; ইন্টারনেট না থাকলে অফলাইন পাতা" /></div>
              <div className="cf-mod"><Sw name="installPrompt" on={mo.installPrompt} title="“হোম স্ক্রিনে যোগ করুন” বার্তা" desc="নিচে ভাসমান বার্তা; “এখন না” চাপলে ১৪ দিন দেখায় না" /></div>
              <div className="cf-mod"><Sw name="siteTabs" on={mo.siteTabs} title="ওয়েবসাইট — অ্যাপের মতো" desc="রঙিন হেডার, ফোন বোতাম, নিচের মেনু, দ্রুত সেবা" /></div>
              <div className="cf-mod"><Sw name="adminTabs" on={mo.adminTabs} title="অ্যাডমিন / শিক্ষক প্যানেল — অ্যাপের মতো" desc="নিচের মেনু, মোবাইল ড্যাশবোর্ড, ট্যাপে হাজিরা" /></div>
              <div className="cf-mod"><Sw name="portalTabs" on={mo.portalTabs} title="অভিভাবক পোর্টাল — অ্যাপের মতো" desc="নিচের মেনু, বকেয়া কার্ড, সন্তান বাছাই" /></div>
            </div>
            <div className="fg">
              <label>হোম স্ক্রিনে আইকনের নিচের নাম<input name="shortName" maxLength={20} defaultValue={mo.shortName} placeholder={appShortName(inst.name)} /></label>
            </div>
            <div className="cf-foot"><p>নাম ফাঁকা থাকলে “{appShortName(inst.name)}” বসে। আইকন আসে সেটিংসের লোগো থেকে (PNG/JPG), না থাকলে নামের প্রথম অক্ষর।</p><SubmitButton>মোবাইল সেটিংস সেভ করুন</SubmitButton></div>
          </form>
        </section>
      </main>
    </>
  );
}
