import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FileText,
  Globe,
  Mail,
  Phone,
  RefreshCw,
  ShieldCheck,
  Users,
  XCircle,
} from 'lucide-react';
import QRCode from 'qrcode';
import { useCallback, useEffect, useState } from 'react';
import { BrandPin } from '../components/BrandLogo';
import {
  CANCELLATION_RULES,
  SUPPORT_HOURS,
  SUPPORT_PHONE,
  SUPPORT_PHONE_HREF,
} from '../shared/bookingTerms';
import { formatGuestsCz } from '../shared/dates';
import {
  formatCzk,
  formatDateRangeCz,
  formatDateTimeCz,
  formatNightsCz,
} from '../shared/types';

interface PaymentPageProps {
  token: string;
  onNavigate: (path: string) => void;
}

interface PaymentReservationData {
  id: number;
  status: string;
  booking_mode?: string;
  guests_count?: number;
  offer_public_title: string;
  property_name?: string;
  property_address?: string;
  region: string;
  city: string;
  date_from: string;
  date_to: string;
  nights: number;
  checkin_time?: string;
  checkout_time?: string;
  image: string;
  guest_name: string;
  guest_email: string;
  guest_phone?: string;
  note?: string;
  total_price: number;
  deposit_amount: number;
  remaining_amount: number;
  variable_symbol: string | null;
  owner_expires_at: string | null;
  payment_expires_at: string | null;
  paid_at: string | null;
  bank_account_cz: string;
  bank_iban: string;
  spd_payload: string | null;
  unlocked_contacts: {
    private_name: string;
    private_address: string;
    owner_name: string;
    owner_email: string;
    owner_phone: string;
    owner_url: string;
  } | null;
}

