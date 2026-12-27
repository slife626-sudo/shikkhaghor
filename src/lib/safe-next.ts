/**
 * লগইন বা সেভের পর শুধু নিজের সাইটের ভেতরের পথে পাঠানোর যাচাই।
 * ব্রাউজার "\" কে "/" ধরে আর ট্যাব/নতুন লাইন বাদ দেয় — তাই "/\evil.com" বা "/<tab>/evil.com"-ও বাইরের সাইট।
 * scripts/test-safe-next.ts
 */
export const isLocalPath = (s: string) => /^\/(?!\/)[^\\\s\u0000-\u001f\u007f]*$/.test(s);
