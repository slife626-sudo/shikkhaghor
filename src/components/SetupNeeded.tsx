import { PageHead } from '@/components/PageHead';

/** নতুন ফিচারের SQL আপডেট চালানো না হলে — ক্র্যাশের বদলে এই নির্দেশনা */
export function SetupNeeded({ title, file, missing }: { title: string; file: string; missing: string[] }) {
  return (
    <>
      <PageHead title={title} sub="ডেটাবেস আপডেট বাকি" />
      <main className="page">
        <div className="card">
          <h2>ডেটাবেসে নতুন টেবিল এখনো তৈরি হয়নি</h2>
          <p>এই অংশ চালু করতে একবার <b>{file}</b> চালাতে হবে:</p>
          <ol>
            <li>Neon কনসোলে প্রজেক্ট খুলুন → বাম পাশে <b>SQL Editor</b>।</li>
            <li>ওপরে ডান দিকে <b>branch</b> দেখুন — যে ব্রাঞ্চে ওয়েবসাইট চলে (সাধারণত <b>main / production</b>) সেটা বাছুন।</li>
            <li>প্রজেক্টের <b>{file}</b> ফাইলের পুরো লেখা কপি করে পেস্ট করুন → <b>Run</b>।</li>
            <li>এই পাতা রিফ্রেশ করুন।</li>
          </ol>
          <p className="sm mute">যে টেবিলগুলো নেই: {missing.join(', ')}। আগের কোনো ডেটা বদলাবে না, আবার চালালেও ক্ষতি নেই।</p>
        </div>
      </main>
    </>
  );
}
