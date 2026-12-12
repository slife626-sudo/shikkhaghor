import Link from 'next/link';

export default function Home() {
  return (
    <main style={{ maxWidth: 760, margin: '0 auto', padding: '64px 20px' }}>
      <h1 style={{ fontSize: 44 }}>শিক্ষাঘর</h1>
      <p style={{ fontSize: 19 }}>
        স্কুল, মাদ্রাসা, কলেজ ও কোচিংয়ের জন্য এক জায়গায় ভর্তি, হাজিরা, ফি, পরীক্ষা, ফলাফল আর প্রতিষ্ঠানের নিজস্ব ওয়েবসাইট।
      </p>
      <div className="row" style={{ marginTop: 24 }}>
        <Link className="btn p" href="/login">লগইন</Link>
        <Link className="btn" href="/demo-model-school">ডেমো প্রতিষ্ঠানের ওয়েবসাইট</Link>
      </div>
    </main>
  );
}
