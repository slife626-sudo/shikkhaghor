import { institutionFolder, uploadSmall } from '@/lib/drive';
import { memberOrNull } from '@/lib/tenant';

export const runtime = 'nodejs';

/**
 * বিকল্প পথ: সরাসরি Google-এ আপলোড কোনো কারণে আটকে গেলে (যেমন CORS),
 * ৪ MB পর্যন্ত PDF সার্ভারের মাধ্যমে পাঠানো হয়। (Vercel ফাংশনে রিকোয়েস্ট বডির সীমা ৪.৫ MB)
 */
export async function POST(req: Request) {
  const fd = await req.formData();
  const slug = String(fd.get('slug') ?? '');
  const file = fd.get('file');
  if (!(file instanceof File) || file.type !== 'application/pdf' || file.size > 4 * 1024 * 1024) {
    return Response.json({ error: 'শুধু ৪ MB পর্যন্ত PDF এই পথে পাঠানো যায়' }, { status: 400 });
  }
  const ctx = await memberOrNull(slug);
  if (!ctx) return Response.json({ error: 'অনুমতি নেই' }, { status: 403 });
  try {
    const folderId = await institutionFolder(ctx.inst);
    const meta = await uploadSmall({ name: file.name, mime: file.type, data: await file.arrayBuffer(), folderId });
    return Response.json(meta);
  } catch (e) {
    console.error(e);
    return Response.json({ error: 'Drive-এ আপলোড হয়নি' }, { status: 502 });
  }
}
