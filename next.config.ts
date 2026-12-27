import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  images: {
    // Vercel Blob-এর public URL থেকে ছবি দেখানোর অনুমতি
    remotePatterns: [{ protocol: 'https', hostname: '*.public.blob.vercel-storage.com' }],
  },
  // public/fonts-এর ফাইল কখনো বদলায় না (বদলালে নাম বদলায়) — ব্রাউজারে এক বছর জমা থাকুক
  headers: async () => [{ source: '/fonts/:file*', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] }],
  // হোম স্ক্রিনের আইকন এই ফাইলটা সার্ভারে পড়ে
  outputFileTracingIncludes: { '/api/pwa/[slug]/icon': ['./src/fonts/*.woff'] },
  experimental: {
    serverActions: { bodySizeLimit: '2mb' },
  },
};

export default nextConfig;
