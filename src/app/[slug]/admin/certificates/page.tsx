import { and, asc, desc, eq, ilike, or } from 'drizzle-orm';
import Link from 'next/link';
import { db } from '@/db';
import { classes, students } from '@/db/schema';
import { certificates } from '@/db/schema-extra';
import { PageHead } from '@/components/PageHead';
import { SetupNeeded } from '@/components/SetupNeeded';
import { CERT_KINDS, certTitle, isCertKind } from '@/lib/certificate';
import { activeClasses, getConfig } from '@/lib/config';
import { CERT_TABLES, missingTables } from '@/lib/db-ready';
import { bn, bnDate } from '@/lib/format';
import { instBase } from '@/lib/paths';
import { requireMember } from '@/lib/tenant';

export const metadata = { title: 'সনদপত্র' };

export default async function Certs({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ kind?: string; c?: string; q?: string; e?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { inst } = await requireMember(slug, ['admin']);
  const missing = await missingTables(CERT_TABLES);
  if (missing.length) return <SetupNeeded title="সনদপত্র" file="neon-update-11.sql" missing={missing} />;
  const cfg = getConfig(inst.site, inst.type);
  const base = `${instBase(slug)}/admin/certificates`;
  const kind = isCertKind(sp.kind) ? sp.kind : 'testimonial';
  const q = (sp.q ?? '').trim().slice(0, 60);
  const cls = activeClasses(await db.query.classes.findMany({ where: eq(classes.institutionId, inst.id), orderBy: asc(classes.sortOrder) }), cfg, sp.c);
  const c = cls.find((x) => x.id === sp.c);
  // ছাড়পত্র/প্রশংসাপত্রে প্রাক্তন শিক্ষার্থীও লাগে, তাই অবস্থা দেখে বাদ দেওয়া হয় না
  const pick = c || q ? await db.select({ id: students.id, name: students.name, roll: students.roll, code: students.code, status: students.status })
    .from(students).where(and(
      eq(students.institutionId, inst.id), c ? eq(students.classId, c.id) : undefined,
      q ? or(ilike(students.name, `%${q}%`), eq(students.code, q)) : undefined,
    )).orderBy(asc(students.roll)).limit(300) : [];
  const list = await db.select().from(certificates).where(eq(certificates.institutionId, inst.id)).orderBy(desc(certificates.createdAt)).limit(200);

  return (
    <>
      <PageHead title="সনদপত্র" sub={`রেজিস্টারে ${bn(list.length)}টি`}>
        <Link className="btn" href={`${base}/templates`}>সনদের লেখা</Link>
      </PageHead>
      <main className="page">
        {sp.e && <p className="alert bad">{sp.e}</p>}
        <div className="card">
          <h2>নতুন সনদ</h2>
          <form className="fg" action={base}>
            <label>ধরন<select name="kind" defaultValue={kind}>{CERT_KINDS.map((k) => <option key={k.key} value={k.key}>{k.title}</option>)}</select></label>
            <label>শ্রেণি<select name="c" defaultValue={c?.id ?? ''}><option value="">—</option>{cls.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
            <label>অথবা নাম / আইডি<input name="q" defaultValue={q} placeholder="প্রাক্তন শিক্ষার্থীও খোঁজা যায়" /></label>
            <div style={{ alignSelf: 'end' }}><button className="btn">শিক্ষার্থী দেখুন</button></div>
          </form>
          {(c || q) && (
            <div className="list" style={{ marginTop: 10 }}>
              {pick.map((s) => (
                <div key={s.id}>
                  <span>{bn(s.roll)} · {s.name} <small className="mute">{bn(s.code)}{s.status !== 'active' ? ` · ${s.status === 'left' ? 'ছেড়ে গেছে' : 'পাস করে বিদায়'}` : ''}</small></span>
                  <Link className="btn" href={`${base}/new?kind=${kind}&st=${s.id}`}>{certTitle(kind)} তৈরি</Link>
                </div>
              ))}
              {!pick.length && <p className="empty">কাউকে পাওয়া যায়নি।</p>}
            </div>
          )}
          <p className="sm mute">শিক্ষার্থী বাছাই করলে তার তথ্য দিয়ে লেখা আগে থেকে তৈরি হয়ে আসে — দেখে, দরকার হলে বদলে, ইস্যু করুন। প্রতিটি সনদে ক্রমিক নম্বর আর QR যাচাই থাকে।</p>
        </div>

        <div className="card">
          <h2>রেজিস্টার</h2>
          {!list.length ? <p className="empty">এখনো কোনো সনদ ইস্যু হয়নি।</p> : (
            <div className="scroll"><table className="tbl stack">
              <thead><tr><th>ক্রমিক</th><th>ধরন</th><th>নাম</th><th>শ্রেণি</th><th>তারিখ</th><th></th></tr></thead>
              <tbody>
                {list.map((x) => (
                  <tr key={x.id} className={x.voidedAt ? 'mute' : ''}>
                    <td data-l="ক্রমিক"><Link href={`${base}/${x.id}`}>{x.serial}</Link></td>
                    <td data-l="ধরন">{x.title}</td>
                    <td data-l="নাম">{x.data.name ?? '—'}</td>
                    <td data-l="শ্রেণি">{x.data.class ?? ''}{x.data.roll ? ` · রোল ${x.data.roll}` : ''}</td>
                    <td data-l="তারিখ">{bnDate(x.issuedOn)}</td>
                    <td data-l="অবস্থা" className={x.voidedAt ? 'bad' : 'ok'}>{x.voidedAt ? 'বাতিল' : 'বৈধ'}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          )}
        </div>
      </main>
    </>
  );
}
