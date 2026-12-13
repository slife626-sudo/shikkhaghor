'use client';
import type { ComponentProps } from 'react';

/**
 * বদলালেই ফর্ম জমা হয় — শ্রেণি বাছাইয়ের পর "দেখুন" চাপতে ভুলে গেলেও সঠিক শ্রেণির তথ্য আসে।
 * autoComplete="off": রিলোডের পর ব্রাউজার যেন আগের বাছাই ফিরিয়ে এনে পাতার তথ্যের সাথে গরমিল না করে।
 */
export function AutoSubmitSelect(props: ComponentProps<'select'>) {
  return (
    <select
      autoComplete="off"
      {...props}
      key={String(props.defaultValue ?? '')}
      onChange={(e) => {
        props.onChange?.(e);
        e.currentTarget.form?.requestSubmit();
      }}
    />
  );
}
