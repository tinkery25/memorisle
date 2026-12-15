type Pose = 'rest' | 'walk' | 'dance' | 'cheer' | 'lost';

const INK = '#2E2925';
const FUR = '#C05C30';
const FUR_DARK = '#9C4425';
const CREAM = '#F7EAD6';
const CREAM_DEEP = '#EBD5B2';
const JACKET = '#74563D';
const JACKET_DARK = '#54402D';
const JACKET_LIGHT = '#8A6A4C';
const SHIRT = '#E6D6B4';
const PANTS = '#8B8064';
const PANTS_DARK = '#6F654D';
const BOOT = '#57412F';
const BOOT_LIGHT = '#6C523C';
const PACK = '#5B6B50';
const PACK_DARK = '#44533D';
const BLANKET = '#5D7B80';
const ROPE = '#D9BE95';
const BRASS = '#D9B45F';

/**
 * The trail companion, redrawn as the field explorer from the reference sheet:
 * a battered canvas backpack with a blanket roll, rolled map and rope, brass
 * binoculars, cargo trousers, boots, and a compass held up in one paw.
 *
 * Every pose shares the same body so the trail marker, the walker and the 404
 * scene stay recognisably the same character. The CSS in index.css animates the
 * leg, arm, tail, head and eye groups.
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
  const lost = pose === 'lost';
  const dancing = pose === 'dance' || pose === 'cheer';

  return (
    <svg
      viewBox="0 0 120 150"
      className={`panda panda--${pose} ${className}`}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      fill="none"
    >
      {/* Tail: cream rings over rust, curling behind the left boot. */}
      <g className="panda-tail">
        <path
          d="M75 105 C60 125 39 139 25 130 C15 123 16 109 26 104"
          stroke={INK}
          strokeWidth="23"
          strokeLinecap="round"
        />
        <path
          d="M75 105 C60 125 39 139 25 130 C15 123 16 109 26 104"
          stroke={FUR}
          strokeWidth="18.5"
          strokeLinecap="round"
        />
        <path
          d="M75 105 C60 125 39 139 25 130 C15 123 16 109 26 104"
          stroke={CREAM_DEEP}
          strokeWidth="17.5"
          strokeLinecap="butt"
          strokeDasharray="4 7"
          strokeDashoffset="1"
        />
        <path
          d="M26 104 C18 102 13 108 15 114"
          stroke={FUR_DARK}
          strokeWidth="13"
          strokeLinecap="round"
        />
      </g>

      {/* Backpack sits behind the body: pack, blanket roll, map and rope. */}
      <g className="panda-pack">
        <rect
          x="18"
          y="32"
          width="8"
          height="22"
          rx="4"
          fill={CREAM_DEEP}
          stroke={INK}
          strokeWidth="1.4"
          transform="rotate(-14 22 43)"
        />
        <path
          d="M21 36 C24 39 23 45 22 48"
          stroke="#7D8A5D"
          strokeWidth="1.6"
          strokeLinecap="round"
          transform="rotate(-14 22 43)"
        />
        <path
          d="M29 49 C23 50 20 58 21 71 L22 91 C23 100 30 104 37 100 L43 96 L43 52 C39 46 34 47 29 49 Z"
          fill={PACK}
          stroke={INK}
          strokeWidth="1.8"
        />
        <path
          d="M22 66 C28 69 37 69 43 66 L43 73 C37 76 28 76 22 73 Z"
          fill={PACK_DARK}
        />
        <path
          d="M24 84 L41 84 L41 96 C35 100 29 99 25 95 Z"
          fill={PACK_DARK}
          opacity=".55"
        />
        <rect
          x="28"
          y="87"
          width="8"
          height="6"
          rx="1.5"
          fill={BRASS}
          stroke={INK}
          strokeWidth="1.1"
        />
        <g transform="rotate(-8 34 44)">
          <rect
            x="20"
            y="38"
            width="29"
            height="12"
            rx="6"
            fill={BLANKET}
            stroke={INK}
            strokeWidth="1.6"
          />
          <ellipse cx="21" cy="44" rx="3.4" ry="6" fill="#7D979A" stroke={INK} strokeWidth="1.3" />
          <path d="M30 38 L30 50" stroke={INK} strokeOpacity=".35" strokeWidth="1.1" />
        </g>
        <path
          d="M24 62 C16 68 16 80 22 87 C27 92 32 87 30 82 C28 78 24 80 25 83"
          stroke={INK}
          strokeWidth="4.4"
          strokeLinecap="round"
        />
        <path
          d="M24 62 C16 68 16 80 22 87 C27 92 32 87 30 82 C28 78 24 80 25 83"
          stroke={ROPE}
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        <path
          d="M20 78 C14 84 16 92 21 96 C26 100 31 95 29 91"
          stroke={INK}
          strokeWidth="3.8"
          strokeLinecap="round"
        />
        <path
          d="M20 78 C14 84 16 92 21 96 C26 100 31 95 29 91"
          stroke={ROPE}
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <rect x="18" y="90" width="4" height="9" rx="2" fill="#8C9188" stroke={INK} strokeWidth="1.2" />
        <path
          d="M43 54 C51 55 55 60 57 66"
          stroke={JACKET_DARK}
          strokeWidth="4.5"
          strokeLinecap="round"
        />
        <rect x="51" y="65" width="6" height="4" rx="1.2" fill={BRASS} stroke={INK} strokeWidth="1" />
      </g>

      {/* Legs: cargo trousers and scuffed boots. */}
      <g className="panda-leg panda-leg-left">
        <path d="M48 103 L59 103 L59 131 L46 131 Z" fill={PANTS} stroke={INK} strokeWidth="1.6" />
        <path d="M46 116 L54 116 L54 128 L46 126 Z" fill={PANTS_DARK} opacity=".45" />
        <path d="M47 120 L47 130" stroke={INK} strokeOpacity=".25" strokeWidth="1" />
        <path
          d="M44 130 C41 134 40 139 42 142 C45 146 56 146 59 142 L59 130 Z"
          fill={BOOT}
          stroke={INK}
          strokeWidth="1.7"
        />
        <path d="M42 141 C47 144 55 145 59 142 L59 146 C52 149 44 147 41 144 Z" fill={INK} />
        <path d="M45 134 L56 134 M45 137 L57 137" stroke={BOOT_LIGHT} strokeWidth="1.1" />
      </g>
      <g className="panda-leg panda-leg-right">
        <path d="M62 103 L73 103 L75 131 L62 131 Z" fill={PANTS} stroke={INK} strokeWidth="1.6" />
        <path d="M66 116 L74 116 L74 128 L66 126 Z" fill={PANTS_DARK} opacity=".45" />
        <path d="M73 120 L73 130" stroke={INK} strokeOpacity=".25" strokeWidth="1" />
        <path
          d="M61 130 L61 142 C64 146 75 146 78 142 C80 139 79 134 76 130 Z"
          fill={BOOT}
          stroke={INK}
          strokeWidth="1.7"
        />
        <path d="M61 142 C65 145 73 144 78 141 L79 144 C74 147 66 147 62 145 Z" fill={INK} />
        <path d="M64 134 L75 134 M63 137 L75 137" stroke={BOOT_LIGHT} strokeWidth="1.1" />
      </g>

      {/* Far paw, folded at the chest. */}
      <g className="panda-arm panda-arm-left">
        <path
          d="M45 66 C39 72 40 80 47 85 L55 80 C51 76 51 71 54 68 Z"
          fill={JACKET}
          stroke={INK}
          strokeWidth="1.8"
        />
        <path d="M47 79 C49 77 51 77 53 79" stroke={JACKET_DARK} strokeWidth="1.2" strokeLinecap="round" />
        <circle cx="54" cy="82" r="5.2" fill={FUR} stroke={INK} strokeWidth="1.6" />
        <path d="M52 82 L52 85 M56 82 L56 85" stroke={INK} strokeWidth="1" strokeLinecap="round" />
      </g>

      {/* Jacket torso, shirt, belt and collar. */}
      <g className="panda-body">
        <path
          d="M44 64 C49 59 71 59 76 64 C79 70 80 88 78 100 C77 107 72 110 65 110 L55 110 C48 110 43 107 42 100 C40 88 41 70 44 64 Z"
          fill={JACKET}
          stroke={INK}
          strokeWidth="1.9"
        />
        <path
          d="M52 61 C55 62 57 66 60 75 C63 66 65 62 68 61 C64 59 56 59 52 61 Z"
          fill={SHIRT}
          stroke={INK}
          strokeWidth="1.2"
        />
        <path d="M52 61 C49 64 47 68 46 73 L51 78 L56 67 Z" fill={JACKET_LIGHT} stroke={INK} strokeWidth="1.2" />
        <path d="M68 61 C71 64 73 68 74 73 L69 78 L64 67 Z" fill={JACKET_LIGHT} stroke={INK} strokeWidth="1.2" />
        <path d="M60 75 L60 104" stroke={INK} strokeOpacity=".55" strokeWidth="1.2" strokeDasharray="1.5 2" />
        <path d="M47 89 L57 89 L57 97 L47 97 Z" fill={JACKET_DARK} opacity=".55" />
        <path d="M47 89 L57 89" stroke={INK} strokeWidth="1.1" />
        <path d="M64 97 L74 97 L74 89 L64 89 Z" fill={JACKET_DARK} opacity=".55" />
        <path d="M64 89 L74 89" stroke={INK} strokeWidth="1.1" />
        <rect x="43" y="101" width="34" height="7" rx="2" fill={JACKET_DARK} stroke={INK} strokeWidth="1.4" />
        <rect x="56" y="100.5" width="8" height="8" rx="1.5" fill={BRASS} stroke={INK} strokeWidth="1.2" />
        <rect x="58.5" y="102" width="3" height="5" rx="1" fill={JACKET_DARK} opacity=".6" />
        <path
          d="M47 62 C51 57 69 57 73 62 C71 66 66 68 60 68 C54 68 49 66 47 62 Z"
          fill={CREAM_DEEP}
          stroke={INK}
          strokeWidth="1.3"
        />
        <path d="M49 61 L51 64 M53 59 L55 63 M57 58 L59 62 M63 58 L61 62 M67 59 L65 63 M71 61 L69 64" stroke={INK} strokeOpacity=".35" strokeWidth="1" strokeLinecap="round" />
        <path d="M75 69 C74 76 73 83 73 90" stroke={JACKET_DARK} strokeWidth="3.2" strokeLinecap="round" />
      </g>

      {/* Near arm, raised with the compass. */}
      <g className="panda-arm panda-arm-right">
        <path
          d="M74 67 C82 68 90 72 95 80 L89 88 C84 82 78 79 72 78 Z"
          fill={JACKET}
          stroke={INK}
          strokeWidth="1.8"
        />
        <path d="M79 72 C84 74 88 77 91 81" stroke={JACKET_LIGHT} strokeWidth="1.3" strokeLinecap="round" />
        <circle cx="92" cy="84" r="5.4" fill={FUR} stroke={INK} strokeWidth="1.6" />
        <path d="M90 84 L90 87 M94 84 L94 87" stroke={INK} strokeWidth="1" strokeLinecap="round" />
        <path d="M92 78 L92 80" stroke={INK} strokeWidth="1.4" strokeLinecap="round" />

        {/* Compass */}
        <g transform="translate(97 70)">
          <circle r="10.5" fill={BRASS} stroke={INK} strokeWidth="1.8" />
          <circle r="7.2" fill={CREAM} stroke={INK} strokeWidth="1.1" />
          <path d="M0 -9 L0 -7.4 M0 7.4 L0 9 M-9 0 L-7.4 0 M7.4 0 L9 0" stroke={INK} strokeWidth="1.1" strokeLinecap="round" />
          <path d="M0 -6 L2 1 L0 0 Z" fill={FUR_DARK} stroke={INK} strokeWidth=".6" />
          <path d="M0 6 L-2 -1 L0 0 Z" fill={INK} opacity=".55" />
          <circle r="1.2" fill={INK} />
        </g>
      </g>

      {/* Binoculars on a cord. */}
      <g className="panda-binoculars">
        <path d="M51 64 C52 70 53 74 55 77 M69 64 C68 70 67 74 65 77" stroke={INK} strokeOpacity=".55" strokeWidth="1" />
        <rect x="53" y="76" width="7" height="12" rx="3" fill="#35352F" stroke={INK} strokeWidth="1.4" />
        <rect x="60" y="76" width="7" height="12" rx="3" fill="#35352F" stroke={INK} strokeWidth="1.4" />
        <rect x="58" y="79" width="4" height="4" rx="1" fill="#8F8E82" stroke={INK} strokeWidth="1" />
        <circle cx="56.5" cy="87" r="2.4" fill="#6F8C92" stroke={INK} strokeWidth="1" />
        <circle cx="63.5" cy="87" r="2.4" fill="#6F8C92" stroke={INK} strokeWidth="1" />
        <path d="M54 76 L59 76 M61 76 L66 76" stroke={BRASS} strokeWidth="1.4" strokeLinecap="round" />
      </g>

      {/* Head: ears, cream face, eyes, muzzle and smile. */}
      <g className="panda-head">
        <g className="panda-ear panda-ear-left">
          <circle cx="41" cy="23" r="10" fill={FUR} stroke={INK} strokeWidth="1.8" />
          <circle cx="41" cy="22" r="5.4" fill={CREAM} />
          <path d="M35 17 C37 14 42 13 45 15" stroke={INK} strokeOpacity=".25" strokeWidth="1" strokeLinecap="round" />
        </g>
        <g className="panda-ear panda-ear-right">
          <circle cx="79" cy="23" r="10" fill={FUR} stroke={INK} strokeWidth="1.8" />
          <circle cx="79" cy="22" r="5.4" fill={CREAM} />
          <path d="M85 17 C83 14 78 13 75 15" stroke={INK} strokeOpacity=".25" strokeWidth="1" strokeLinecap="round" />
        </g>

        <path
          d="M60 18 C72 18 82 27 82 40 C82 53 73 61 60 61 C47 61 38 53 38 40 C38 27 48 18 60 18 Z"
          fill={FUR}
          stroke={INK}
          strokeWidth="1.9"
        />
        <path d="M39 46 C34 47 32 51 34 54 C36 57 40 56 41 53 Z" fill={FUR} stroke={INK} strokeWidth="1.6" />
        <path d="M81 46 C86 47 88 51 86 54 C84 57 80 56 79 53 Z" fill={FUR} stroke={INK} strokeWidth="1.6" />

        <path
          d="M43 43 C41 35 46 29 53 29 C59 29 61 35 58 41 C55 48 47 51 43 43 Z"
          fill={CREAM}
        />
        <path
          d="M77 43 C79 35 74 29 67 29 C61 29 59 35 62 41 C65 48 73 51 77 43 Z"
          fill={CREAM}
        />
        <path d="M46 31 C50 28 54 29 56 32 C53 31 49 32 46 34 Z" fill={CREAM_DEEP} />
        <path d="M74 31 C70 28 66 29 64 32 C67 31 71 32 74 34 Z" fill={CREAM_DEEP} />
        <ellipse cx="60" cy="50" rx="13.5" ry="9.5" fill={CREAM} />
        {!lost && (
          <>
            <path d="M47 35 C49 32.6 52 32.2 54 33.6" stroke={CREAM} strokeWidth="2.6" strokeLinecap="round" />
            <path d="M73 35 C71 32.6 68 32.2 66 33.6" stroke={CREAM} strokeWidth="2.6" strokeLinecap="round" />
          </>
        )}
        <circle cx="47" cy="48" r="1.1" fill={FUR_DARK} opacity=".55" />
        <circle cx="73" cy="48" r="1.1" fill={FUR_DARK} opacity=".55" />
        <circle cx="45" cy="52" r=".9" fill={FUR_DARK} opacity=".4" />
        <circle cx="75" cy="52" r=".9" fill={FUR_DARK} opacity=".4" />

        {lost ? (
          <g className="panda-worried">
            <g className="panda-eyes">
              <ellipse cx="52" cy="42" rx="2.2" ry="2.6" fill={INK} />
              <ellipse cx="68" cy="42" rx="2.2" ry="2.6" fill={INK} />
              <circle cx="52.7" cy="41.2" r=".6" fill={CREAM} />
              <circle cx="68.7" cy="41.2" r=".6" fill={CREAM} />
            </g>
            <path d="M47 37 C49 34.5 52 34 54 35" stroke={INK} strokeWidth="1.2" strokeLinecap="round" />
            <path d="M73 37 C71 34.5 68 34 66 35" stroke={INK} strokeWidth="1.2" strokeLinecap="round" />
            <path d="M60 45 L63.4 45 L61.7 47.4 Z" fill={INK} />
            <path d="M56 55 C58 52 62 52 64 55" stroke={INK} strokeWidth="1.4" strokeLinecap="round" />
            <ellipse cx="60" cy="58" rx="3" ry="2" fill={CREAM_DEEP} opacity=".5" />
            <path
              className="panda-sweat"
              d="M86 26 C88 30 89 32 89 34 A3 3 0 0 1 83 34 C83 32 84 30 86 26 Z"
              fill="#8FB6C9"
              stroke={INK}
              strokeOpacity=".3"
              strokeWidth=".7"
            />
          </g>
        ) : (
          <g className="panda-face">
            <g className="panda-eyes">
              {dancing ? (
                <>
                  <path d="M49 42 C50.5 39.5 53.5 39.5 55 42" stroke={INK} strokeWidth="1.8" strokeLinecap="round" />
                  <path d="M65 42 C66.5 39.5 69.5 39.5 71 42" stroke={INK} strokeWidth="1.8" strokeLinecap="round" />
                </>
              ) : (
                <>
                  <ellipse cx="52" cy="42" rx="3" ry="3.4" fill={INK} />
                  <ellipse cx="68" cy="42" rx="3" ry="3.4" fill={INK} />
                  <circle cx="53" cy="40.8" r=".9" fill={CREAM} />
                  <circle cx="69" cy="40.8" r=".9" fill={CREAM} />
                </>
              )}
            </g>
            <path d="M58.2 45.4 C59.4 44.6 60.6 44.6 61.8 45.4 C61.3 48 58.7 48 58.2 45.4 Z" fill={INK} />
            <path
              d="M54 49.5 C55 55.5 65 55.5 66 49.5 C62 51.5 58 51.5 54 49.5 Z"
              fill="#7B3D2B"
              stroke={INK}
              strokeWidth="1"
            />
            <ellipse cx="60" cy="52.5" rx="3.4" ry="2.1" fill="#E2907D" />
            <path d="M56 47.5 L54 46.5 M64 47.5 L66 46.5" stroke={INK} strokeOpacity=".4" strokeWidth="1" strokeLinecap="round" />
          </g>
        )}
      </g>
    </svg>
  );
}
