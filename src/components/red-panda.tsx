type Pose = 'rest' | 'walk' | 'dance' | 'cheer' | 'lost';

/**
 * The trail companion. Drawn in the Field Atlas ink-and-paper language rather
 * than as a glossy mascot: rust fur, cream markings, a dark ringed tail, and a
 * single ink outline weight.
 */
export function RedPanda({
  pose = 'rest',
  className = '',
  label,
}: {
  pose?: Pose;
  className?: string;
  label?: string;
}) {
  return (
    <svg
      viewBox="0 0 64 64"
      className={`panda panda--${pose} ${className}`}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      fill="none"
    >
      <g className="panda-tail">
        <path d="M43 42 C56 45 61 32 52 26" stroke="#2E2925" strokeWidth="11.5" strokeLinecap="round" />
        <path d="M43 42 C56 45 61 32 52 26" stroke="#F2E3CB" strokeWidth="8.5" strokeLinecap="round" />
        <path
          d="M43 42 C56 45 61 32 52 26"
          stroke="#B85E3B"
          strokeWidth="8.5"
          strokeLinecap="round"
          strokeDasharray="4.2 4.6"
        />
      </g>

      <g className="panda-leg panda-leg-left">
        <path d="M24.5 46.5 L24.5 54.5 C24.5 56.6 26.4 58 28.6 58 L31 58 L31 46.5 Z" fill="#2E2925" />
      </g>
      <g className="panda-leg panda-leg-right">
        <path d="M33 46.5 L33 58 L35.4 58 C37.6 58 39.5 56.6 39.5 54.5 L39.5 46.5 Z" fill="#2E2925" />
      </g>

      <g className="panda-arm panda-arm-left">
        <path d="M22 35 C18 38 17 43 20 45.6" stroke="#2E2925" strokeWidth="5" strokeLinecap="round" />
      </g>
      <g className="panda-arm panda-arm-right">
        <path d="M42 35 C46 38 47 43 44 45.6" stroke="#2E2925" strokeWidth="5" strokeLinecap="round" />
      </g>

      <g className="panda-body">
        <path
          d="M32 30.5 C41 30.5 45 37.8 44 45.8 C43 52.6 21 52.6 20 45.8 C19 37.8 23 30.5 32 30.5 Z"
          fill="#B85E3B"
          stroke="#2E2925"
          strokeWidth="1.6"
        />
        <path
          d="M32 37.5 C37 37.5 39.5 41.6 38.5 47.2 C37.5 51.4 26.5 51.4 25.5 47.2 C24.5 41.6 27 37.5 32 37.5 Z"
          fill="#F2E3CB"
          opacity=".95"
        />
      </g>

      <g className="panda-head">
        <g className="panda-ear panda-ear-left">
          <circle cx="23.5" cy="11.5" r="6.4" fill="#B85E3B" stroke="#2E2925" strokeWidth="1.6" />
          <circle cx="23.5" cy="11.5" r="3" fill="#F2E3CB" />
        </g>
        <g className="panda-ear panda-ear-right">
          <circle cx="40.5" cy="11.5" r="6.4" fill="#B85E3B" stroke="#2E2925" strokeWidth="1.6" />
          <circle cx="40.5" cy="11.5" r="3" fill="#F2E3CB" />
        </g>

        <circle cx="32" cy="20.5" r="12.6" fill="#B85E3B" stroke="#2E2925" strokeWidth="1.6" />
        <path
          d="M32 13.8 C37.6 13.8 41.8 17.2 42.2 21.6 C42.6 24.8 39.8 27.4 36 27.4 L28 27.4 C24.2 27.4 21.4 24.8 21.8 21.6 C22.2 17.2 26.4 13.8 32 13.8 Z"
          fill="#F7EAD6"
        />
        <path d="M26.6 19.2 C25.8 22 24.8 24.4 23.6 26.6" stroke="#B85E3B" strokeWidth="3" strokeLinecap="round" />
        <path d="M37.4 19.2 C38.2 22 39.2 24.4 40.4 26.6" stroke="#B85E3B" strokeWidth="3" strokeLinecap="round" />
        <circle cx="23" cy="23.5" r="1" fill="#B85E3B" opacity=".45" />
        <circle cx="41" cy="23.5" r="1" fill="#B85E3B" opacity=".45" />

        {pose === 'lost' ? (
          <g className="panda-worried">
            <g className="panda-eyes">
              <circle cx="27.3" cy="20.1" r="1.9" fill="#2E2925" />
              <circle cx="36.7" cy="20.1" r="1.9" fill="#2E2925" />
              <circle cx="27.9" cy="19.4" r=".55" fill="#F7EAD6" />
              <circle cx="37.3" cy="19.4" r=".55" fill="#F7EAD6" />
            </g>
            <path d="M24.8 16.5 C26.3 15.6 27.8 15.3 29.2 15.4" stroke="#2E2925" strokeWidth="1.1" strokeLinecap="round" />
            <path d="M34.8 15.4 C36.2 15.3 37.7 15.6 39.2 16.5" stroke="#2E2925" strokeWidth="1.1" strokeLinecap="round" />
            <path d="M30.4 23.6 L33.6 23.6 L32 25.4 Z" fill="#2E2925" />
            <ellipse cx="32" cy="27.7" rx="1.5" ry="1.2" fill="#2E2925" opacity=".82" />
            <path
              className="panda-sweat"
              d="M44.6 12.4 C46.1 14.7 46.9 16.1 46.9 17.3 A2.3 2.3 0 0 1 42.3 17.3 C42.3 16.1 43.1 14.7 44.6 12.4 Z"
              fill="#8FB6C9"
              stroke="#2E2925"
              strokeOpacity=".3"
              strokeWidth=".6"
            />
          </g>
        ) : (
          <g className="panda-face">
            <circle cx="27.3" cy="19.8" r="1.7" fill="#2E2925" />
            <circle cx="36.7" cy="19.8" r="1.7" fill="#2E2925" />
            <path d="M30.4 23.6 L33.6 23.6 L32 25.4 Z" fill="#2E2925" />
            <path d="M32 25.4 C32 26.6 31 27.2 30.2 27" stroke="#2E2925" strokeWidth=".9" strokeLinecap="round" />
            <path d="M32 25.4 C32 26.6 33 27.2 33.8 27" stroke="#2E2925" strokeWidth=".9" strokeLinecap="round" />
          </g>
        )}
      </g>
    </svg>
  );
}
