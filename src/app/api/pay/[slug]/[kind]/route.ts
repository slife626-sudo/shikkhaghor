import { NextResponse } from 'next/server';
import { markClosed, settle } from '@/lib/gateway';
import { siteOrigin } from '@/lib/origin';
import { instBase } from '@/lib/paths';

export const dynamic = 'force-dynamic';

/**
 * SSLCommerz-এর ফেরত-ঠিকানা: success / fail / cancel (ব্রাউজার আসে), ipn (গেটওয়ের সার্ভার থেকে)।
 * ব্রাউজারের পাঠানো "সফল" বিশ্বাস করা হয় না — settle() সার্ভার থেকে যাচাই করে।
 */
async function handle(req: Request, slug: string, kind: string) {
  let f: Record<string, string> = {};
  try {
    const ct = req.headers.get('content-type') ?? '';
    if (req.method === 'POST' && (ct.includes('form') || ct.includes('urlencoded'))) {
      const fd = await req.formData();
      f = Object.fromEntries([...fd.entries()].map(([k, v]) => [k, String(v)]));
    } else {
      f = Object.fromEntries(new URL(req.url).searchParams.entries());
    }
  } catch { /* খালি */ }
  const tranId = (f.tran_id ?? '').slice(0, 60), valId = (f.val_id ?? '').slice(0, 120);
  const portal = async (sid: string | undefined, gw: string) =>
    NextResponse.redirect(`${await siteOrigin()}${instBase(slug)}/portal?${sid ? `c=${sid}&` : ''}gw=${encodeURIComponent(gw)}#fees`, 303);

  if (!tranId) return kind === 'ipn' ? new NextResponse('NO TRAN', { status: 400 }) : portal(undefined, 'fail');
  if (kind === 'success' || kind === 'ipn') {
    const r = await settle(tranId, valId).catch((e: unknown) => ({ ok: false as const, reason: e instanceof Error ? e.message : 'ত্রুটি' }));
    if (kind === 'ipn') return new NextResponse(r.ok ? 'OK' : 'NOT OK', { status: 200 });
    return portal('row' in r && r.row ? r.row.studentId : undefined, r.ok ? 'ok' : 'check');
  }
  if (kind === 'fail' || kind === 'cancel') {
    const row = await markClosed(tranId, kind === 'fail' ? 'failed' : 'cancelled').catch(() => undefined);
    return portal(row?.studentId, kind);
  }
  return new NextResponse('Not found', { status: 404 });
}

type Ctx = { params: Promise<{ slug: string; kind: string }> };
export async function POST(req: Request, { params }: Ctx) { const p = await params; return handle(req, p.slug, p.kind); }
export async function GET(req: Request, { params }: Ctx) { const p = await params; return handle(req, p.slug, p.kind); }
