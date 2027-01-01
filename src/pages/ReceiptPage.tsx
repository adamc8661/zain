import { ArrowLeft, CheckCircle2, Printer, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { BrandLogo } from '../components/BrandLogo';
import { SUPPORT_EMAIL, SUPPORT_HOURS, SUPPORT_PHONE } from '../shared/bookingTerms';
import { formatGuestsCz } from '../shared/dates';
import {
  formatCzk,
  formatDateCz,
  formatDateRangeCz,
  formatNightsCz,
} from '../shared/types';

interface ReceiptPageProps {
  token: string;
  onNavigate: (path: string) => void;
}

interface ReceiptData {
  receipt_number: string;
  issued_at: string;
  supplier_name: string;
  supplier_ico: string;
  vat_note: string;
  bank_account_cz: string;
  variable_symbol: string;
  guest_name: string;
  guest_email: string;
  guest_phone: string;
  guests_count?: number;
  private_name: string;
  private_address: string;
  date_from: string;
  date_to: string;
  nights: number;
  checkin_time?: string;
  checkout_time?: string;
  total_price: number;
  deposit_amount: number;
  remaining_amount: number;
  owner_name: string;
  owner_email: string;
  owner_phone: string;
}

export function ReceiptPage({ token, onNavigate }: ReceiptPageProps) {
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!token) {
      setError('Chybí token potvrzení.');
      setLoading(false);
      return;
    }
    fetch(`/api/receipt/${encodeURIComponent(token)}`)
      .then(async (res) => {
        const data = (await res.json()) as { receipt?: ReceiptData; error?: string };
        if (!res.ok || !data.receipt) {
          throw new Error(data.error || 'Potvrzení nebylo nalezeno.');
        }
        setReceipt(data.receipt);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Chyba načítání potvrzení.'))
      .finally(() => setLoading(false));
  }, [token]);

  if (loading) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-12">
        <div className="h-96 animate-pulse bg-stone-100" />
      </main>
    );
  }

  if (error || !receipt) {
    return (
      <main className="mx-auto max-w-xl px-4 py-14 text-center">
        <h1 className="font-editorial text-xl font-semibold text-[#161A18]">
          Potvrzení není dostupné
        </h1>
        <p className="mt-2 text-sm text-zinc-600">{error}</p>
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="mt-6 bg-[#161A18] px-5 py-2.5 text-sm font-bold text-white cursor-pointer"
        >
          Zpět na zain.cz
        </button>
      </main>
    );
  }

  const hasBookingFee = receipt.deposit_amount > 0;
  const guestsLabel = formatGuestsCz(receipt.guests_count || 2);

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <div className="no-print mb-6 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => onNavigate(`/platba?token=${encodeURIComponent(token)}`)}
          className="inline-flex items-center gap-2 text-sm font-semibold text-zinc-600 hover:text-[#161A18] cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          Zpět na detail rezervace
        </button>

        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 bg-[#00B86B] px-5 py-2.5 text-sm font-extrabold text-white hover:bg-[#009E5B] cursor-pointer"
        >
          <Printer className="h-4 w-4" />
          Vytisknout / uložit voucher jako PDF
        </button>
      </div>

      <article className="bg-white p-8 sm:p-10 shadow-sm ring-1 ring-stone-200 space-y-7">
        {/* Top confirmation banner */}
        <div className="bg-emerald-50 px-4 py-3 ring-1 ring-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-2 font-extrabold text-emerald-950">
            <CheckCircle2 className="h-4 w-4 text-[#009E5B]" />
            Potvrzená rezervace • Termín zablokován v kalendáři
          </span>
          <span className="font-semibold text-[#009E5B] tabular-nums">
            Vystaveno {formatDateCz(receipt.issued_at)}
          </span>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-stone-200 pb-6">
          <div>
            <BrandLogo size="md" />
            <h1 className="mt-2 font-editorial text-xl font-semibold text-[#161A18]">
              {hasBookingFee
                ? 'Rezervační voucher a doklad o úhradě zálohy'
                : 'Rezervační voucher last minute pobytu'}
            </h1>
          </div>
          <div className="sm:text-right text-sm tabular-nums">
            <div className="font-extrabold text-[#161A18]">
              Voucher č. {receipt.receipt_number}
            </div>
            {hasBookingFee && receipt.variable_symbol && (
              <div className="text-xs text-zinc-500 mt-1">
                Variabilní symbol: {receipt.variable_symbol}
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-sm">
          <div className="space-y-1">
            <div className="text-xs font-bold uppercase tracking-wider text-zinc-500">
              Vystavitel (provozovatel portálu)
            </div>
            <div className="font-extrabold text-[#161A18]">{receipt.supplier_name}</div>
            <div className="text-zinc-600">IČO: {receipt.supplier_ico}</div>
            {hasBookingFee && (
              <>
                <div className="text-zinc-600">Účet: {receipt.bank_account_cz}</div>
                <div className="text-xs text-zinc-500">{receipt.vat_note}</div>
              </>
            )}
          </div>

          <div className="space-y-1">
            <div className="text-xs font-bold uppercase tracking-wider text-zinc-500">
              Host (objednatel)
            </div>
            <div className="font-extrabold text-[#161A18]">{receipt.guest_name}</div>
            <div className="text-zinc-600">{receipt.guest_email}</div>
            <div className="text-zinc-600">{receipt.guest_phone}</div>
          </div>
        </div>

        <div className="bg-[#FAF9F6] p-5 ring-1 ring-stone-200/80 space-y-2 text-sm">
          <div className="text-xs font-bold uppercase tracking-wider text-zinc-500">
            Rezervovaný pobyt a majitel objektu
          </div>
          <div className="font-extrabold text-[#161A18] text-base">{receipt.private_name}</div>
          <div className="text-zinc-700">Adresa: {receipt.private_address}</div>
          <div className="text-zinc-700 tabular-nums">
            Termín: {formatDateRangeCz(receipt.date_from, receipt.date_to)} (
            {formatNightsCz(receipt.nights)}) • {guestsLabel}
          </div>
          <div className="text-zinc-700 tabular-nums">
            Příjezd od {receipt.checkin_time || '15:00'} • Odjezd do{' '}
            {receipt.checkout_time || '10:00'}
          </div>
          <div className="text-zinc-700 pt-1">
            Majitel: <strong>{receipt.owner_name}</strong> • {receipt.owner_phone} •{' '}
            {receipt.owner_email}
          </div>
        </div>

        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="border-b border-stone-200 text-left text-xs font-bold uppercase text-zinc-500">
              <th className="py-2.5">Položka</th>
              <th className="py-2.5 text-right">Částka</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {hasBookingFee ? (
              <>
                <tr>
                  <td className="py-3 text-zinc-800">
                    Rezervační záloha za zablokování last minute termínu (uhrazeno)
                  </td>
                  <td className="py-3 text-right font-extrabold text-[#161A18] tabular-nums">
                    {formatCzk(receipt.deposit_amount)}
                  </td>
                </tr>
                <tr>
                  <td className="py-3 text-zinc-600">Celková sjednaná akční cena pobytu</td>
                  <td className="py-3 text-right font-semibold text-zinc-700 tabular-nums">
                    {formatCzk(receipt.total_price)}
                  </td>
                </tr>
                <tr>
                  <td className="py-3 font-bold text-[#161A18]">
                    Zbývající doplatek splatný přímo majiteli objektu
                  </td>
                  <td className="py-3 text-right font-extrabold text-[#009E5B] tabular-nums">
                    {formatCzk(receipt.remaining_amount)}
                  </td>
                </tr>
              </>
            ) : (
              <>
                <tr>
                  <td className="py-3 text-zinc-700">Rezervační záloha portálu zain.cz</td>
                  <td className="py-3 text-right font-bold text-[#009E5B] tabular-nums">0 Kč</td>
                </tr>
                <tr>
                  <td className="py-3 font-bold text-[#161A18]">
                    Celková sjednaná last minute cena splatná přímo majiteli objektu
                  </td>
                  <td className="py-3 text-right font-extrabold text-[#161A18] tabular-nums">
                    {formatCzk(receipt.total_price)}
                  </td>
                </tr>
              </>
            )}
          </tbody>
        </table>

        {/* Cancellation Policy & Guarantee directly on the PDF voucher */}
        <div className="bg-[#FAF9F6] p-5 ring-1 ring-stone-200/80 space-y-2.5 text-xs text-zinc-600 leading-relaxed">
          <div className="inline-flex items-center gap-1.5 font-extrabold text-[#161A18]">
            <ShieldCheck className="h-4 w-4 text-[#009E5B]" />
            Storno podmínky a garance zain.cz
          </div>
          <ul className="space-y-1.5 list-disc pl-4">
            <li>
              <strong className="font-bold text-[#161A18]">Garance vrácení zálohy do 24 hodin:</strong>{' '}
              Pokud by ubytovatel z jakéhokoliv důvodu nemohl potvrzený pobyt poskytnout, vrátí
              zain.cz uhrazenou rezervační zálohu v plné výši zpět na váš účet.
            </li>
            <li>
              <strong className="font-bold text-[#161A18]">Příjezd, doplatek a změny pobytu:</strong>{' '}
              Před příjezdem se prosím spojte přímo s majitelem ({receipt.owner_phone}) ohledně
              předání klíčů, doplatku i případného přesunu termínu.
            </li>
            <li>
              <strong className="font-bold text-[#161A18]">Zákaznická podpora zain.cz:</strong>{' '}
              {SUPPORT_PHONE} ({SUPPORT_HOURS}) • {SUPPORT_EMAIL}
            </li>
          </ul>
        </div>

        <div className="border-t border-stone-200 pt-4 text-xs text-zinc-500 flex flex-col sm:flex-row justify-between gap-2">
          <span>
            {receipt.vat_note} • {receipt.supplier_name} (IČO: {receipt.supplier_ico})
          </span>
          <span>www.zain.cz</span>
        </div>
      </article>
    </main>
  );
}
