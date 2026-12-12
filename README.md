# শিক্ষাঘর — শিক্ষা ব্যবস্থাপনা সিস্টেম (ধাপ ১)

স্কুল, কলেজ, আলিয়া/কওমি মাদ্রাসা ও কোচিংয়ের জন্য মাল্টি-টেন্যান্ট SaaS।
একটা প্ল্যাটফর্মে অনেক প্রতিষ্ঠান, প্রতিটির নিজস্ব অ্যাডমিন প্যানেল আর পাবলিক ওয়েবসাইট।

**স্ট্যাক:** GitHub → Vercel (Next.js 15) → Neon (Postgres, Drizzle ORM) · ছবি → Vercel Blob · PDF → Google Drive (আড়ালে)

---

## এই ধাপে যা আছে

| অংশ | কী কাজ করে |
|---|---|
| প্ল্যাটফর্ম (`/platform`) | সব প্রতিষ্ঠানের তালিকা, নতুন প্রতিষ্ঠান নিবন্ধন (ধরন অনুযায়ী শ্রেণি, বিষয়, ফি নিজে থেকে তৈরি), ট্রায়াল/সক্রিয়/বন্ধ |
| লগইন | মোবাইল নম্বর বা ইমেইল + পাসওয়ার্ড, সাইন করা কুকি সেশন (৭ দিন) |
| ভূমিকা | প্রতিষ্ঠান অ্যাডমিন, শিক্ষক, হিসাবরক্ষক — একজন মানুষ একাধিক প্রতিষ্ঠানের সদস্য হতে পারেন |
| ড্যাশবোর্ড | শিক্ষার্থী, আজকের উপস্থিতি, মাসের আদায়, মোট বকেয়া, সাম্প্রতিক রসিদ, নোটিশ |
| শিক্ষার্থী | তালিকা ও খোঁজ, নতুন ভর্তি (রোল ও আইডি নিজে থেকে, ভাইবোন একই অভিভাবকে), ছবি, প্রোফাইল, ফি লেজার |
| ফি | ভর্তির সময় ভর্তি ফি + চলতি মাসের বেতন, মাসিক বেতনের ইনভয়েস একসাথে, টাকা আদায় (ট্রানজ্যাকশনে), প্রিন্টযোগ্য মানি রসিদ, বকেয়া তালিকা |
| নোটিশ | নোটিশ + PDF সংযুক্তি, ওয়েবসাইটে প্রকাশ |
| ওয়েবসাইট | `/<slug>` — প্রতিষ্ঠানের হোমপেজ, নোটিশ বোর্ড, নিজস্ব PDF ভিউয়ার; সেটিংস থেকে লোগো, লেখা, রং |

ডেটাবেস স্কিমায় হাজিরা, পরীক্ষা, নম্বর, অভিভাবকের পেমেন্ট রিপোর্ট, আয়-ব্যয় আর অনলাইন ভর্তির টেবিলও আছে — এগুলোর স্ক্রিন পরের ধাপে।

---

## ফাইল কোথায় থাকে

```
ছবি (লোগো, শিক্ষার্থীর ছবি)
  ব্রাউজার ──(৮০০px WebP-তে ছোট করে)──► Vercel Blob   ← সরাসরি, ফাংশনের ভেতর দিয়ে নয়
                                          └► ডেটাবেসের files টেবিলে রেকর্ড

PDF (নোটিশ, রুটিন, সিলেবাস)
  ব্রাউজার ──► /api/drive/session ──► Google থেকে এককালীন আপলোড URL
  ব্রাউজার ──(সরাসরি PUT, অগ্রগতি % সহ)──► Google Drive/Shikkhaghor Files/<slug>/
  (সরাসরি না গেলে ৪ MB পর্যন্ত ফাইল /api/drive/upload দিয়ে সার্ভারের মাধ্যমে)

দেখানো
  দর্শক ──► /<slug>/docs/<id>  (প্রতিষ্ঠানের হেডার-ফুটার + pdf.js ভিউয়ার)
               └► /f/<id>  ──সার্ভার স্ট্রিম করে──► Google Drive API
```

দর্শক কখনো `drive.google.com`, Google-এর প্রিভিউ পাতা বা শেয়ার লিংক দেখেন না। ঠিকানা থাকে আপনার ডোমেইনের।
Drive-এ ফাইলগুলো কারও সাথে শেয়ার করা থাকে না, আর অ্যাপ `drive.file` অনুমতি নেয় — অর্থাৎ শুধু নিজের তৈরি ফাইল দেখতে পায়, Google অ্যাকাউন্টের বাকি ফাইল নয়।

**কেন এভাবে:** Vercel ফাংশনে রিকোয়েস্ট ও রেসপন্স বডির সীমা ৪.৫ MB। তাই আপলোড সরাসরি স্টোরেজে যায়, আর PDF দেখানো হয় স্ট্রিম করে (স্ট্রিমিং রেসপন্সে এই সীমা নেই)। পাবলিক PDF Vercel CDN-এ ক্যাশ হয় (`s-maxage=86400`), তাই একই নোটিশ বারবার Drive থেকে আনতে হয় না।

