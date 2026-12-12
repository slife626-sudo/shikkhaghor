import { handleUpload, type HandleUploadBody } from '@vercel/blob/client';
import { memberOrNull } from '@/lib/tenant';

/**
 * ছবি আপলোড: ব্রাউজার সরাসরি Vercel Blob-এ ফাইল পাঠায় (ফাংশনের ৪.৫ MB সীমা এড়াতে)।
 * এই রুট শুধু যাচাই করে একটা স্বল্পমেয়াদি আপলোড টোকেন দেয়।
 */
export async function POST(request: Request) {
  const body = (await request.json()) as HandleUploadBody;
  try {
    const json = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        const slug = String(clientPayload ?? '');
        const ctx = await memberOrNull(slug);
        if (!ctx) throw new Error('অনুমতি নেই');
        // প্রতিটি প্রতিষ্ঠানের ছবি তার নিজের ফোল্ডারে
        if (!pathname.startsWith(`${ctx.inst.id}/`)) throw new Error('ভুল ফোল্ডার');
        return {
          allowedContentTypes: ['image/jpeg', 'image/png', 'image/webp'],
          maximumSizeInBytes: 3 * 1024 * 1024,
          addRandomSuffix: true,
        };
      },
      onUploadCompleted: async () => {
        // ডেটাবেসে রেকর্ড রাখা হয় registerBlob সার্ভার অ্যাকশন দিয়ে (localhost-এ এই কলব্যাক আসে না)
      },
    });
    return Response.json(json);
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : 'আপলোড ব্যর্থ' }, { status: 400 });
  }
}
