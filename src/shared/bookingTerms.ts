export const SUPPORT_PHONE = '+420 777 412 890';
export const SUPPORT_PHONE_HREF = 'tel:+420777412890';
export const SUPPORT_EMAIL = 'podpora@zain.cz';
export const SUPPORT_HOURS = 'Po–Ne 8:00–21:00';

export interface CancellationRule {
  id: 'guarantee' | 'free_cancel' | 'voucher';
  title: string;
  detail: string;
}

export const CANCELLATION_RULES: readonly CancellationRule[] = [
  {
    id: 'guarantee',
    title: 'Garance vrácení zálohy do 24 hodin',
    detail:
      'Pokud by majitel pobyt nemohl poskytnout, vrátíme uhrazenou rezervační zálohu v plné výši zpět na váš účet.',
  },
  {
    id: 'free_cancel',
    title: 'Bezplatné zrušení před QR úhradou',
    detail:
      'Dokud neodešlete QR platbu rezervační zálohy, můžete rezervaci kdykoliv jedním kliknutím zrušit bez poplatku.',
  },
  {
    id: 'voucher',
    title: 'PDF voucher a přímý kontakt po úhradě',
    detail:
      'Po spárování platby termín zablokujeme v kalendáři a ihned získáte rezervační voucher (PDF) i telefon na majitele pro detaily příjezdu či případný přesun termínu.',
  },
] as const;
