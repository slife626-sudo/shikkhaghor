/** হিরোর ছবি — মাদ্রাসা (গম্বুজ-মিনার) বা স্কুল ভবন, প্রতিষ্ঠানের রঙে */
export function SiteArt({ kind, acc, dark }: { kind: 'madrasa' | 'school'; acc: string; dark: string }) {
  const trees = (
    <>
      <circle cx="44" cy="296" r="36" fill="#2f8f63" /><rect x="40" y="320" width="9" height="32" fill="#6b4a2f" />
      <circle cx="514" cy="300" r="30" fill="#2f8f63" /><rect x="510" y="320" width="9" height="32" fill="#6b4a2f" />
    </>
  );
  if (kind === 'school') {
    return (
      <svg className="art" viewBox="0 0 560 352" role="img" aria-label="প্রতিষ্ঠানের ভবন">
        <circle cx="462" cy="74" r="36" fill="#e7b75f" opacity=".95" />
        <path d="M0 318 Q140 280 280 300 T560 290 V380 H0Z" fill="#fff" opacity=".1" />
        <rect x="270" y="40" width="4" height="64" fill="#f6f1e4" /><path d="M274 42 H312 V66 H274Z" fill="#e7b75f" />
        <path d="M200 132 L280 96 L360 132Z" fill="#e7b75f" />
        <rect x="96" y="132" width="368" height="196" fill="#f6f1e4" />
        <rect x="96" y="132" width="368" height="12" fill="#e7b75f" opacity=".55" />
        <circle cx="280" cy="166" r="16" fill="#fff" stroke={dark} strokeWidth="3" /><path d="M280 158 V166 H287" stroke={dark} strokeWidth="2.5" fill="none" />
        {[120, 170, 336, 386].flatMap((x) => [190, 250].map((y) => <rect key={`${x}-${y}`} x={x} y={y} width="36" height="38" rx="3" fill={acc} opacity=".85" />))}
        <path d="M252 328 V262 H308 V328Z" fill={dark} /><rect x="278" y="262" width="4" height="66" fill="#f6f1e4" opacity=".5" />
        <rect x="84" y="324" width="392" height="12" fill="#d8cfb8" />
        {trees}
      </svg>
    );
  }
  return (
    <svg className="art" viewBox="0 0 560 352" role="img" aria-label="মাদ্রাসা ভবন">
      <circle cx="455" cy="78" r="38" fill="#e7b75f" opacity=".95" />
      <path d="M0 318 Q140 280 280 300 T560 290 V380 H0Z" fill="#fff" opacity=".1" />
      <rect x="92" y="108" width="26" height="220" fill="#f6f1e4" /><path d="M92 108 L105 70 L118 108Z" fill="#e7b75f" /><rect x="88" y="170" width="34" height="7" fill="#d8cfb8" /><rect x="88" y="240" width="34" height="7" fill="#d8cfb8" />
      <rect x="442" y="108" width="26" height="220" fill="#ece5d3" /><path d="M442 108 L455 70 L468 108Z" fill="#e7b75f" /><rect x="438" y="170" width="34" height="7" fill="#d8cfb8" /><rect x="438" y="240" width="34" height="7" fill="#d8cfb8" />
      <path d="M206 152 Q280 40 354 152Z" fill="#e7b75f" /><rect x="278" y="52" width="4" height="22" fill="#e7b75f" /><circle cx="280" cy="48" r="6" fill="#e7b75f" />
      <rect x="126" y="152" width="308" height="176" fill="#f6f1e4" /><rect x="356" y="152" width="78" height="176" fill="#ece5d3" />
      <rect x="126" y="152" width="308" height="12" fill="#e7b75f" opacity=".55" />
      <path d="M248 328 V258 Q280 222 312 258 V328Z" fill={dark} />
      {[150, 196, 332, 378].map((x) => <path key={x} d={`M${x} 300 V244 Q${x + 16} 224 ${x + 32} 244 V300Z`} fill={acc} opacity=".85" />)}
      <rect x="112" y="324" width="336" height="12" fill="#d8cfb8" />
      {trees}
    </svg>
  );
}

/** হিরোর পেছনের ইসলামিক তারার নকশা (স্কুলে হালকা বিন্দু) */
export function HeroPattern({ kind }: { kind: 'madrasa' | 'school' }) {
  return (
    <svg className="pat" aria-hidden="true">
      <defs>
        <pattern id="ws-pat" width="72" height="72" patternUnits="userSpaceOnUse">
          {kind === 'madrasa'
            ? <path d="M36 4 L45 27 L68 36 L45 45 L36 68 L27 45 L4 36 L27 27Z M36 14 L60 36 L36 58 L12 36Z" fill="none" stroke="#fff" strokeWidth="1.4" />
            : <><circle cx="12" cy="12" r="2" fill="#fff" /><circle cx="48" cy="48" r="2" fill="#fff" /><path d="M0 72 L72 0" stroke="#fff" strokeWidth=".8" /></>}
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#ws-pat)" />
    </svg>
  );
}
