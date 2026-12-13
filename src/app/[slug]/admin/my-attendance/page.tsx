import { redirect } from 'next/navigation';
import { instBase } from '@/lib/paths';

/** অ্যাডমিন মেনুর "আমার হাজিরা" → মোবাইলের হাজিরা পাতা */
export default async function MyAttendance({ params }: { params: Promise<{ slug: string }> }) {
  redirect(`${instBase((await params).slug)}/checkin`);
}
