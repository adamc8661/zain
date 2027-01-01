import { Calendar, CheckCircle2, Clock, Mail, Phone, Users, XCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  formatCzk,
  formatDateRangeCz,
  formatDateTimeCz,
  formatNightsCz,
} from '../shared/types';

interface OwnerConfirmPageProps {
  token: string;
  initialAction?: string;
  onNavigate: (path: string) => void;
}

interface OwnerReservationInfo {
  id: number;
  status: string;
  offer_public_title: string;
  offer_private_name: string;
  region: string;
  city: string;
  date_from: string;
  date_to: string;
  nights: number;
  capacity: number;
  guests_count?: number;
  guest_name: string;
  guest_email?: string;
  guest_phone?: string;
  note: string;
  total_price: number;
  deposit_amount: number;
  remaining_amount: number;
  owner_expires_at: string | null;
  payment_expires_at: string | null;
  variable_symbol: string | null;
}

export function OwnerConfirmPage({ token, onNavigate }: OwnerConfirmPageProps) {
  const [info, setInfo] = useState<OwnerReservationInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [acting, setActing] = useState(false);
  const [result, setResult] = useState<{
    status: string;
    message: string;
    guestReservationUrl?: string;
  } | null>(null);

  useEffect(() => {
    if (!token) {
      setError('Chybí ověřovací token.');
      setLoading(false);
      return;
    }
    fetch(`/api/owner-confirm/${encodeURIComponent(token)}`)
      .then(async (res) => {
        const data = (await res.json()) as {
          reservation?: OwnerReservationInfo;
          error?: string;
        };
        if (!res.ok || !data.reservation) {
          throw new Error(data.error || 'Odkaz není platný.');
        }
        setInfo(data.reservation);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Chyba načítání.'))
      .finally(() => setLoading(false));
  }, [token]);

  const handleAction = async (action: 'approve' | 'reject') => {
    setActing(true);
    setError('');
    try {
      const res = await fetch(`/api/owner-confirm/${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const data = (await res.json()) as {
        status?: string;
        message?: string;
        guest_payment_url?: string;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || 'Akci se nepodařilo provést.');
      } else {
        setResult({
          status: data.status || '',
          message: data.message || 'Stav byl uložen.',
          guestReservationUrl: data.guest_payment_url,
        });
        setInfo((prev) => (prev ? { ...prev, status: data.status || prev.status } : prev));
      }
    } catch {
      setError('Chyba při komunikaci se serverem.');
    } finally {
      setActing(false);
    }
  };

  if (loading) {
    return (
      <main className="mx-auto max-w-xl px-4 py-14">
        <div className="h-72 animate-pulse bg-stone-100" />
      </main>
    );
  }

  if (error && !info) {
    return (
      <main className="mx-auto max-w-xl px-4 py-14 text-center">
        <h1 className="font-editorial text-xl font-semibold text-[#161A18]">Neplatný odkaz</h1>
        <p className="mt-2 text-sm text-zinc-600">{error}</p>
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="mt-6 bg-[#161A18] px-5 py-2.5 text-sm font-bold text-white cursor-pointer"
        >
          Přejít na zain.cz
        </button>
      </main>
    );
  }

  if (!info) return null;

  const hasBookingFee = info.deposit_amount > 0;
  const guestsCount = info.guests_count || 2;
  const guestsLabel =
    guestsCount === 1 ? '1 osoba' : guestsCount < 5 ? `${guestsCount} osoby` : `${guestsCount} osob`;

  return (
    <main className="mx-auto max-w-xl px-4 py-10 sm:px-6">
      <div className="bg-white p-6 sm:p-8 shadow-sm ring-1 ring-stone-200 space-y-6">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[#00B86B]">
            Potvrzení rezervace pro majitele
          </p>
          <h1 className="mt-1.5 font-editorial text-2xl font-semibold text-[#161A18]">
            {info.offer_private_name}
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            {info.offer_public_title} ({info.region}, {info.city})
          </p>
        </div>

        <div className="bg-[#FAF9F6] p-4 ring-1 ring-stone-200/70 space-y-2.5 text-sm">
          <div className="flex items-center gap-2 font-bold text-[#161A18] tabular-nums">
            <Calendar className="h-4 w-4 text-[#00B86B]" />
            <span>
              {formatDateRangeCz(info.date_from, info.date_to)} ({formatNightsCz(info.nights)})
            </span>
          </div>

          <div className="flex justify-between text-zinc-600">
            <span>Host</span>
            <span className="font-bold text-[#161A18]">{info.guest_name}</span>
          </div>

          <div className="flex justify-between text-zinc-600">
            <span className="inline-flex items-center gap-1">
              <Users className="h-3.5 w-3.5 text-zinc-400" />
              Počet hostů
            </span>
            <span className="font-semibold text-[#161A18] tabular-nums">{guestsLabel}</span>
          </div>

          {info.guest_phone && (
            <div className="flex justify-between text-zinc-600">
              <span className="inline-flex items-center gap-1">
                <Phone className="h-3.5 w-3.5 text-zinc-400" />
                Telefon hosta
              </span>
              <a
                href={`tel:${info.guest_phone.replace(/\s+/g, '')}`}
                className="font-bold text-[#009E5B] hover:underline"
              >
                {info.guest_phone}
              </a>
            </div>
          )}

          {info.guest_email && (
            <div className="flex justify-between text-zinc-600">
              <span className="inline-flex items-center gap-1">
                <Mail className="h-3.5 w-3.5 text-zinc-400" />
                E-mail hosta
              </span>
              <a
                href={`mailto:${info.guest_email}`}
                className="font-semibold text-[#161A18] hover:underline"
              >
                {info.guest_email}
              </a>
            </div>
          )}

          {!info.guest_phone && !info.guest_email && (
            <div className="text-xs text-zinc-500 pt-1">
              Telefon a e-mail hosta vám pošleme automaticky ihned po úhradě rezervačního poplatku.
            </div>
          )}

          {hasBookingFee ? (
            <>
              <div className="flex justify-between text-zinc-600 pt-2 border-t border-stone-200">
                <span>Akční cena pobytu</span>
                <span className="font-bold text-[#161A18] tabular-nums">
                  {formatCzk(info.total_price)}
                </span>
              </div>
              <div className="flex justify-between text-zinc-600">
                <span>Rezervační poplatek (hradí host QR kódem)</span>
                <span className="tabular-nums">{formatCzk(info.deposit_amount)}</span>
              </div>
              <div className="flex justify-between font-bold text-[#009E5B]">
                <span>Doplatek přímo pro vás</span>
                <span className="tabular-nums">{formatCzk(info.remaining_amount)}</span>
              </div>
            </>
          ) : (
            <div className="flex justify-between font-bold text-[#009E5B] pt-2 border-t border-stone-200">
              <span>Celá cena přímo pro vás</span>
              <span className="tabular-nums">{formatCzk(info.total_price)}</span>
            </div>
          )}

          {info.note && (
            <div className="pt-2 border-t border-stone-200 text-xs text-zinc-600">
              <strong>Poznámka hosta:</strong> {info.note}
            </div>
          )}
        </div>

        {info.status === 'waiting_owner' && !result ? (
          <div className="space-y-4">
            {info.owner_expires_at && (
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-800 bg-amber-50 p-3 ring-1 ring-amber-200">
                <Clock className="h-4 w-4 shrink-0" />
                <span>
                  Lhůta pro potvrzení vyprší: {formatDateTimeCz(info.owner_expires_at)} (noční pauza
                  21:00 až 08:00 se nezapočítává).
                </span>
              </div>
            )}

            {error && (
              <div className="bg-red-50 p-3 text-xs font-semibold text-red-800">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                disabled={acting}
                onClick={() => void handleAction('approve')}
                className="inline-flex items-center justify-center gap-2 bg-[#00B86B] px-5 py-4 text-sm font-extrabold text-white shadow-sm hover:bg-[#009E5B] disabled:opacity-60 cursor-pointer"
              >
                <CheckCircle2 className="h-5 w-5" />
                Potvrdit volný termín
              </button>

              <button
                type="button"
                disabled={acting}
                onClick={() => void handleAction('reject')}
                className="inline-flex items-center justify-center gap-2 bg-stone-100 px-5 py-4 text-sm font-extrabold text-zinc-800 hover:bg-red-100 hover:text-red-800 disabled:opacity-60 cursor-pointer"
              >
                <XCircle className="h-5 w-5" />
                Už je obsazeno
              </button>
            </div>
          </div>
        ) : (
          <div className="bg-emerald-50 p-5 ring-1 ring-emerald-200 space-y-3">
            <div className="text-sm font-extrabold text-emerald-950">
              {result?.message ||
                (info.status === 'waiting_payment'
                  ? 'Termín jste potvrdili. Host dostal QR kód na rezervační zálohu. Po úhradě termín automaticky zablokujeme v kalendáři a pošleme vám kontakty.'
                  : info.status === 'paid' || info.status === 'confirmed'
                    ? 'Rezervační záloha je uhrazena a termín je automaticky zablokovaný ve vašem kalendáři.'
                    : info.status === 'rejected_owner'
                      ? 'Poptávku jste zamítli a termín jsme stáhli z katalogu.'
                      : 'O této rezervaci jste už rozhodli.')}
            </div>
            {result?.guestReservationUrl && (
              <button
                type="button"
                onClick={() => onNavigate(result.guestReservationUrl!)}
                className="w-full bg-[#161A18] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#00B86B] cursor-pointer"
              >
                Otevřít náhled QR platby hosta
              </button>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
