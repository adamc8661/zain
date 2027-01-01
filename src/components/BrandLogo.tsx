interface BrandPinProps {
  className?: string;
}

/**
 * Signature sharp geometric location pin of zain.cz —
 * identical to the emerald pin replacing the dot of "i" in the logo.
 */
export function BrandPin({ className = 'h-3.5 w-3 text-[#00B86B]' }: BrandPinProps) {
  return (
    <svg
      viewBox="0 0 12 14"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M6 0L12 5.4L6 13.6L0 5.4L6 0ZM6 3.4L4.1 5.3L6 7.2L7.9 5.3L6 3.4Z"
        fill="currentColor"
      />
    </svg>
  );
}

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  inverted?: boolean;
}

/**
 * Clever typographic wordmark for zain.cz:
 * The dot of the letter "i" is transformed into the signature sharp emerald BrandPin.
 */
export function BrandLogo({ size = 'md', inverted = false }: BrandLogoProps) {
  const textClass =
    size === 'sm'
      ? 'text-[20px]'
      : size === 'lg'
        ? 'text-[28px]'
        : 'text-[24px]';

  const czClass =
    size === 'sm'
      ? 'text-[16px]'
      : size === 'lg'
        ? 'text-[22px]'
        : 'text-[19px]';

  const inkClass = inverted ? 'text-white' : 'text-[#161A18]';

  return (
    <span
      aria-label="zain.cz"
      className={`inline-flex items-baseline leading-none select-none ${textClass}`}
    >
      <span
        aria-hidden="true"
        className={`inline-flex items-baseline font-extrabold tracking-[-0.045em] ${inkClass}`}
      >
        <span>za</span>
        <span className="relative inline-block mx-[0.015em]">
          <span>ı</span>
          <BrandPin className="pointer-events-none absolute left-1/2 -top-[0.17em] h-[0.43em] w-[0.37em] -translate-x-1/2 overflow-visible text-[#00B86B]" />
        </span>
        <span>n</span>
      </span>
      <span
        aria-hidden="true"
        className="mx-[0.045em] inline-block h-[0.15em] w-[0.15em] bg-[#00B86B]"
      />
      <span
        aria-hidden="true"
        className={`${czClass} font-semibold tracking-[-0.02em] text-[#00B86B]`}
      >
        cz
      </span>
    </span>
  );
}
