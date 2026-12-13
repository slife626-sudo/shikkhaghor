import { toSafeHtml } from '@/lib/rich-text';
import './rich-text.css';

/** রিচ টেক্সট (বা পুরোনো সাধারণ লেখা) নিরাপদে দেখানো */
export function RichView({ value, className, style }: { value?: string | null; className?: string; style?: React.CSSProperties }) {
  if (!value) return null;
  return <div className={`rich${className ? ' ' + className : ''}`} style={style} dangerouslySetInnerHTML={{ __html: toSafeHtml(value) }} />;
}
