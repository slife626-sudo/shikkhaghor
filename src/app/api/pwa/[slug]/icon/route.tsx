import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import { palette } from '@/lib/site';
import { getInstitution } from '@/lib/tenant';

/**
 * হোম স্ক্রিনের আইকন (PNG): ?s=180|192|512, ?m=1 = maskable (চারপাশে বেশি জায়গা)।
 * লোগো (PNG/JPG) থাকলে সেটা, না থাকলে প্রতিষ্ঠানের রঙের ওপর নামের প্রথম অক্ষর।
 */
const SIZES = [180, 192, 512];

async function logoData(logo: { url: string | null; mime: string } | null | undefined) {
  if (!logo?.url || !/^image\/(png|jpe?g)$/.test(logo.mime)) return null;
  try {
    const r = await fetch(logo.url, { signal: AbortSignal.timeout(5000) });
    if (!r.ok) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > 4_000_000) return null;
    return `data:${logo.mime === 'image/jpg' ? 'image/jpeg' : logo.mime};base64,${buf.toString('base64')}`;
  } catch { return null; }
}

/** বাংলা অক্ষরের ফন্ট (src/fonts) — একবার পড়লেই চলে */
let bnFont: Promise<Buffer> | undefined;
const letterFont = () => (bnFont ??= readFile(join(process.cwd(), 'src/fonts/noto-serif-bengali-700.woff')));

export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const u = new URL(req.url);
  const want = Number(u.searchParams.get('s'));
  const size = SIZES.includes(want) ? want : 192;
  const mask = u.searchParams.get('m') === '1';
  const inst = await getInstitution(slug);
  if (!inst) return new Response('Not found', { status: 404 });
  const acc = palette(inst.site.color).acc;
  const logo = await logoData(inst.logo);

  let ch = inst.name.trim()[0] ?? 'শ';
  const bengali = /[\u0980-\u09ff]/.test(ch);
  const font = !logo && bengali ? await letterFont().catch(() => null) : null;
  // বাংলা বা ইংরেজি অক্ষর না হলে (বা ফন্ট না পেলে) ঠিকানার প্রথম ইংরেজি অক্ষর
  if (!font && !/[a-z0-9]/i.test(ch)) ch = slug[0] ?? 'S';
  if (!font) ch = ch.toUpperCase();

  const inner = Math.round(size * (mask ? 0.56 : 0.7));
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: acc }}>
        {logo ? (
          <div style={{ width: inner, height: inner, borderRadius: Math.round(inner * 0.22), background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logo} width={Math.round(inner * 0.86)} height={Math.round(inner * 0.86)} style={{ objectFit: 'contain' }} alt="" />
          </div>
        ) : (
          <div style={{ display: 'flex', color: '#e7b75f', fontSize: Math.round(inner * 0.78), fontWeight: 700, fontFamily: font ? 'BnSerif' : undefined, lineHeight: 1 }}>{ch}</div>
        )}
      </div>
    ),
    {
      width: size, height: size,
      headers: { 'Cache-Control': 'public, max-age=86400, s-maxage=604800' },
      ...(font ? { fonts: [{ name: 'BnSerif', data: font, weight: 700 as const, style: 'normal' as const }] } : {}),
    },
  );
}
