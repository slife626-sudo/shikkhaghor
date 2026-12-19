import { ImageResponse } from 'next/og';
import { palette } from '@/lib/site';
import { getInstitution } from '@/lib/tenant';

/**
 * ফেসবুক/WhatsApp-এ লিংক শেয়ার করলে যে ছবি দেখায় (১২০০×৬৩০)।
 * এই ছবি-বানানো লাইব্রেরি বাংলা যুক্তাক্ষর ঠিকমতো জোড়া দিতে পারে না, তাই ছবিতে লোগো আর ইংরেজি নাম;
 * বাংলা নাম ও বিবরণ শেয়ারের লেখায় (og:title / og:description) থাকে, সেটা ফেসবুক নিজে ঠিকভাবে দেখায়।
 */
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

export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const inst = await getInstitution(slug);
  if (!inst) return new Response('Not found', { status: 404 });
  const acc = palette(inst.site.color).acc;
  const logo = await logoData(inst.logo);
  const en = (inst.nameEn ?? '').trim();
  const host = new URL(req.url).host;
  const est = inst.established ? `Established ${inst.established}` : '';
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', background: acc, padding: 48 }}>
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 48, background: '#fff', borderRadius: 32, padding: '48px 56px' }}>
          {logo && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} width={en ? 300 : 420} height={en ? 300 : 420} style={{ objectFit: 'contain' }} alt="" />
          )}
          {en ? (
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
              <div style={{ fontSize: en.length > 34 ? 56 : 68, fontWeight: 700, color: '#101935', lineHeight: 1.15 }}>{en}</div>
              {est && <div style={{ fontSize: 30, color: '#5a6280', marginTop: 18 }}>{est}</div>}
              <div style={{ marginTop: 36, fontSize: 28, color: acc, display: 'flex' }}>{host}</div>
            </div>
          ) : !logo ? (
            <div style={{ flex: 1, display: 'flex', fontSize: 64, fontWeight: 700, color: '#101935', justifyContent: 'center' }}>{host}</div>
          ) : null}
        </div>
      </div>
    ),
    { width: 1200, height: 630, headers: { 'Cache-Control': 'public, max-age=3600, s-maxage=86400' } },
  );
}
