import { useId } from 'react';
import type { IslandPalette, IslandTheme } from '@/lib/island-theme';
import { themePalette } from '@/lib/island-theme';

type SceneProps = {
  theme: IslandTheme;
  className?: string;
  stars?: number;
  locked?: boolean;
  clouds?: boolean;
  showStars?: boolean;
  fit?: 'meet' | 'slice';
};

const STAR_PATH =
  'M0 -10 L3 -3.1 10.3 -2.4 4.8 2.3 6.3 9.4 0 5.6 -6.3 9.4 -4.8 2.3 -10.3 -2.4 -3 -3.1 Z';

function Cloud({ x, y, scale = 1, opacity = 0.92 }: { x: number; y: number; scale?: number; opacity?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`} fill="#ffffff" opacity={opacity}>
      <ellipse cx="0" cy="0" rx="44" ry="19" />
      <circle cx="-24" cy="-9" r="17" />
      <circle cx="2" cy="-16" r="23" />
      <circle cx="30" cy="-6" r="15" />
    </g>
  );
}

function RoundTree({
  x,
  y,
  scale = 1,
  palette,
  tone,
}: {
  x: number;
  y: number;
  scale?: number;
  palette: IslandPalette;
  tone: string;
}) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path
        d="M-3 0 L-2 -27 L3 -27 L4 0 Z"
        fill={palette.rockDark}
        stroke={palette.ink}
        strokeOpacity="0.55"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <circle cx="-10" cy="-34" r="14" fill={tone} stroke={palette.ink} strokeOpacity="0.45" strokeWidth="2" />
      <circle cx="7" cy="-40" r="16" fill={tone} stroke={palette.ink} strokeOpacity="0.45" strokeWidth="2" />
      <circle cx="17" cy="-25" r="12" fill={tone} stroke={palette.ink} strokeOpacity="0.45" strokeWidth="2" />
      <circle cx="4" cy="-27" r="11" fill={tone} />
      <circle cx="0" cy="-43" r="4" fill="#ffffff" opacity="0.28" />
    </g>
  );
}

function PineTree({ x, y, scale = 1, palette }: { x: number; y: number; scale?: number; palette: IslandPalette }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <rect x="-2.5" y="-16" width="5" height="16" rx="2" fill={palette.rockDark} />
      <path
        d="M0 -58 L15 -30 L7 -32 L20 -8 L-20 -8 L-7 -32 L-15 -30 Z"
        fill={palette.grassDark}
        stroke={palette.ink}
        strokeOpacity="0.45"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M0 -58 L4 -32 L-4 -32 Z" fill="#ffffff" opacity="0.18" />
    </g>
  );
}

function Cactus({ x, y, scale = 1, palette }: { x: number; y: number; scale?: number; palette: IslandPalette }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path
        d="M-7 0 L-7 -44 C-7 -54 7 -54 7 -44 L7 0 Z M-7 -24 L-18 -24 C-24 -24 -24 -36 -18 -36 C-13 -36 -13 -30 -13 -30 L-7 -30 M7 -18 L17 -18 C23 -18 23 -30 17 -30 C13 -30 12 -25 12 -25 L7 -25"
        fill={palette.accent}
        stroke={palette.ink}
        strokeOpacity="0.55"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M-2 -44 L-2 -8" stroke="#ffffff" strokeOpacity="0.35" strokeWidth="2" strokeLinecap="round" />
    </g>
  );
}

function Palm({ x, y, scale = 1, palette }: { x: number; y: number; scale?: number; palette: IslandPalette }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path
        d="M0 0 C2 -14 -2 -30 -9 -45"
        fill="none"
        stroke={palette.rockDark}
        strokeWidth="5"
        strokeLinecap="round"
      />
      <g fill={palette.accent} stroke={palette.ink} strokeOpacity="0.4" strokeWidth="1.8" strokeLinejoin="round">
        <path d="M-9 -45 C-22 -54 -30 -48 -34 -40 C-24 -42 -16 -40 -9 -38 Z" />
        <path d="M-9 -45 C-6 -58 2 -60 10 -56 C3 -52 -1 -48 -5 -42 Z" />
        <path d="M-9 -45 C8 -52 20 -46 24 -38 C14 -40 6 -38 0 -36 Z" />
        <path d="M-9 -45 C-20 -40 -22 -30 -18 -24 C-13 -30 -9 -34 -4 -37 Z" />
      </g>
      <circle cx="-9" cy="-45" r="3.2" fill={palette.rockDark} />
    </g>
  );
}

function Crystal({
  x,
  y,
  scale = 1,
  palette,
  flip = false,
}: {
  x: number;
  y: number;
  scale?: number;
  palette: IslandPalette;
  flip?: boolean;
}) {
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -scale : scale} ${scale})`}>
      <path
        d="M0 0 L-11 -24 L-4 -58 L7 -40 L13 -18 Z"
        fill={palette.accent}
        stroke={palette.ink}
        strokeOpacity="0.5"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M-4 -58 L7 -40 L1 -18 L-6 -30 Z" fill="#ffffff" opacity="0.34" />
      <path d="M-24 0 L-30 -14 L-24 -34 L-16 -22 L-16 0 Z" fill={palette.accent} stroke={palette.ink} strokeOpacity="0.4" strokeWidth="2" />
      <path d="M20 0 L24 -18 L32 -24 L30 -6 L30 0 Z" fill={palette.accent} stroke={palette.ink} strokeOpacity="0.4" strokeWidth="2" />
    </g>
  );
}

