/**
 * The approved lockup: the panda tile next to the swash "Memorisle" wordmark
 * with its orange swoosh and the little flag over the i. `tone="light"` swaps
 * the navy letters for cream on the dark panels (login, desktop sidebar).
 *
 * The artwork carries no alt text; a visually hidden "Memorisle" keeps the
 * name as real text for search engines and screen readers.
 */
const SIZES = {
  xs: { mark: 'size-7 rounded-[7px]', word: 'h-[23px]' },
  sm: { mark: 'size-8 rounded-[9px]', word: 'h-[26px]' },
  md: { mark: 'size-9 rounded-[10px]', word: 'h-[30px]' },
} as const;

export type BrandSize = keyof typeof SIZES;
export type BrandTone = 'dark' | 'light';

export function BrandMark({
  size = 'sm',
  tone = 'dark',
  className = '',
  markClassName = '',
}: {
  size?: BrandSize;
  tone?: BrandTone;
  className?: string;
  markClassName?: string;
}) {
  const scale = SIZES[size];
  return (
    <span className={`inline-flex shrink-0 items-center gap-2 ${className}`}>
      <img
        src="/logo-mark.png"
        alt=""
        aria-hidden
        draggable={false}
        className={`shrink-0 object-cover ${scale.mark} ${markClassName}`}
      />
      <img
        src={tone === 'light' ? '/wordmark-light.png' : '/wordmark.png'}
        alt=""
        aria-hidden
        draggable={false}
        className={`w-auto max-w-none shrink-0 select-none ${scale.word}`}
      />
      <span className="sr-only">Memorisle</span>
    </span>
  );
}
