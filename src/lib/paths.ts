/**
 * এক-প্রতিষ্ঠান মোড: DEFAULT_INSTITUTION=<slug> দিলে সেই প্রতিষ্ঠান সাইটের মূল ঠিকানায় চলে —
 *   /            → ওয়েবসাইট       (ভেতরে /<slug>)
 *   /admin/...   → অ্যাডমিন প্যানেল (ভেতরে /<slug>/admin/...)
 *   /docs/...    → PDF ভিউয়ার
 * অন্য প্রতিষ্ঠানগুলো আগের মতো /<slug>/... ঠিকানায় চলে।
 * পরে সাবডোমেইন (tuyuruljannah.shikkhaghor.com) চালু করলে এই ফাংশনটাই বদলাতে হবে।
 */
export const DEFAULT_SLUG = (process.env.DEFAULT_INSTITUTION || 'tuyuruljannah').trim();

/** প্রতিষ্ঠানের লিংকের শুরুর অংশ: মূল প্রতিষ্ঠানের জন্য '', অন্যদের জন্য '/<slug>' */
export const instBase = (slug: string) => (DEFAULT_SLUG && slug === DEFAULT_SLUG ? '' : `/${slug}`);
