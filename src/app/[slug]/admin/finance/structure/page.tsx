import { asc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { classes } from '@/db/schema';
import { finHeadAmounts, finHeads } from '@/db/schema-finance';
import { FinanceNav } from '@/components/FinanceNav';
import { PageHead } from '@/components/PageHead';
import { SubmitButton } from '@/components/SubmitButton';
import { FREQ_LABEL, KIND_LABEL } from '@/lib/finance';
import { bn, taka } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';
import { deleteHead, saveHead, saveHeadAmounts, toggleHead } from '../actions';
import { activeClasses, getConfig } from '@/lib/config';

export const metadata = { title: 'ফি কাঠামো — হিসাব কেন্দ্র' };

type Head = typeof finHeads.$inferSelect;

function HeadFields({ h }: { h?: Head }) {
  return (
    <div className="fg">
      <label>খাতের নাম<input name="name" required defaultValue={h?.name} placeholder="যেমন সেশন ফি, পরিবহন, কম্পিউটার ল্যাব" /></label>
      <label>কতদিন পরপর
        <select name="frequency" defaultValue={h?.frequency ?? 'monthly'}>{Object.entries(FREQ_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      </label>
      <label>ধরন (রিপোর্টে)
        <select name="kind" defaultValue={h?.kind ?? 'other'}>{Object.entries(KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      </label>
      <label>শেষ তারিখ (মাসের কত তারিখ)<input name="dueDay" inputMode="numeric" defaultValue={h?.dueDay ?? 10} required /></label>
      <label>বিলম্ব ফি (৳, ০ = নেই)<input name="lateFine" inputMode="numeric" defaultValue={h?.lateFine ?? 0} /></label>
      <label>বিলম্ব ফি-র আগে ছাড়ের দিন<input name="fineGraceDays" inputMode="numeric" defaultValue={h?.fineGraceDays ?? 0} /></label>
      <label>ক্রম<input name="sortOrder" inputMode="numeric" defaultValue={h?.sortOrder ?? 0} /></label>
      <label style={{ alignSelf: 'end' }}><span><input type="checkbox" name="applyStudentDiscount" defaultChecked={h?.applyStudentDiscount ?? false} /> শিক্ষার্থীর "বেতনে ছাড় %" এখানেও খাটবে</span></label>
    </div>
  );
}

export default async function Structure({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ h?: string; ok?: string; e?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst } = await requireMember(slug, ['admin']);
  const [heads, allCls, amounts] = await Promise.all([
    db.select().from(finHeads).where(eq(finHeads.institutionId, inst.id)).orderBy(asc(finHeads.sortOrder), asc(finHeads.createdAt)),
    db.query.classes.findMany({ where: eq(classes.institutionId, inst.id), orderBy: asc(classes.sortOrder) }),
    db.select().from(finHeadAmounts).where(eq(finHeadAmounts.institutionId, inst.id)),
  ]);
  const cls = activeClasses(allCls, getConfig(inst.site, inst.type)); // নিষ্ক্রিয় শ্রেণির টাকা থেকে যায়, শুধু এখানে দেখায় না
  const am = new Map(amounts.map((a) => [`${a.headId}|${a.classId}`, a.amount]));
  const sel = heads.find((h) => h.id === sp.h) ?? heads[0];
  const base = `${instBase(slug)}/admin/finance`;

  return (
    <>
      <PageHead title="ফি কাঠামো" sub="খাত, শ্রেণিভিত্তিক টাকা, শেষ তারিখ ও বিলম্ব ফি" />
      <main className="page">
        <FinanceNav base={base} active="/structure" admin />
        {sp.ok && <p className="alert ok">{sp.ok}</p>}
        {sp.e && <p className="alert bad">{sp.e}</p>}
        <p className="sm mute">
          আগের "ফি ও বকেয়া" পাতার মাসিক বেতন (শ্রেণির মাসিক ফি থেকে) আগের মতোই চলবে। এখানে বাকি সব খাত — সেশন ফি, পরীক্ষার ফি, পরিবহন, ল্যাব, বই ইত্যাদি —
          শ্রেণিভিত্তিক আলাদা টাকায় বানাতে পারেন। চাইলে বেতনও এখানে একটা খাত করে চালাতে পারেন (তখন পুরোনো বোতামে আর বেতন বানাবেন না)।
        </p>

        <div className="card scroll">
          <h2>খাতসমূহ</h2>
          {heads.length ? (
            <table style={{ fontSize: 14 }}>
              <thead><tr><th>খাত</th><th>কতদিন পরপর</th><th>শেষ তারিখ</th><th>বিলম্ব ফি</th><th>শ্রেণি</th><th /></tr></thead>
              <tbody>
                {heads.map((h) => {
                  const n = cls.filter((c) => am.get(`${h.id}|${c.id}`)).length;
                  return (
                    <tr key={h.id} style={h.active ? undefined : { opacity: 0.5 }}>
                      <td><b>{h.name}</b>{!h.active && ' (বন্ধ)'}<br /><small className="mute">{KIND_LABEL[h.kind]}{h.applyStudentDiscount ? ' · সাধারণ ছাড় খাটে' : ''}</small></td>
                      <td>{FREQ_LABEL[h.frequency]}</td>
                      <td>{bn(h.dueDay)} তারিখ</td>
                      <td>{h.lateFine ? `${taka(h.lateFine)} (${bn(h.fineGraceDays)} দিন পর)` : '—'}</td>
                      <td><a href={`${base}/structure?h=${h.id}#amounts`}>{bn(n)}টি শ্রেণি</a></td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <details style={{ display: 'inline-block' }}>
                          <summary className="btn s">সম্পাদনা</summary>
                          <form action={saveHead.bind(null, slug, h.id)} className="card" style={{ position: 'absolute', zIndex: 5, maxWidth: 680, right: 16 }}>
                            <HeadFields h={h} />
                            <div className="actions"><SubmitButton>সেভ</SubmitButton></div>
                          </form>
                        </details>{' '}
                        <form action={toggleHead.bind(null, slug, h.id)} style={{ display: 'inline' }}><button className="btn s">{h.active ? 'বন্ধ' : 'চালু'}</button></form>{' '}
                        <form action={deleteHead.bind(null, slug, h.id)} style={{ display: 'inline' }}><button className="btn s d">মুছুন</button></form>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : <p className="empty">এখনো কোনো খাত নেই — নিচে যোগ করুন।</p>}
        </div>

        <form className="card" action={saveHead.bind(null, slug, null)}>
          <h2>নতুন খাত</h2>
          <HeadFields />
          <div className="actions"><SubmitButton>খাত যোগ করুন</SubmitButton></div>
        </form>

        {sel && (
          <form className="card" id="amounts" action={saveHeadAmounts.bind(null, slug, sel.id)}>
            <div className="hd">
              <h2>শ্রেণিভিত্তিক টাকা — {sel.name}</h2>
              <span className="row">{heads.map((h) => <a key={h.id} className={'btn s' + (h.id === sel.id ? ' p' : '')} href={`${base}/structure?h=${h.id}#amounts`}>{h.name}</a>)}</span>
            </div>
            <div className="fg">
              {cls.map((c) => (
                <label key={c.id}>{c.name}<input name={`a_${c.id}`} inputMode="numeric" defaultValue={am.get(`${sel.id}|${c.id}`) ?? ''} placeholder="ফাঁকা = এই শ্রেণিতে নেই" /></label>
              ))}
            </div>
            <div className="actions"><SubmitButton>টাকা সেভ করুন</SubmitButton></div>
          </form>
        )}
      </main>
    </>
  );
}