---

## সেটআপ — ধাপে ধাপে

### ১. GitHub
```bash
git init && git add . && git commit -m "শিক্ষাঘর ধাপ ১"
git branch -M main
git remote add origin https://github.com/<আপনার-নাম>/shikkhaghor.git
git push -u origin main
```

### ২. Vercel-এ প্রজেক্ট
1. vercel.com → **Add New → Project** → GitHub রিপো বেছে **Import**।
2. Framework: Next.js (নিজে থেকেই ধরবে)। এখনই Deploy না করে আগে নিচের ধাপগুলো সেরে নিন — নইলে প্রথম ডিপ্লয় env না পেয়ে ব্যর্থ হবে।

### ৩. Neon (ডেটাবেস)
1. Vercel প্রজেক্ট → **Storage → Create Database → Neon** (Marketplace)। রিজিয়ন: **Singapore (ap-southeast-1)** — বাংলাদেশ থেকে সবচেয়ে কাছে।
2. প্রজেক্টে Connect করলে `DATABASE_URL` আর `DATABASE_URL_UNPOOLED` নিজে থেকে বসে যায়।
3. Vercel প্রজেক্ট → Settings → Functions → Region-ও **Singapore (sin1)** করুন, যাতে ফাংশন আর ডেটাবেস কাছাকাছি থাকে।

### ৪. Vercel Blob (ছবি)
Storage → **Create → Blob** → প্রজেক্টে Connect। `BLOB_READ_WRITE_TOKEN` নিজে থেকে বসবে।

### ৫. Google Drive (PDF)
একবারই করতে হবে, প্ল্যাটফর্মের একটা Google অ্যাকাউন্ট দিয়ে (সাধারণ Gmail হলেও চলবে):

1. **console.cloud.google.com** → নতুন প্রজেক্ট (যেমন `shikkhaghor`)।
2. **APIs & Services → Library → Google Drive API → Enable**।
3. **Google Auth Platform → Branding**: অ্যাপের নাম, সাপোর্ট ইমেইল, ডেভেলপার ইমেইল পূরণ করুন।
   **Audience**: User type *External* → **Publish app** (In production)।
   > ⚠️ "Testing" অবস্থায় রাখলে refresh token ৭ দিন পর মেয়াদ হারায়, তখন PDF আপলোড/দেখানো বন্ধ হয়ে যাবে। `drive.file` non-sensitive scope, তাই প্রোডাকশনে নিতে Google-এর বড় যাচাই লাগে না।
4. **Data Access → Add scope** → `https://www.googleapis.com/auth/drive.file`।
5. **Clients → Create client → Web application**।
   Authorized redirect URI: `https://developers.google.com/oauthplayground`
   → Client ID আর Client Secret কপি করুন।
6. **developers.google.com/oauthplayground** খুলুন →
   ডানদিকের ⚙️ → *Use your own OAuth credentials* টিক দিয়ে Client ID/Secret বসান →
   বাম পাশে scope ঘরে লিখুন `https://www.googleapis.com/auth/drive.file` → **Authorize APIs** →
   প্ল্যাটফর্মের Google অ্যাকাউন্টে লগইন করে অনুমতি দিন → **Exchange authorization code for tokens** →
   **Refresh token** কপি করুন।
7. প্রথম PDF আপলোডের সময় অ্যাপ নিজেই ওই অ্যাকাউন্টের Drive-এ `Shikkhaghor Files` ফোল্ডার আর প্রতিটি প্রতিষ্ঠানের সাব-ফোল্ডার বানাবে। ফোল্ডারগুলো হাতে সরাবেন বা মুছবেন না।

### ৬. Environment Variables
Vercel → Settings → Environment Variables-এ বসান (Neon ও Blob-এরগুলো আগেই বসে গেছে):

| নাম | মান |
|---|---|
| `AUTH_SECRET` | লম্বা এলোমেলো স্ট্রিং — `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"` |
| `GOOGLE_CLIENT_ID` | ধাপ ৫.৫ |
| `GOOGLE_CLIENT_SECRET` | ধাপ ৫.৫ |
| `GOOGLE_REFRESH_TOKEN` | ধাপ ৫.৬ |
| `APP_URL` | যেমন `https://shikkhaghor.vercel.app` (পরে নিজের ডোমেইন) |

### ৭. ডেটাবেস টেবিল তৈরি ও প্রথম ডেটা (নিজের কম্পিউটারে, একবার)
```bash
npm install
npx vercel link            # Vercel প্রজেক্টের সাথে যুক্ত
npx vercel env pull .env.local
# .env.local-এ এ দুটো যোগ করুন:
#   SEED_ADMIN_PHONE=01XXXXXXXXX
#   SEED_ADMIN_PASSWORD=<কমপক্ষে ৮ অক্ষর>
npm run db:push            # স্কিমা থেকে Neon-এ টেবিল তৈরি
npm run db:seed            # প্ল্যাটফর্ম অ্যাডমিন + ডেমো স্কুল
npm run dev                # http://localhost:3000
```

