/** Escena ilustrada del simulador, separada en fondo, persona y objeto en movimiento. */
const TREES = [14, 46, 78, 236, 270, 306];

export function Scene({ blur, light, trail, copies }: { blur: number; light: number; trail: number; copies: number }) {
  return (
    <>
      <defs>
        <filter id="sim-blur" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation={blur} />
        </filter>
        <linearGradient id="sim-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3d6db5" />
          <stop offset="1" stopColor="#f3d9b1" />
        </linearGradient>
        <linearGradient id="sim-ground" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7a9a52" />
          <stop offset="1" stopColor="#35512b" />
        </linearGradient>
        <radialGradient id="sim-leaf" cx=".35" cy=".3" r=".8">
          <stop offset="0" stopColor="#7fb05a" />
          <stop offset="1" stopColor="#1f4527" />
        </radialGradient>
        <radialGradient id="sim-skin" cx=".35" cy=".35" r=".75">
          <stop offset="0" stopColor="#e8b48c" />
          <stop offset="1" stopColor="#9a5f42" />
        </radialGradient>
        <linearGradient id="sim-shirt" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#c0578a" />
          <stop offset="1" stopColor="#5c2547" />
        </linearGradient>
        <radialGradient id="sim-ball" cx=".35" cy=".3" r=".75">
          <stop offset="0" stopColor="#ffe0a0" />
          <stop offset=".55" stopColor="#f29a2e" />
          <stop offset="1" stopColor="#9c4d10" />
        </radialGradient>
      </defs>
      <g style={{ filter: `brightness(${light})` }}>
        <g filter="url(#sim-blur)">
          <rect x="-20" y="-20" width="360" height="135" fill="url(#sim-sky)" />
          <path d="M-20 100 L40 62 L90 96 L150 55 L215 98 L268 68 L340 100 V115 H-20Z" fill="#6d7f9c" />
          <rect x="-20" y="104" width="360" height="100" fill="url(#sim-ground)" />
          <path d="M120 200 C150 150 140 130 165 105 L178 105 C170 135 200 160 230 200Z" fill="#c8b48a" />
          {TREES.map((x, n) => (
            <g key={x} transform={`translate(${x} ${n % 2 ? 4 : -4})`}>
              <path d="M-3 112 L-2 82 L2 82 L3 112Z" fill="#4a3526" />
              <circle cy="70" r="19" fill="url(#sim-leaf)" />
              <circle cx="-12" cy="80" r="12" fill="url(#sim-leaf)" />
              <circle cx="12" cy="79" r="13" fill="url(#sim-leaf)" />
            </g>
          ))}
          {[34, 98, 196, 232, 290].map((x, n) => (
            <circle key={x} cx={x} cy={16 + (n % 3) * 11} r="3" fill="#fff6d8" />
          ))}
        </g>
        <path d="M112 180 C114 126 128 100 146 96 L164 96 C184 100 196 128 198 180Z" fill="url(#sim-shirt)" />
        <path d="M148 84 h14 v16 q-7 6 -14 0Z" fill="url(#sim-skin)" />
        <ellipse cx="155" cy="68" rx="17" ry="21" fill="url(#sim-skin)" />
        <path d="M137 68 C132 40 178 38 173 70 C170 56 166 55 160 52 C154 60 142 58 137 68Z" fill="#2d1c16" />
        <path d="M148 68h4M160 68h4M150 79q6 4 11 0" stroke="#3a2018" strokeWidth="1.4" fill="none" strokeLinecap="round" />
        <path d="M128 130 q-8 24 6 44 M182 130 q10 22 -4 44" stroke="#8c3f6b" strokeWidth="9" fill="none" strokeLinecap="round" />
        <ellipse cx={252 - trail / 2} cy="166" rx={15 + trail / 2} ry="3" fill="#000" opacity=".25" />
        {Array.from({ length: copies }, (_, n) => (
          <circle
            key={n}
            cx={252 - (trail * n) / Math.max(1, copies - 1)}
            cy="140"
            r="15"
            fill="url(#sim-ball)"
            opacity={copies === 1 ? 1 : 0.6 - n * 0.06}
          />
        ))}
      </g>
    </>
  );
}
