import { z } from 'zod';
import { createUploadSession, institutionFolder } from '@/lib/drive';
import { memberOrNull } from '@/lib/tenant';

export const runtime = 'nodejs';

const MAX = 50 * 1024 * 1024; // ৫০ MB

/** ব্রাউজারকে Google Drive-এ সরাসরি PDF পাঠানোর একটা এককালীন URL দেয় */
export async function POST(req: Request) {
  const p = z.object({
    slug: z.string(),
    name: z.string().min(1).max(200),
    size: z.number().int().positive().max(MAX),
    mime: z.literal('application/pdf'),
  }).safeParse(await req.json().catch(() => null));
  if (!p.success) return Response.json({ error: 'শুধু ৫০ MB পর্যন্ত PDF আপলোড করা যাবে' }, { status: 400 });

  const ctx = await memberOrNull(p.data.slug);
  if (!ctx) return Response.json({ error: 'অনুমতি নেই' }, { status: 403 });

  try {
    const folderId = await institutionFolder(ctx.inst);
    const origin = req.headers.get('origin') ?? process.env.APP_URL ?? new URL(req.url).origin;
    const uploadUrl = await createUploadSession({ ...p.data, folderId, origin });
    return Response.json({ uploadUrl });
  } catch (e) {
    console.error(e);
    return Response.json({ error: 'Drive-এর সাথে যোগাযোগ হয়নি' }, { status: 502 });
  }
}