### ৮. Deploy
GitHub-এ push করলেই Vercel নিজে থেকে ডিপ্লয় করবে। প্রতিটি pull request-এর জন্য আলাদা Preview লিংকও পাবেন।

লগইন: `/login` → প্ল্যাটফর্ম অ্যাডমিনের মোবাইল ও পাসওয়ার্ড → `/platform` → ডেমো স্কুলে "প্রবেশ"।

---

## বিনামূল্যের সীমা (ডিসেম্বর ২০২৬-এ যাচাই করা)

| সেবা | ফ্রি প্ল্যানে |
|---|---|
| Neon | প্রতি প্রজেক্টে ১ GB স্টোরেজ, মাসে ১০০ CU-ঘণ্টা কম্পিউট; ৫ মিনিট অলস থাকলে ঘুমিয়ে পড়ে (প্রথম রিকোয়েস্টে একটু দেরি) |
| Vercel Blob (Hobby) | ১ GB স্টোরেজ, মাসে ১০ GB ডেটা ট্রান্সফার, ২,০০০ আপলোড-অপারেশন — এর বেশি হলে Pro লাগবে |
| Google Drive | অ্যাকাউন্টের নিজের স্টোরেজ (সাধারণ Gmail-এ ১৫ GB, Google One দিয়ে বাড়ানো যায়) |

ছবি আপলোডের আগেই ৮০০px WebP-তে ছোট করা হয়, তাই একটা ছবি সাধারণত ৫০–১২০ KB। হাজারখানেক শিক্ষার্থীর ছবিও ১ GB-র অনেক নিচে থাকবে।
বাণিজ্যিকভাবে চালাতে গেলে Vercel-এর Hobby প্ল্যান ব্যক্তিগত/অবাণিজ্যিক কাজের জন্য — বিক্রি শুরু করলে Pro-তে যেতে হবে।

---

## নিরাপত্তার নিয়ম (কোড লেখার সময় মেনে চলুন)

- প্রতিটি অ্যাডমিন পেজ ও সার্ভার অ্যাকশনের শুরুতে `requireMember(slug, [...roles])`।
- প্রতিটি কোয়েরিতে `institutionId` দিয়ে ফিল্টার — অন্য প্রতিষ্ঠানের আইডি ফর্মে বসিয়ে দিলেও যেন কাজ না করে (যেমন শাখা, ফাইল, ইনভয়েস যাচাই করা হয়েছে)।
- টাকার কাজ `withTx` ট্রানজ্যাকশনে, রসিদ নম্বর `counters` টেবিল থেকে (একসাথে দুজন আদায় করলেও নম্বর আলাদা)।
- পাসওয়ার্ড bcrypt-এ হ্যাশ; সেশন কুকি httpOnly।

---

## ফোল্ডার গঠন

```
src/
  app/
    login/                  লগইন পেজ ও অ্যাকশন
    platform/               প্ল্যাটফর্ম মালিকের প্যানেল
    [slug]/page.tsx         প্রতিষ্ঠানের পাবলিক ওয়েবসাইট
    [slug]/docs/[id]/       নিজস্ব PDF ভিউয়ার পাতা
    [slug]/admin/           অ্যাডমিন প্যানেল (ড্যাশবোর্ড, শিক্ষার্থী, ফি, নোটিশ, সেটিংস, রসিদ)
    api/blob/               ছবি আপলোডের টোকেন
    api/drive/session/      Drive-এ সরাসরি আপলোডের URL
    api/drive/upload/       ছোট PDF-এর বিকল্প আপলোড
    f/[id]/                 সব ফাইল এই ঠিকানায় (Drive থেকে স্ট্রিম)
  components/               ImageUpload, PdfUpload, PdfViewer, PayForm …
  db/schema.ts              পুরো ডেটাবেস স্কিমা
  db/seed.ts                প্রথম ডেটা
  lib/                      auth, tenant, fees, drive, grading, format, terms
```

## পরের ধাপ

1. শ্রেণি/শাখা/বিষয় সম্পাদনা ও শিক্ষক যুক্ত করার স্ক্রিন
2. হাজিরা (শিক্ষকের মোবাইল থেকে), অনুপস্থিতির SMS
3. পরীক্ষা, নম্বর এন্ট্রি, টেবুলেশন, রিপোর্ট কার্ড (গ্রেডিং লজিক `lib/grading.ts`-এ তৈরি আছে)
4. অভিভাবক পোর্টাল (মোবাইল নম্বরে লগইন), বিকাশ/নগদ TrxID রিপোর্ট ও যাচাই
5. অনলাইন ভর্তি ফর্ম, আয়-ব্যয়
6. সাবডোমেইন (`school.shikkhaghor.com`) ও নিজস্ব ডোমেইন
7. স্কিমা স্থির হলে `db:push`-এর বদলে `db:generate` + `db:migrate`
