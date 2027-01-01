export type CategoryIconId =
  | 'all'
  | 'featured'
  | 'Hotely'
  | 'Penziony'
  | 'Apartmány'
  | 'Chaty a chalupy'
  | 'Roubenka'
  | 'Glamping'
  | 'Vily a zámky'
  | 'Statky a sklepy'
  | 'Hausbóty a kempy';

export function CategoryIcon({ id, active }: { id: CategoryIconId; active: boolean }) {
  const cls = `transition-colors ${active ? 'text-[#00B86B]' : 'text-current'}`;

  switch (id) {
    case 'all':
      return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true" className={cls}>
          <rect x="4" y="4" width="6.5" height="6.5" stroke="currentColor" strokeWidth="1.5" />
          <rect x="13.5" y="4" width="6.5" height="6.5" stroke="currentColor" strokeWidth="1.5" />
          <rect x="4" y="13.5" width="6.5" height="6.5" stroke="currentColor" strokeWidth="1.5" />
          <rect x="13.5" y="13.5" width="6.5" height="6.5" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      );
    case 'featured':
      return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true" className={cls}>
          <path
            d="M12 3C12 8.2 15.8 12 21 12C15.8 12 12 15.8 12 21C12 15.8 8.2 12 3 12C8.2 12 12 8.2 12 3Z"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'Hotely':
      return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true" className={cls}>
          <path
            d="M5 20V4.5H19V20M3 20H21"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M9 8.5H10.5M13.5 8.5H15M9 12H10.5M13.5 12H15"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <path
            d="M10.5 20V16H13.5V20"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'Penziony':
      return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true" className={cls}>
          <path
            d="M3.5 11.5L12 5L20.5 11.5"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M5.5 10V19.5H18.5V10"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M9 14H15M9 14V19.5M15 14V19.5"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
          <path d="M10 10.5H14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case 'Apartmány':
      return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true" className={cls}>
          <path
            d="M4.5 20V6.5H15.5V20M15.5 11.5H19.5V20M3 20H21"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M8 10H12M8 13.5H12M8 17H10.5"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'Chaty a chalupy':
      return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true" className={cls}>
          <path
            d="M3 11L12 4L21 11"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M5.5 9.5V19.5H18.5V9.5"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M10 19.5V14H14V19.5"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'Roubenka':
      return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true" className={cls}>
          <path
            d="M3 10.5L12 4L21 10.5"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M5.5 9V19.5H18.5V9"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d="M5.5 13H18.5" stroke="currentColor" strokeWidth="1.4" />
          <path d="M5.5 16.25H18.5" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      );
    case 'Glamping':
      return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true" className={cls}>
          <path
            d="M12 4.5L20 19.5H4L12 4.5Z"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M12 12.5L15 19.5H9L12 12.5Z"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'Vily a zámky':
      return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true" className={cls}>
          <path
            d="M4 19.5V9.5L8 7.5V19.5M20 19.5V9.5L16 7.5V19.5"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M8 10V5.5L12 3.5L16 5.5V10"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M3 19.5H21M10.25 19.5V15.5C10.25 14.5 11 13.75 12 13.75C13 13.75 13.75 14.5 13.75 15.5V19.5"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'Statky a sklepy':
      return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true" className={cls}>
          <path
            d="M4 19.5V12C4 7.6 7.6 4.5 12 4.5C16.4 4.5 20 7.6 20 12V19.5"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M9 19.5V14.5C9 12.8 10.3 11.5 12 11.5C13.7 11.5 15 12.8 15 14.5V19.5"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d="M3 19.5H21" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case 'Hausbóty a kempy':
      return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true" className={cls}>
          <path
            d="M6 14.5V8H17.5V14.5"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d="M4.5 14.5H19.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M9.5 11H14" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          <path
            d="M3.5 18C5.2 16.8 6.8 16.8 8.5 18C10.2 19.2 11.8 19.2 13.5 18C15.2 16.8 16.8 16.8 18.5 18C19.3 18.5 20 18.7 20.5 18.7"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      );
  }
}

export function TrustStepIcon({ step }: { step: 1 | 2 | 3 | 4 }) {
  if (step === 1) {
    return (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect
          x="3.5"
          y="5"
          width="17"
          height="15.5"
          stroke="#161A18"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path d="M3.5 9.5H20.5" stroke="#161A18" strokeWidth="1.5" />
        <path d="M8 3.25V6.25M16 3.25V6.25" stroke="#161A18" strokeWidth="1.5" strokeLinecap="round" />
        <path
          d="M9.5 15L11.2 16.7L14.8 13.1"
          stroke="#00B86B"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (step === 2) {
    return (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M4 7.5L9.5 13L13.5 9.5L20 16"
          stroke="#161A18"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M15.5 16H20V11.5"
          stroke="#00B86B"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (step === 3) {
    return (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect x="4" y="4" width="6" height="6" stroke="#161A18" strokeWidth="1.5" />
        <rect x="14" y="4" width="6" height="6" stroke="#161A18" strokeWidth="1.5" />
        <rect x="4" y="14" width="6" height="6" stroke="#161A18" strokeWidth="1.5" />
        <path
          d="M14 14H17V17M20 14V14.5M14 20H14.5M17.5 20H20V17.5"
          stroke="#00B86B"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="8.5" cy="12" r="4" stroke="#161A18" strokeWidth="1.5" />
      <path
        d="M12.5 12H20.5"
        stroke="#161A18"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path
        d="M17.5 12V15M20 12V14.5"
        stroke="#00B86B"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}
