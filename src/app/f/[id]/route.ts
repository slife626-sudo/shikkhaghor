import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { files } from '@/db/schema';
import { driveDownload } from '@/lib/drive';
import { canSeeInstitutionFiles } from '@/lib/tenant';

export const runtime = 'nodejs';
export const maxDuration = 60;

/**
 * সব ফাইল এই এক ঠিকানা দিয়ে: /f/<id>
 * - Drive-এর PDF সার্ভার থেকে স্ট্রিম হয় → দর্শক কখনো Google Drive-এর পাতা বা লিংক দেখে না।
 * - স্ট্রিমিং রেসপন্সে Vercel-এর ৪.৫ MB রেসপন্স-সীমা প্রযোজ্য নয়।
 * - Range সমর্থন করে, তাই pdf.js বড় ফাইলের দরকারি অংশটুকুই আগে আনে।
 * - পাবলিক ফাইল Vercel CDN-এ ক্যাশ হয়, ফলে বারবার Drive-এ যেতে হয় না।
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response('Not found', { status: 404 });
  const f = await db.query.files.findFirst({ where: eq(files.id, id) });
  if (!f) return new Response('Not found', { status: 404 });
  if (!f.isPublic && !(await canSeeInstitutionFiles(f.institutionId))) return new Response('Forbidden', { status: 403 });

  if (f.storage === 'blob' && f.url) return Response.redirect(f.url, 302);

  const range = req.headers.get('range');
  const up = await driveDownload(f.key, range);
  if (!up.ok) {
    console.error('drive download', up.status, await up.text().catch(() => ''));
    return new Response('ফাইলটা এখন আনা যাচ্ছে না', { status: 502 });
  }

  const download = new URL(req.url).searchParams.has('dl');
  const h = new Headers({
    'Content-Type': f.mime,
    'Accept-Ranges': 'bytes',
    'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(f.name)}`,
    'Cache-Control': f.isPublic ? 'public, max-age=3600, s-maxage=86400' : 'private, max-age=300',
    'X-Content-Type-Options': 'nosniff',
  });
  for (const k of ['content-length', 'content-range']) {
    const v = up.headers.get(k);
    if (v) h.set(k, v);
  }
  return new Response(up.body, { status: up.status, headers: h });
}
