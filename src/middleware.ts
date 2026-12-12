import { NextResponse, type NextRequest } from 'next/server';

/**
 * এক-প্রতিষ্ঠান মোড (DEFAULT_INSTITUTION সেট থাকলে):
 *   /, /admin/..., /docs/...  →  ভেতরে /<slug>, /<slug>/admin/..., /<slug>/docs/... দেখায় (ঠিকানা বদলায় না)
 *   পুরোনো /<slug>/... লিংক  →  ছোট ঠিকানায় পাঠিয়ে দেয়
 */
export function middleware(req: NextRequest) {
  const slug = process.env.DEFAULT_INSTITUTION;
  if (!slug) return NextResponse.next();
  const { pathname, search } = req.nextUrl;

  if (pathname === '/' || pathname === '/admin' || pathname.startsWith('/admin/') || pathname.startsWith('/docs/')) {
    const url = req.nextUrl.clone();
    url.pathname = pathname === '/' ? `/${slug}` : `/${slug}${pathname}`;
    return NextResponse.rewrite(url);
  }

  // শুধু সাধারণ পাতা খোলার সময় (ফর্ম সাবমিট নয়) পুরোনো ঠিকানা থেকে নতুনটায়
  if (req.method === 'GET' && (pathname === `/${slug}` || pathname.startsWith(`/${slug}/`))) {
    const url = req.nextUrl.clone();
    url.pathname = pathname.slice(slug.length + 1) || '/';
    url.search = search;
    return NextResponse.redirect(url, 308);
  }
  return NextResponse.next();
}

export const config = {
  // স্ট্যাটিক ফাইল, API, ফাইল-রুট আর Next-এর নিজের পথ বাদ
  matcher: ['/((?!_next/|api/|f/|favicon.ico|pdf.worker.min.mjs).*)'],
};