function Mushroom({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <rect x="-3" y="-9" width="6" height="10" rx="2.5" fill="#f3ead9" />
      <path d="M-12 -9 C-12 -19 12 -19 12 -9 Z" fill="#e07a5f" />
      <circle cx="-5" cy="-13" r="2" fill="#fff7ef" />
      <circle cx="4" cy="-12" r="1.6" fill="#fff7ef" />
    </g>
  );
}

function LilyPad({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path d="M-14 0 A14 7 0 1 1 14 0 L0 0 Z" fill="#7fb069" opacity="0.9" />
      <circle cx="6" cy="-2" r="2.4" fill="#f4a6c0" />
    </g>
  );
}

function Decorations({ theme, palette }: { theme: IslandTheme; palette: IslandPalette }) {
  switch (theme) {
    case 'desert':
      return (
        <g>
          <ellipse cx="372" cy="220" rx="70" ry="16" fill={palette.grassDark} opacity="0.45" />
          <path d="M160 214 C 230 196 300 208 360 216 C 420 224 470 214 492 206" fill="none" stroke={palette.grassDark} strokeWidth="4" strokeLinecap="round" opacity="0.6" />
          <Cactus x={224} y={216} scale={0.72} palette={palette} />
          <Cactus x={262} y={214} scale={1.12} palette={palette} />
          <Palm x={408} y={218} scale={1.02} palette={palette} />
          <circle cx="320" cy="224" r="4" fill={palette.accent} opacity="0.8" />
          <circle cx="340" cy="228" r="3" fill={palette.accent} opacity="0.7" />
          <circle cx="448" cy="222" r="3.4" fill={palette.accent} opacity="0.7" />
          <path d="M190 222 l10 1 -4 6 -9 -1 Z" fill={palette.rockDark} opacity="0.7" />
          <path d="M356 228 l7 1 -3 5 -7 -1 Z" fill={palette.rockDark} opacity="0.65" />
          <path d="M300 218 l3 -8 M305 218 l-2 -6 M310 218 l4 -7" stroke={palette.grassDark} strokeWidth="2" strokeLinecap="round" opacity="0.7" />
        </g>
      );
    case 'glacier':
      return (
        <g>
          <path d="M190 212 C 250 198 330 206 402 214 C 446 219 474 214 490 205" fill="none" stroke={palette.accent} strokeWidth="4" strokeLinecap="round" opacity="0.6" />
          <Crystal x={252} y={214} scale={1.05} palette={palette} />
          <Crystal x={322} y={216} scale={0.74} palette={palette} flip />
          <Crystal x={418} y={214} scale={0.86} palette={palette} />
          <PineTree x={206} y={216} scale={0.62} palette={palette} />
          <g transform="translate(382 218)">
            <circle cx="0" cy="-20" r="9" fill="#ffffff" stroke={palette.ink} strokeOpacity="0.35" strokeWidth="2" />
            <circle cx="0" cy="-6" r="13" fill="#ffffff" stroke={palette.ink} strokeOpacity="0.35" strokeWidth="2" />
            <circle cx="-3" cy="-22" r="1.4" fill={palette.ink} />
            <circle cx="3" cy="-22" r="1.4" fill={palette.ink} />
            <path d="M-10 -6 l-9 -6 M10 -6 l9 -6" stroke={palette.ink} strokeWidth="2" strokeLinecap="round" />
          </g>
          <circle cx="300" cy="226" r="3" fill="#ffffff" opacity="0.85" />
          <circle cx="444" cy="228" r="2.8" fill="#ffffff" opacity="0.8" />
        </g>
      );
    case 'volcano':
      return (
        <g>
          <path
            d="M232 220 L 306 132 L 334 132 L 414 220 Z"
            fill={palette.rockDark}
            stroke={palette.ink}
            strokeOpacity="0.55"
            strokeWidth="3"
            strokeLinejoin="round"
          />
          <path d="M306 132 L 334 132 L 322 152 Z" fill={palette.accent} />
          <path
            d="M298 146 C 288 166 274 178 258 190 L 268 196 C 288 182 302 168 310 150 Z"
            fill={palette.accent}
            opacity="0.9"
          />
          <path d="M338 150 C 350 168 368 180 388 190 L 378 198 C 356 186 342 170 332 152 Z" fill={palette.accent} opacity="0.85" />
          <g fill="#ffffff" opacity="0.4">
            <circle cx="314" cy="112" r="13" />
            <circle cx="338" cy="94" r="9" />
            <circle cx="300" cy="88" r="7" />
          </g>
          <PineTree x={232} y={222} scale={0.5} palette={palette} />
          <PineTree x={418} y={224} scale={0.42} palette={palette} />
        </g>
      );
    case 'swamp':
      return (
        <g>
          <ellipse cx="352" cy="220" rx="66" ry="16" fill={palette.water} opacity="0.9" />
          <ellipse cx="352" cy="220" rx="66" ry="16" fill="none" stroke={palette.ink} strokeOpacity="0.25" strokeWidth="2" />
          <LilyPad x={330} y={220} scale={0.9} />
          <LilyPad x={378} y={224} scale={0.7} />
          <g>
            <path d="M238 214 C 236 192 226 184 218 182 C 232 178 246 186 250 198 L 250 214 Z" fill={palette.grassDark} />
            <path d="M250 214 C 252 186 264 172 280 168 C 266 184 264 200 264 214 Z" fill={palette.accent} opacity="0.85" />
            <path d="M246 214 L246 170 M246 182 L234 174 M246 190 L258 180" stroke={palette.ink} strokeOpacity="0.5" strokeWidth="3" strokeLinecap="round" />
          </g>
          <Mushroom x={306} y={224} scale={0.9} />
          <circle cx="398" cy="206" r="4" fill="#ffffff" opacity="0.55" />
          <circle cx="410" cy="198" r="2.6" fill="#ffffff" opacity="0.5" />
          <circle cx="280" cy="200" r="3" fill="#ffffff" opacity="0.45" />
        </g>
      );
    case 'crystal':
      return (
        <g>
          <path d="M240 222 C 280 210 352 212 410 220" fill="none" stroke={palette.grassDark} strokeWidth="4" strokeLinecap="round" opacity="0.7" />
          <Crystal x={282} y={220} scale={1.15} palette={palette} />
          <Crystal x={356} y={222} scale={0.85} palette={palette} flip />
          <Crystal x={414} y={220} scale={0.65} palette={palette} />
          <path d="M330 222 C 330 208 344 202 356 202 C 368 202 378 210 378 222 Z" fill={palette.ink} opacity="0.35" />
          <g fill="#ffffff" opacity="0.7">
            <path d="M246 176 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2 Z" />
            <path d="M408 166 l1.5 4 4 1.5 -4 1.5 -1.5 4 -1.5 -4 -4 -1.5 4 -1.5 Z" />
          </g>
        </g>
      );
    case 'autumn':
      return (
        <g>
          <path d="M176 218 C 236 202 306 222 380 214 C 432 208 466 214 486 206" fill="none" stroke="#f6ead7" strokeWidth="9" strokeLinecap="round" opacity="0.8" />
          <RoundTree x={238} y={214} scale={1.18} palette={palette} tone={palette.accent} />
          <RoundTree x={330} y={218} scale={0.86} palette={palette} tone="#d97742" />
          <RoundTree x={418} y={220} scale={0.96} palette={palette} tone="#c96a3d" />
          <circle cx="292" cy="224" r="3.4" fill="#d97742" opacity="0.8" />
          <circle cx="382" cy="226" r="3" fill="#e0a24a" opacity="0.8" />
          <path d="M206 226 l8 2 -3 5 -8 -1 Z" fill={palette.rockDark} opacity="0.7" />
          <g fill="#d97742" opacity="0.85">
            <path d="M454 178 c 5 0 7 4 4 8 c -3 4 -8 2 -8 -2 c 0 -3 1 -6 4 -6 Z" />
            <path d="M220 194 c 4 0 6 3 3 6 c -3 3 -7 1 -7 -2 c 0 -2 1 -4 4 -4 Z" />
          </g>
        </g>
      );
    case 'meadow':
    default:
      return (
        <g>
          <ellipse cx="372" cy="220" rx="58" ry="14" fill={palette.water} opacity="0.9" />
          <ellipse cx="372" cy="220" rx="58" ry="14" fill="none" stroke="#ffffff" strokeOpacity="0.5" strokeWidth="2" />
          <RoundTree x={216} y={218} scale={0.72} palette={palette} tone={palette.grassDark} />
          <RoundTree x={258} y={216} scale={1.2} palette={palette} tone={palette.accent} />
          <RoundTree x={322} y={214} scale={0.82} palette={palette} tone={palette.grassDark} />
          <PineTree x={438} y={218} scale={0.72} palette={palette} />
          <circle cx="206" cy="222" r="3.6" fill="#f4a6c0" />
          <circle cx="222" cy="226" r="3" fill="#ffffff" />
          <circle cx="408" cy="226" r="3.2" fill="#f4a6c0" />
          <circle cx="426" cy="222" r="2.6" fill="#ffffff" />
          <path d="M196 218 C 208 212 220 216 228 220" fill="none" stroke={palette.grassDark} strokeWidth="3" strokeLinecap="round" opacity="0.6" />
          <path d="M184 214 l9 2 -4 6 -8 -1 Z" fill={palette.rock} opacity="0.9" />
          <path d="M452 224 l7 1 -3 5 -7 -1 Z" fill={palette.rock} opacity="0.85" />
        </g>
      );
  }
}