function formatCountdown(targetIso: string | null, nowMs: number): string {
  if (!targetIso) return '';
  const diffSec = Math.max(0, Math.floor((new Date(targetIso).getTime() - nowMs) / 1000));
  if (diffSec === 0) return 'Lhůta vypršela';
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function PaymentPage({ token, onNavigate }: PaymentPageProps) {
  const [data, setData] = useState<PaymentReservationData | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [lastCheck, setLastCheck] = useState<string>('');
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState('');

  const fetchStatus = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`/api/payment/${encodeURIComponent(token)}`);
      const payload = (await res.json()) as {
        reservation?: PaymentReservationData;
        error?: string;
      };
      if (!res.ok || !payload.reservation) {
        throw new Error(payload.error || 'Rezervace nebyla nalezena.');
      }
      setData(payload.reservation);
      setLastCheck(
        new Date().toLocaleTimeString('cs-CZ', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      );
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chyba při načítání rezervace.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void fetchStatus();
    const poll = setInterval(() => {
      void fetchStatus();
    }, 15000);
    return () => clearInterval(poll);
  }, [fetchStatus]);

  useEffect(() => {
    const tick = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);

  useEffect(() => {
    if (!data?.spd_payload) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(data.spd_payload, {
      width: 280,
      margin: 2,
      color: {
        dark: '#161A18',
        light: '#FFFFFF',
      },
      errorCorrectionLevel: 'M',
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [data?.spd_payload]);

  const copyText = async (label: string, value: string) => {
    await navigator.clipboard.writeText(value);
    setCopiedField(label);
    setTimeout(() => setCopiedField(null), 1800);
  };

  const handleSelfCancel = async () => {
    if (!token) return;
    setCancelling(true);
    setCancelError('');
    try {
      const res = await fetch(`/api/payment/${encodeURIComponent(token)}/cancel`, {
        method: 'POST',
      });
      const payload = (await res.json()) as { error?: string };
      if (!res.ok) {
        setCancelError(payload.error || 'Rezervaci se nepodařilo zrušit.');
      } else {
        setConfirmCancel(false);
        await fetchStatus();
      }
    } catch {
      setCancelError('Nepodařilo se spojit se serverem.');
    } finally {
      setCancelling(false);
    }
  };

  if (loading) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-12">
        <div className="h-96 animate-pulse bg-stone-100" />
      </main>
    );
  }

  if (error || !data) {
    return (
      <main className="mx-auto max-w-xl px-4 py-14 text-center">
        <h1 className="font-editorial text-xl font-semibold text-[#161A18]">
          Stránka rezervace není dostupná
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

  const isPaid = data.status === 'paid' || data.status === 'confirmed';
  const isClosed = ['rejected_owner', 'expired_owner', 'expired_payment', 'cancelled'].includes(
    data.status
  );
  const hasBookingFee = data.deposit_amount > 0;
  const displayName =
    data.unlocked_contacts?.private_name || data.property_name || data.offer_public_title;
  const guestsLabel = formatGuestsCz(data.guests_count || 2);

  const activeStep = isPaid
    ? 3
    : data.status === 'waiting_payment'
      ? 2
      : data.status === 'waiting_owner'
        ? 1
        : 0;

  const progressSteps = [
    { num: 1, label: 'Termín ověřen' },
    { num: 2, label: 'QR záloha' },
    { num: 3, label: 'Kontakty a iCal' },
    { num: 4, label: 'Doplatek majiteli' },
  ];

  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <div className="bg-white p-6 sm:p-8 shadow-sm ring-1 ring-stone-200/90 space-y-6">
        {/* Header summary */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-stone-100">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-[#00B86B]">
              Rezervace č. {data.id}
            </div>
            <h1 className="mt-1 font-editorial text-2xl font-semibold text-[#161A18]">
              {displayName}
            </h1>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-zinc-600 tabular-nums">
              <span>
                {data.region}, {data.city}
              </span>
              <span aria-hidden="true" className="font-extrabold">•</span>
              <span>
                {formatDateRangeCz(data.date_from, data.date_to)} ({formatNightsCz(data.nights)})
              </span>
              <span aria-hidden="true" className="font-extrabold">•</span>
              <span className="inline-flex items-center gap-1">
                <Users className="h-3.5 w-3.5 text-[#00B86B]" />
                {guestsLabel}
              </span>
            </p>
            <p className="mt-1 text-xs text-zinc-500 tabular-nums">
              Příjezd od {data.checkin_time || '15:00'} • Odjezd do{' '}
              {data.checkout_time || '10:00'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void fetchStatus()}
            className="inline-flex items-center gap-1.5 self-start bg-stone-100 px-3.5 py-2 text-xs font-bold text-zinc-700 hover:bg-stone-200 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Aktualizovat stav
          </button>
        </div>

        {/* 4-Step Booking Progress Tracker */}
        {!isClosed && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {progressSteps.map((step) => {
              const completed =
                (step.num === 1 && activeStep >= 2) ||
                (step.num === 2 && activeStep >= 3) ||
                (step.num === 3 && activeStep >= 3);
              const current =
                (step.num === 1 && activeStep === 1) ||
                (step.num === 2 && activeStep === 2) ||
                (step.num === 4 && activeStep === 3);

              return (
                <div
                  key={step.num}
                  className={`px-3 py-2.5 text-xs ring-1 transition-colors ${
 completed
 ? 'bg-emerald-50/80 ring-emerald-200 text-emerald-950'
 : current
 ? 'bg-[#161A18] ring-[#161A18] text-white'
 : 'bg-[#FAF9F6] ring-stone-200/70 text-zinc-500'
 }`}
                >
                  <div className="flex items-center gap-1.5 font-extrabold">
                    <span
                      className={`inline-flex h-4 w-4 items-center justify-center text-[10px] ${
 completed
 ? 'bg-[#00B86B] text-white'
 : current
 ? 'bg-white text-[#161A18]'
 : 'bg-stone-200 text-zinc-600'
 }`}
                    >
                      {completed ? <Check className="h-2.5 w-2.5" /> : step.num}
                    </span>
                    <span className="truncate">{step.label}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* State: waiting_owner */}
        {data.status === 'waiting_owner' && (
          <div className="space-y-4">
            <div className="bg-amber-50 p-6 ring-1 ring-amber-200 space-y-3">
              <div className="flex items-center gap-2 text-base font-extrabold text-amber-950">
                <Clock className="h-5 w-5 text-amber-700" />
                Čekáme na potvrzení dostupnosti od majitele
              </div>
              <p className="text-sm text-amber-900 leading-relaxed">
                Termín jsme pro vás dočasně podrželi a zatím nic neplatíte. Jakmile majitel jedním
                klikem potvrdí volno, na této stránce se automaticky zobrazí QR kód pro úhradu
                rezervační zálohy ({formatCzk(data.deposit_amount)}) a odkaz vám přijde i na
                e-mail.
              </p>
              {data.owner_expires_at && (
                <div className="pt-2 text-sm font-bold text-amber-950 tabular-nums">
                  Zbývající čas majitele: {formatCountdown(data.owner_expires_at, nowMs)} (do{' '}
                  {formatDateTimeCz(data.owner_expires_at)})
                </div>
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#FAF9F6] p-4 ring-1 ring-stone-200/70">
              <p className="text-xs text-zinc-500">
                Stav se automaticky kontroluje každých 15 sekund. Poslední kontrola: {lastCheck}.
              </p>
              {!confirmCancel ? (
                <button
                  type="button"
                  onClick={() => setConfirmCancel(true)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-600 hover:text-red-700 cursor-pointer shrink-0"
                >
                  <XCircle className="h-4 w-4" />
                  Zrušit poptávku a uvolnit termín
                </button>
              ) : (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={cancelling}
                    onClick={() => void handleSelfCancel()}
                    className="bg-red-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-60 cursor-pointer"
                  >
                    {cancelling ? 'Ruším' : 'Ano, uvolnit termín'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmCancel(false)}
                    className="bg-white px-3 py-1.5 text-xs font-bold text-zinc-700 ring-1 ring-stone-200 hover:bg-stone-100 cursor-pointer"
                  >
                    Ponechat
                  </button>
                </div>
              )}
            </div>
            {cancelError && (
              <div className="bg-red-50 p-3 text-xs font-semibold text-red-800 ring-1 ring-red-200">
                {cancelError}
              </div>
            )}
          </div>
        )}

        {/* State: waiting_payment (SPD QR for rezervační záloha) */}
        {data.status === 'waiting_payment' && data.spd_payload && (
          <div className="space-y-6">
            <div className="bg-[#161A18] p-5 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-[#00B86B]">
                  {data.booking_mode === 'instant'
                    ? 'Termín je ověřený v kalendáři'
                    : 'Majitel potvrdil volný termín'}
                </div>
                <div className="mt-1 text-lg font-extrabold tabular-nums">
                  Uhraďte rezervační zálohu ({formatCzk(data.deposit_amount)})
                </div>
                <div className="mt-1 text-xs text-zinc-300">
                  Splatnost do {formatDateTimeCz(data.payment_expires_at)} (noční pauza 21:00 až
                  08:00 se nezapočítává).
                </div>
              </div>
              <div className="bg-white/10 px-4 py-3 text-center shrink-0">
                <div className="text-[11px] font-semibold text-zinc-300">Zbývá k úhradě</div>
                <div className="text-2xl font-extrabold text-white tabular-nums">
                  {formatCountdown(data.payment_expires_at, nowMs)}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-12 items-center">
              <div className="md:col-span-5 flex flex-col items-center bg-[#FAF9F6] p-5 ring-1 ring-stone-200/80">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt="Platební QR kód SPD"
                    className="h-56 w-56 bg-white p-2 shadow-sm"
                  />
                ) : (
                  <div className="flex h-56 w-56 items-center justify-center bg-white text-xs text-zinc-500">
                    Generuji QR kód
                  </div>
                )}
                <div className="mt-3 text-center text-xs font-semibold text-zinc-600">
                  Naskenujte v mobilním bankovnictví (okamžitá platba)
                </div>
              </div>

              <div className="md:col-span-7 space-y-2.5">
                <h2 className="text-sm font-extrabold text-[#161A18]">
                  Údaje pro bankovní převod (rezervační záloha)
                </h2>

                {[
                  { key: 'account', label: 'Číslo účtu', value: data.bank_account_cz },
                  { key: 'iban', label: 'IBAN', value: data.bank_iban },
                  {
                    key: 'amount',
                    label: 'Částka k úhradě (rezervační záloha)',
                    value: `${data.deposit_amount} Kč`,
                    copyVal: String(data.deposit_amount),
                  },
                  {
                    key: 'vs',
                    label: 'Variabilní symbol',
                    value: data.variable_symbol || '',
                  },
                  {
                    key: 'msg',
                    label: 'Zpráva pro příjemce',
                    value: `ZAIN.CZ REZERVACE ${data.variable_symbol || ''}`.trim(),
                  },
                ].map((row) => (
                  <div
                    key={row.key}
                    className="flex items-center justify-between gap-3 bg-[#FAF9F6] px-4 py-2.5 ring-1 ring-stone-200/70"
                  >
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-zinc-500">{row.label}</div>
                      <div className="text-sm font-extrabold text-[#161A18] tabular-nums truncate">
                        {row.value}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void copyText(row.key, row.copyVal || row.value)}
                      className="inline-flex shrink-0 items-center gap-1 bg-white px-2.5 py-1.5 text-xs font-bold text-zinc-700 ring-1 ring-stone-200 hover:bg-stone-100 cursor-pointer"
                    >
                      {copiedField === row.key ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[#00B86B]" />
                          Hotovo
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Kopírovat
                        </>
                      )}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="border-t border-stone-200 pt-5 text-xs text-zinc-600 leading-relaxed space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-extrabold text-sm text-[#161A18]">
                  Storno podmínky a garance
                </span>
                <span className="font-semibold text-zinc-700 tabular-nums">
                  Doplatek majiteli: <strong className="text-[#161A18]">{formatCzk(data.remaining_amount)}</strong>
                </span>
              </div>
              <ul className="space-y-2">
                {CANCELLATION_RULES.map((rule) => (
                  <li key={rule.id} className="flex items-start gap-2.5">
                    <Check className="h-4 w-4 text-[#009E5B] shrink-0 mt-0.5" />
                    <span>
                      <strong className="font-bold text-[#161A18]">{rule.title}:</strong>{' '}
                      {rule.detail}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <p className="text-[11px] text-zinc-500">
                Stav platby kontrolujeme automaticky každých 15 sekund. Poslední kontrola:{' '}
                {lastCheck}.
              </p>
              {!confirmCancel ? (
                <button
                  type="button"
                  onClick={() => setConfirmCancel(true)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-500 hover:text-red-700 cursor-pointer shrink-0"
                >
                  <XCircle className="h-4 w-4" />
                  Rozmyslel jsem si to, uvolnit termín
                </button>
              ) : (
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs font-semibold text-zinc-700">Opravdu zrušit?</span>
                  <button
                    type="button"
                    disabled={cancelling}
                    onClick={() => void handleSelfCancel()}
                    className="bg-red-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-60 cursor-pointer"
                  >
                    {cancelling ? 'Ruším' : 'Ano, zrušit'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmCancel(false)}
                    className="bg-white px-3 py-1.5 text-xs font-bold text-zinc-700 ring-1 ring-stone-200 hover:bg-stone-100 cursor-pointer"
                  >
                    Zpět
                  </button>
                </div>
              )}
            </div>
            {cancelError && (
              <div className="bg-red-50 p-3 text-xs font-semibold text-red-800 ring-1 ring-red-200">
                {cancelError}
              </div>
            )}
          </div>
        )}

        {/* State: paid (or legacy confirmed) */}
        {isPaid && data.unlocked_contacts && (
          <div className="space-y-6">
            <div className="bg-emerald-50 p-6 ring-1 ring-emerald-200 flex items-start gap-4">
              <CheckCircle2 className="h-7 w-7 text-[#009E5B] shrink-0 mt-0.5" />
              <div>
                <h2 className="text-lg font-extrabold text-emerald-950">
                  {hasBookingFee
                    ? 'Rezervační záloha je uhrazena, termín je váš'
                    : 'Rezervace je potvrzená, termín je váš'}
                </h2>
                <p className="mt-1 text-sm text-emerald-900">
                  {data.paid_at ? `Spárováno dne ${formatDateTimeCz(data.paid_at)}. ` : ''}
                  Termín jsme automaticky zablokovali v kalendáři objektu a odemkli jsme vám přesnou
                  adresu i přímý kontakt na majitele.
                </p>
              </div>
            </div>

            <div className="bg-[#FAF9F6] p-6 ring-1 ring-stone-200 space-y-4">
              <h3 className="text-base font-extrabold text-[#161A18]">
                Přesná adresa objektu a přímý kontakt na majitele
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div className="space-y-1">
                  <div className="text-xs font-bold text-zinc-500">Název objektu</div>
                  <div className="font-extrabold text-[#161A18]">
                    {data.unlocked_contacts.private_name}
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="text-xs font-bold text-zinc-500">Přesná adresa</div>
                  <div className="font-semibold text-[#161A18] inline-flex items-center gap-1.5">
                    <BrandPin className="h-4 w-3.5 text-[#00B86B]" />
                    {data.unlocked_contacts.private_address}
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="text-xs font-bold text-zinc-500">Příjezd a odjezd</div>
                  <div className="font-semibold text-[#161A18] tabular-nums">
                    Příjezd od {data.checkin_time || '15:00'} • Odjezd do{' '}
                    {data.checkout_time || '10:00'}
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="text-xs font-bold text-zinc-500">Majitel objektu</div>
                  <div className="font-bold text-[#161A18]">
                    {data.unlocked_contacts.owner_name}
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="text-xs font-bold text-zinc-500">Telefon majitele</div>
                  <a
                    href={`tel:${data.unlocked_contacts.owner_phone.replace(/\s+/g, '')}`}
                    className="font-bold text-[#009E5B] hover:underline inline-flex items-center gap-1.5"
                  >
                    <Phone className="h-4 w-4" />
                    {data.unlocked_contacts.owner_phone}
                  </a>
                </div>

                <div className="space-y-1">
                  <div className="text-xs font-bold text-zinc-500">E-mail majitele</div>
                  <a
                    href={`mailto:${data.unlocked_contacts.owner_email}`}
                    className="font-semibold text-[#161A18] hover:underline inline-flex items-center gap-1.5"
                  >
                    <Mail className="h-4 w-4 text-zinc-500" />
                    {data.unlocked_contacts.owner_email}
                  </a>
                </div>

                {data.unlocked_contacts.owner_url && (
                  <div className="space-y-1 sm:col-span-2">
                    <div className="text-xs font-bold text-zinc-500">Web objektu</div>
                    <a
                      href={data.unlocked_contacts.owner_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-[#161A18] hover:underline inline-flex items-center gap-1.5 break-all"
                    >
                      <Globe className="h-4 w-4 text-zinc-500 shrink-0" />
                      {data.unlocked_contacts.owner_url}
                    </a>
                  </div>
                )}
              </div>

              <div className="pt-4 border-t border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-sm space-y-0.5 tabular-nums">
                  <div>
                    <span className="text-zinc-600">
                      {hasBookingFee ? 'Doplatek přímo majiteli: ' : 'Platba přímo majiteli: '}
                    </span>
                    <strong className="text-lg font-extrabold text-[#161A18]">
                      {formatCzk(hasBookingFee ? data.remaining_amount : data.total_price)}
                    </strong>
                  </div>
                  <div className="text-xs text-zinc-600">
                    Zbytek ceny pobytu si domluvíte a uhradíte napřímo majiteli.
                  </div>
                  {hasBookingFee && (
                    <div className="text-xs font-semibold text-[#009E5B]">
                      Rezervační záloha ({formatCzk(data.deposit_amount)}) již uhrazena
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onNavigate(`/doklad?token=${encodeURIComponent(token)}`)}
                  className="inline-flex items-center justify-center gap-2 bg-[#00B86B] px-5 py-3.5 text-sm font-extrabold text-white hover:bg-[#009E5B] transition-colors cursor-pointer"
                >
                  <FileText className="h-4 w-4" />
                  Stáhnout / vytisknout voucher (PDF)
                </button>
              </div>
            </div>

            <div className="bg-white p-4 ring-1 ring-stone-200/80 flex items-start gap-2.5 text-xs text-zinc-600 leading-relaxed">
              <ShieldCheck className="h-4 w-4 text-[#009E5B] shrink-0 mt-0.5" />
              <span>
                <strong className="font-bold text-[#161A18]">Storno a garance pobytu:</strong>{' '}
                Detaily příjezdu, předání klíčů i případnou změnu termínu domlouváte napřímo s
                majitelem. Pokud by majitel pobyt nemohl poskytnout, zain.cz vám vrátí uhrazenou
                zálohu do 24 hodin.
              </span>
            </div>
          </div>
        )}

        {/* Expired / Rejected / Cancelled */}
        {isClosed && (
          <div className="bg-stone-100 p-6 text-center space-y-3">
            <h2 className="text-lg font-extrabold text-[#161A18]">
              {data.status === 'rejected_owner'
                ? 'Majitel nahlásil, že termín je již obsazený'
                : data.status === 'expired_owner'
                  ? 'Majitel nestihl potvrdit dostupnost v limitu'
                  : data.status === 'expired_payment'
                    ? 'Lhůta pro úhradu platby vypršela'
                    : 'Rezervaci jsme zrušili a termín uvolnili'}
            </h2>
            <p className="text-sm text-zinc-600">
              Nic jste neplatili a můžete si ihned vybrat jiný volný last minute termín.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="mt-2 bg-[#161A18] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#00B86B] cursor-pointer"
            >
              Prohlédnout volné termíny
            </button>
          </div>
        )}

        {/* Live Support Reassurance */}
        <div className="border-t border-stone-200 pt-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-zinc-600">
          <div className="flex items-center gap-2.5">
            <Phone className="h-4 w-4 shrink-0 text-[#00B86B]" />
            <span>Potřebujete poradit s QR platbou nebo rezervací? Jsme tu {SUPPORT_HOURS}.</span>
          </div>
          <a
            href={SUPPORT_PHONE_HREF}
            className="font-extrabold text-[#161A18] hover:text-[#00B86B] whitespace-nowrap tabular-nums"
          >
            {SUPPORT_PHONE}
          </a>
        </div>
      </div>
    </main>
  );
}
