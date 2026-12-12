'use client';
import { useFormStatus } from 'react-dom';

/** সাবমিট চাপার পর কাজ শেষ না হওয়া পর্যন্ত "অপেক্ষা করুন…" দেখায় আর দুবার চাপা আটকায় */
export function SubmitButton({ children, pendingText = 'অপেক্ষা করুন…', className = 'btn p' }: {
  children: React.ReactNode; pendingText?: string; className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button className={className} disabled={pending} aria-busy={pending}>
      {pending ? pendingText : children}
    </button>
  );
}
