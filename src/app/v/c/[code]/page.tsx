import { eq } from 'drizzle-orm';
import type { Metadata } from 'next';
import { db } from '@/db';
import { institutions } from '@/db/schema';
import { certificates } from '@/db/schema-extra';
import { isMissingTable } from '@/lib/db-ready';
import { bnDate } from '@/lib/format';

export const metadata: Metadata = { title: 'সনদ যাচাই', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/**
 * সনদের QR থেকে আসা পাতা — লগইন ছাড়া।
 * শুধু যতটুকু দরকার: প্রতিষ্ঠান, সনদের ধরন, ক্রমিক, নাম, শ্রেণি, তারিখ, বৈধ না বাতিল (ঠিকানা, জন্মতারিখ ইত্যাদি নয়)।
 */
export default async function VerifyCert({ params }: { params: Promise<{ code: string }> }) {
  const { code: raw } = await params;
  const code = decodeURIComponent(raw).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20);
  let row: { c: typeof certificates.$inferSelect; inst: string; instStatus: string } | undefined;
  if (code.length === 10) {
    try {
      [row] = await db.select({ c: certificates, inst: institutions.name, instStatus: institutions.status })
        .from(certificates).innerJoin(institutions, eq(institutions.id, certificates.institutionId))
        .where(eq(certificates.code, code)).limit(1);
    } catch (e) {
      if (!isMissingTable(e)) throw e;
    }
  }
  const ok = row && row.instStatus !== 'suspended';

  return (
    <main style={{ maxWidth: 560, margin: '0 auto', padding: '48px 20px' }}>
      <h1 style={{ fontSize: 30 }}>সনদ যাচাই</h1>
      {ok ? (
        <div className="card">
          {row!.c.voidedAt
            ? <p className="alert bad" style={{ marginTop: 0 }}>✕ এই সনদটি প্রতিষ্ঠান বাতিল করেছে ({bnDate(row!.c.voidedAt.toISOString().slice(0, 10))})।</p>
            : <p className="alert ok" style={{ marginTop: 0 }}>✓ এই সনদ আসল — প্রতিষ্ঠানের রেজিস্টারের সাথে মিলেছে।</p>}
          <table style={{ fontSize: 16 }}>
            <tbody>
              <tr><td>প্রতিষ্ঠান</td><td><b>{row!.inst}</b></td></tr>
              <tr><td>সনদ</td><td><b>{row!.c.title}</b></td></tr>
              <tr><td>ক্রমিক নং</td><td>{row!.c.serial}</td></tr>
              <tr><td>নাম</td><td><b>{row!.c.data.name ?? '—'}</b></td></tr>
              {row!.c.data.father && <tr><td>পিতা</td><td>{row!.c.data.father}</td></tr>}
              {row!.c.data.class && <tr><td>শ্রেণি</td><td>{row!.c.data.class}{row!.c.data.roll ? ` · রোল ${row!.c.data.roll}` : ''}</td></tr>}
              {row!.c.data.exam && <tr><td>পরীক্ষা</td><td>{row!.c.data.exam}{row!.c.data.session ? ` · ${row!.c.data.session}` : ''}</td></tr>}
              {row!.c.data.result && <tr><td>ফলাফল</td><td><b>{row!.c.data.result}</b></td></tr>}
              <tr><td>ইস্যুর তারিখ</td><td>{bnDate(row!.c.issuedOn)}</td></tr>
            </tbody>
          </table>
          <p className="sm mute">কাগজের সনদে নাম, ক্রমিক বা তারিখ এই তথ্যের সাথে না মিললে কাগজটি বদলানো হয়ে থাকতে পারে।</p>
        </div>
      ) : (
        <p className="alert bad">এই কোডে কোনো সনদ পাওয়া যায়নি। QR আবার স্ক্যান করুন, অথবা প্রতিষ্ঠানের সাথে যোগাযোগ করুন।</p>
      )}
    </main>
  );
}