export function IslandScene({ theme, className = '', stars = 0, locked = false, clouds = true, showStars = true, fit = 'meet' }: SceneProps) {
  const palette = themePalette(theme);
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');

  return (
    <svg
      viewBox="0 0 640 420"
      preserveAspectRatio={fit === 'slice' ? 'xMidYMid slice' : 'xMidYMid meet'}
      className={className}
      role="img"
      aria-label={`${palette.label}${locked ? ', locked' : ''}`}
    >
      <defs>
        <linearGradient id={`${uid}-sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={palette.skyFrom} />
          <stop offset="100%" stopColor={palette.skyTo} />
        </linearGradient>
        <linearGradient id={`${uid}-grass`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={palette.grass} />
          <stop offset="100%" stopColor={palette.grassDark} />
        </linearGradient>
        <linearGradient id={`${uid}-rock`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={palette.rock} />
          <stop offset="100%" stopColor={palette.rockDark} />
        </linearGradient>
        <radialGradient id={`${uid}-halo`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={palette.glow} stopOpacity="0.85" />
          <stop offset="100%" stopColor={palette.glow} stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect width="640" height="420" fill={`url(#${uid}-sky)`} />
      <ellipse cx="320" cy="250" rx="300" ry="170" fill={`url(#${uid}-halo)`} />

      {clouds && (
        <g>
          <g className="cloud-drift">
            <Cloud x={104} y={86} scale={1.05} opacity={0.9} />
            <Cloud x={520} y={132} scale={0.7} opacity={0.75} />
          </g>
          <g className="cloud-drift cloud-drift-slow">
            <Cloud x={470} y={58} scale={0.56} opacity={0.6} />
            <Cloud x={166} y={148} scale={0.46} opacity={0.55} />
          </g>
        </g>
      )}

      <g className="island-bob">
        <ellipse cx="320" cy="356" rx="178" ry="16" fill={palette.ink} opacity="0.08" />

        <g opacity="0.95">
          <path
            d="M96 300 l22 -8 15 12 -10 18 -20 3 -13 -15 Z"
            fill={palette.rock}
            stroke={palette.ink}
            strokeOpacity="0.4"
            strokeWidth="3"
            strokeLinejoin="round"
          />
          <path d="M98 300 l18 -6 13 9 -21 4 -14 -4 Z" fill={palette.grass} opacity="0.95" />
          <path
            d="M512 262 l16 -6 11 9 -7 13 -15 2 -10 -11 Z"
            fill={palette.rock}
            stroke={palette.ink}
            strokeOpacity="0.4"
            strokeWidth="3"
            strokeLinejoin="round"
          />
          <path d="M514 262 l13 -4 10 7 -16 3 -9 -4 Z" fill={palette.grass} opacity="0.95" />
        </g>

        <path
          d="M166 224 C214 240 312 245 396 238 C452 233 488 220 494 198 C498 228 486 242 470 252 C462 276 450 284 440 306 C432 330 416 338 408 312 C398 342 380 350 372 318 C362 348 340 352 334 320 C320 338 302 336 296 308 C282 328 264 322 260 298 C244 310 232 298 228 276 C212 286 196 270 192 248 C176 252 166 240 166 224 Z"
          fill={`url(#${uid}-rock)`}
          stroke={palette.ink}
          strokeOpacity="0.55"
          strokeWidth="4"
          strokeLinejoin="round"
        />
        <path d="M210 244 L236 300 L278 254 Z" fill="#ffffff" opacity="0.1" />
        <path d="M320 250 L344 314 L388 246 Z" fill="#000000" opacity="0.08" />
        <path d="M404 242 L418 292 L452 242 Z" fill="#ffffff" opacity="0.08" />

        <path
          d="M148 204 C156 174 216 158 304 156 C402 154 474 170 494 198 C506 216 466 232 396 238 C312 245 210 240 166 224 C150 218 144 211 148 204 Z"
          fill={`url(#${uid}-grass)`}
          stroke={palette.ink}
          strokeOpacity="0.55"
          strokeWidth="4"
          strokeLinejoin="round"
        />
        <path
          d="M166 224 C214 240 312 245 396 238 C452 233 488 220 494 198 C496 208 486 216 468 224 C420 244 320 250 236 242 C196 238 168 230 166 224 Z"
          fill={palette.grassDark}
          opacity="0.45"
        />
        <ellipse cx="320" cy="188" rx="150" ry="30" fill="#ffffff" opacity="0.12" />

        <g transform="translate(320 196) scale(1.06) translate(-320 -196) translate(0 -18)">
          <Decorations theme={theme} palette={palette} />
        </g>

        {locked && (
          <g transform="translate(320 196)">
            <rect x="-30" y="-30" width="60" height="60" rx="20" fill={palette.ink} opacity="0.72" />
            <path
              d="M-9 -2 v-8 a9 9 0 0 1 18 0 v8"
              fill="none"
              stroke="#ffffff"
              strokeWidth="3.5"
              strokeLinecap="round"
            />
            <rect x="-13" y="-2" width="26" height="19" rx="5" fill="#ffffff" />
            <circle cx="0" cy="7" r="2.4" fill={palette.ink} />
          </g>
        )}
      </g>

      {showStars && (
        <g aria-hidden>
          {[0, 1, 2].map((index) => {
            const x = 278 + index * 42;
            const filled = index < stars;
            return (
              <g key={index} transform={`translate(${x} 390)`}>
                <path
                  d={STAR_PATH}
                  fill={filled ? '#f2c14e' : '#ffffff'}
                  stroke={filled ? '#c99a2e' : palette.ink}
                  strokeOpacity={filled ? 0.55 : 0.22}
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
              </g>
            );
          })}
        </g>
      )}
    </svg>
  );
}

export function StarRow({
  value,
  max = 3,
  className = '',
  size = 14,
}: {
  value: number;
  max?: number;
  className?: string;
  size?: number;
}) {
  return (
    <span className={`inline-flex items-center gap-0.5 ${className}`} aria-label={`${value} of ${max} stars`}>
      {Array.from({ length: max }).map((_, index) => {
        const filled = index < value;
        return (
          <svg
            key={index}
            viewBox="-12 -12 24 24"
            width={size}
            height={size}
            aria-hidden
            className={filled ? 'text-[#e0a92e]' : 'text-foreground/20'}
          >
            <path
              d={STAR_PATH}
              fill={filled ? 'currentColor' : 'none'}
              stroke="currentColor"
              strokeWidth="2"
              strokeLinejoin="round"
            />
          </svg>
        );
      })}
    </span>
  );
}

/** A hanging plank bridge that links the sky between two floating islands. */
export function RopeBridge({ className = '' }: { className?: string }) {
  const rungs = Array.from({ length: 7 }, (_, index) => {
    const t = index / 6;
    const y = 12 + t * 96;
    const sway = Math.sin(t * Math.PI) * 4;
    const left = 40 + sway;
    const right = 80 + sway;
    return { y, left, right, tilt: (t - 0.5) * 6 };
  });

  return (
    <svg viewBox="0 0 120 124" className={className} aria-hidden>
      <g className="rope-sway">
        <g fill="none" stroke="#8b6548" strokeWidth="3" strokeLinecap="round" opacity="0.85">
          <path d="M40 4 C 36 44 36 84 40 120" />
          <path d="M80 4 C 84 44 84 84 80 120" />
        </g>
        <g fill="#c39a71" stroke="#6f5138" strokeWidth="1.6">
          {rungs.map((rung, index) => (
            <rect
              key={index}
              x={rung.left}
              y={rung.y - 3}
              width={rung.right - rung.left}
              height="7"
              rx="2.5"
              transform={`rotate(${rung.tilt} 60 ${rung.y})`}
            />
          ))}
        </g>
      </g>
    </svg>
  );
}
