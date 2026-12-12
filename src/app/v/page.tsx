import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

export const metadata: Metadata = { title: 'মার্কশিট যাচাই', robots: { index: false, follow: false } };

/** /v?code=XXXX → /v/XXXX ; কোড না থাকলে খোঁজার ঘর */
export default async function VerifyHome({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const { code } = await searchParams;
  const c = String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20);
  if (c) redirect(`/v/${c}`);
  return (
    <main style={{ maxWidth: 560, margin: '0 auto', padding: '48px 20px' }}>
      <h1 style={{ fontSize: 30 }}>মার্কশিট যাচাই</h1>
      <p>মার্কশিটের ওপরে ডান কোণের QR স্ক্যান করুন, অথবা নিচে ১০ অক্ষরের যাচাই কোড লিখুন।</p>
      <form action="/v" method="get" className="row">
        <label className="lb">যাচাই কোড<input name="code" required placeholder="যেমন K7P2QX9MRT" maxLength={12} /></label>
        <button className="btn p">যাচাই</button>
      </form>
    </main>
  );
}
