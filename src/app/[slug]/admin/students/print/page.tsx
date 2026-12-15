import { redirect } from 'next/navigation';
import { instBase } from '@/lib/paths';

/** আগের "তালিকা প্রিন্ট" ঠিকানা — এখন শিক্ষার্থী পাতাতেই সব; পুরোনো লিংক সেখানে নিয়ে যায় */
export default async function OldPrint({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) for (const x of [v ?? []].flat()) q.append(k, x);
  redirect(`${instBase(slug)}/admin/students${q.size ? `?${q}` : ''}`);
}
