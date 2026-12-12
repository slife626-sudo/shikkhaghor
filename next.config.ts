import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  images: {
    // Vercel Blob-এর public URL থেকে ছবি দেখানোর অনুমতি
    remotePatterns: [{ protocol: 'https', hostname: '*.public.blob.vercel-storage.com' }],
  },
  experimental: {
    serverActions: { bodySizeLimit: '2mb' },
  },
};

export default nextConfig;
