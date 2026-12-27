import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import { homeFor } from '@/lib/home';
import { login } from './actions';
import { SubmitButton } from '@/components/SubmitButton';

export const metadata = { title: 'লগইন' };

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  // আগে থেকেই লগইন করা থাকলে সরাসরি ড্যাশবোর্ডে
  const session = await getSession();
  if (session && !session.mustChange && !sp.e) redirect(await homeFor(session.uid, session.platform));
  return (
    <main style={{ maxWidth: 420, margin: '0 auto', padding: '64px 20px' }}>
      <div className="card">
        <h1>লগইন</h1>
        {sp.e && <p className="alert bad">{sp.e === 'wait' ? 'অনেকবার ভুল হয়েছে — ১৫ মিনিট পরে আবার চেষ্টা করুন, অথবা অ্যাডমিনকে পাসওয়ার্ড রিসেট করতে বলুন।' : 'মোবাইল/ইমেইল বা পাসওয়ার্ড মেলেনি।'}</p>}
        {sp.suspended && <p className="alert bad">এই প্রতিষ্ঠানের অ্যাকাউন্ট সাময়িকভাবে বন্ধ। প্ল্যাটফর্মের সাথে যোগাযোগ করুন।</p>}
        <form action={login} className="fg" style={{ gridTemplateColumns: '1fr' }}>
          <input type="hidden" name="next" value={sp.next ?? ''} />
          <label>মোবাইল নম্বর বা ইমেইল<input name="id" required autoComplete="username" /></label>
          <label>পাসওয়ার্ড<input name="password" type="password" required autoComplete="current-password" /></label>
          <SubmitButton>লগইন</SubmitButton>
        </form>
        <p className="sm mute" style={{ marginTop: 14 }}>পাসওয়ার্ড ভুলে গেলে আপনার প্রতিষ্ঠানের অ্যাডমিনের সাথে যোগাযোগ করুন।</p>
      </div>
    </main>
  );
}
