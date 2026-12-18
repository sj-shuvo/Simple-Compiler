import React from 'react';

const SAKURA_PETALS = [
  { left: '8%', delay: '0s', duration: '14s', size: 13, opacity: 0.55, drift: '36px' },
  { left: '19%', delay: '-4s', duration: '17s', size: 10, opacity: 0.42, drift: '-24px' },
  { left: '28%', delay: '-9s', duration: '15s', size: 14, opacity: 0.48, drift: '42px' },
  { left: '39%', delay: '-2s', duration: '19s', size: 11, opacity: 0.38, drift: '-30px' },
  { left: '49%', delay: '-7s', duration: '16s', size: 15, opacity: 0.5, drift: '28px' },
  { left: '58%', delay: '-12s', duration: '14s', size: 10, opacity: 0.4, drift: '-18px' },
  { left: '67%', delay: '-3s', duration: '18s', size: 13, opacity: 0.52, drift: '34px' },
  { left: '76%', delay: '-8s', duration: '15s', size: 12, opacity: 0.45, drift: '-28px' },
  { left: '84%', delay: '-1s', duration: '20s', size: 14, opacity: 0.46, drift: '22px' },
  { left: '92%', delay: '-6s', duration: '16s', size: 11, opacity: 0.4, drift: '-32px' },
  { left: '14%', delay: '-11s', duration: '21s', size: 12, opacity: 0.36, drift: '26px' },
  { left: '62%', delay: '-14s', duration: '18s', size: 13, opacity: 0.44, drift: '38px' },
];

export function GlobalThemeAtmosphere({ themeId }) {
  if (themeId === 'retro') {
    return (
      <>
        <div className="chronos-crt-scanlines" aria-hidden="true" />
        <div className="chronos-crt-vignette" aria-hidden="true" />
      </>
    );
  }

  if (themeId === 'sakura') {
    return (
      <div className="chronos-sakura-sky" aria-hidden="true">
        {SAKURA_PETALS.map((p, idx) => (
          <svg
            key={idx}
            viewBox="0 0 24 24"
            width={p.size}
            height={p.size}
            className="chronos-sakura-petal"
            style={{
              left: p.left,
              animationDelay: p.delay,
              animationDuration: p.duration,
              opacity: p.opacity,
              '--petal-drift': p.drift,
            }}
          >
            <path
              d="M12 2c3.8 2.2 7 6.8 6.8 11.4-.1 3.6-2.8 6.9-6.8 8.6-4-1.7-6.7-5-6.8-8.6C5 8.8 8.2 4.2 12 2z"
              fill={idx % 2 === 0 ? '#f48fb1' : '#f9bfd3'}
            />
          </svg>
        ))}
      </div>
    );
  }

  if (themeId === 'art') {
    return (
      <svg className="chronos-art-grain" aria-hidden="true" width="100%" height="100%">
        <filter id="chronos-paper-noise">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.75"
            numOctaves="3"
            stitchTiles="stitch"
          />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="100%" height="100%" filter="url(#chronos-paper-noise)" />
      </svg>
    );
  }

  if (themeId === 'midnight') {
    return <div className="chronos-midnight-aura" aria-hidden="true" />;
  }

  return null;
}

export function PanelThemeAtmosphere({ themeId }) {
  if (themeId === 'sakura') {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 260 200"
        className="chronos-panel-art pointer-events-none absolute bottom-0 right-0 w-64 h-48 z-0 opacity-[0.22]"
      >
        {/* Branch */}
        <path
          d="M258 175 C215 155, 175 132, 128 118 C95 108, 65 92, 34 72"
          stroke="#7d4a5d"
          strokeWidth="3.2"
          strokeLinecap="round"
          fill="none"
        />
        <path
          d="M168 134 C150 105, 138 82, 118 54"
          stroke="#7d4a5d"
          strokeWidth="2.2"
          strokeLinecap="round"
          fill="none"
        />
        <path
          d="M202 150 C206 122, 218 98, 232 76"
          stroke="#7d4a5d"
          strokeWidth="1.8"
          strokeLinecap="round"
          fill="none"
        />
        {/* Blossoms */}
        {[
          { cx: 118, cy: 54, s: 1.0 },
          { cx: 145, cy: 96, s: 0.85 },
          { cx: 48, cy: 78, s: 0.9 },
          { cx: 224, cy: 86, s: 0.95 },
          { cx: 192, cy: 142, s: 1.05 },
          { cx: 88, cy: 108, s: 0.72 },
        ].map((b, i) => (
          <g key={i} transform={`translate(${b.cx} ${b.cy}) scale(${b.s})`}>
            {[0, 72, 144, 216, 288].map((deg) => (
              <path
                key={deg}
                d="M0 -3 C5 -14, 12 -14, 10 -3 C8 2, 3 4, 0 0 Z"
                fill="#ec5f88"
                stroke="#d84a73"
                strokeWidth="0.6"
                transform={`rotate(${deg})`}
              />
            ))}
            <circle cx="0" cy="0" r="3" fill="#fff0f4" />
            <circle cx="0" cy="0" r="1.4" fill="#d84a73" />
          </g>
        ))}
      </svg>
    );
  }

  if (themeId === 'art') {
    return (
      <>
        <div className="chronos-art-dotgrid" aria-hidden="true" />
        <svg
          aria-hidden="true"
          viewBox="0 0 120 90"
          className="pointer-events-none absolute bottom-3 right-4 w-28 h-20 z-0 opacity-[0.26] text-[#1d1b18]"
          fill="none"
        >
          {/* Sketchbook registration crop mark + hand-drawn loop */}
          <path d="M90 16 V36 M80 26 H100" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <circle cx="90" cy="26" r="6" stroke="currentColor" strokeWidth="1.2" strokeDasharray="3 2" />
          <path
            d="M22 68 C34 52, 54 78, 72 58 C82 47, 94 64, 106 54"
            stroke="#d94e34"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <path
            d="M44 74 L52 66 M52 74 L44 66"
            stroke="#26549c"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </svg>
      </>
    );
  }

  if (themeId === 'midnight') {
    return <div className="chronos-midnight-grid" aria-hidden="true" />;
  }

  return null;
}
