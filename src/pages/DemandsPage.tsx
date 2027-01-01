import { ArrowRight, CheckCircle2, Lock, Send } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { addDaysIso } from '../shared/dates';
import {
  DEMAND_ANNUAL_PASS_CZK,
  DEMAND_CREDITS_PACK_COUNT,
  DEMAND_CREDITS_PACK_CZK,
  DEMAND_FREE_LEADS_LIMIT,
  DEMAND_MAX_RESPONSES,
  formatCzk,
  formatDateRangeCz,
  formatNightsCz,
  formatPeopleCz,
  formatPetsCz,
  REGIONS,
  type PublicDemand,
} from '../shared/types';

interface DemandsPageProps {
  onNavigate: (path: string) => void;
}

const POPULAR_AREAS = [
  'Kdekoliv v ČR',
  'Beskydy',
  'Krkonoše',
  'Šumava',
  'Jeseníky',
  'Jizerské hory',
  'Český ráj',
  'Krušné hory',
] as const;

const QUICK_TAGS = [
  'Pes povolen',
  'Oplocený pozemek',
  'Vířivka / sauna',
  'Pro rodiny s dětmi',
  'Samota u lesa',
  'Krb / kamna',
] as const;

function diffNights(fromIso: string, toIso: string): number {
  if (!fromIso || !toIso) return 0;
  const a = new Date(`${fromIso}T00:00:00Z`).getTime();
  const b = new Date(`${toIso}T00:00:00Z`).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.max(0, Math.round((b - a) / 86400000));
}

export function DemandsPage({ onNavigate }: DemandsPageProps) {
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);

  // Demand feed state
  const [demands, setDemands] = useState<PublicDemand[]>([]);
  const [loadingFeed, setLoadingFeed] = useState(true);
  const [filterRegion, setFilterRegion] = useState('all');
  const [showClosed, setShowClosed] = useState(false);

  // Guest single-screen form state
  const [region, setRegion] = useState('Beskydy');
  const [dateFrom, setDateFrom] = useState(() => addDaysIso(todayIso, 10));
  const [dateTo, setDateTo] = useState(() => addDaysIso(todayIso, 12));
  const [guestsCount, setGuestsCount] = useState('8');
  const [petsCount, setPetsCount] = useState('0');
  const [budgetCzk, setBudgetCzk] = useState('16000');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [guestName, setGuestName] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  // SMS verification state (shown after submit)
  const [pendingVerify, setPendingVerify] = useState<{
    demandId: number;
    guestToken: string;
    maskedContact: string;
    previewCode?: string;
  } | null>(null);
  const [verifyCode, setVerifyCode] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState('');

  // Compact expandable owner signup state
  const [ownerFormOpen, setOwnerFormOpen] = useState(false);
  const [ownerPropName, setOwnerPropName] = useState('');
  const [ownerRegion, setOwnerRegion] = useState('Beskydy');
  const [ownerCapacity, setOwnerCapacity] = useState('10');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [ownerWebUrl, setOwnerWebUrl] = useState('');
  const [ownerSubmitting, setOwnerSubmitting] = useState(false);
  const [ownerError, setOwnerError] = useState('');
  const [ownerSuccess, setOwnerSuccess] = useState<{
    message: string;
    firstDispatchToken: string | null;
  } | null>(null);

  const loadFeed = useCallback(async () => {
    setLoadingFeed(true);
    try {
      const res = await fetch('/api/demands');
      const data = (await res.json()) as { demands?: PublicDemand[] };
      setDemands(data.demands || []);
    } catch {
      setDemands([]);
    } finally {
      setLoadingFeed(false);
    }
  }, []);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  const nights = useMemo(() => diffNights(dateFrom, dateTo), [dateFrom, dateTo]);
  const parsedGuests = Math.max(1, Math.min(50, Number(guestsCount) || 1));
  const parsedPets = Math.max(0, Math.min(10, Number(petsCount) || 0));
  const numericBudget = Math.max(0, Number(budgetCzk) || 0);
  const perPersonNight = useMemo(() => {
    if (nights < 1 || parsedGuests < 1 || numericBudget < 1) return 0;
    return Math.round(numericBudget / (nights * parsedGuests));
  }, [numericBudget, nights, parsedGuests]);

  const feedRegions = useMemo(() => {
    const set = new Set<string>();
    for (const d of demands) {
      if (d.region) set.add(d.region);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'cs'));
  }, [demands]);

  const visibleDemands = useMemo(() => {
    return demands.filter((d) => {
      const isOpen = d.status === 'open' && d.responses_count < d.max_responses;
      if (!showClosed && !isOpen) return false;
      if (filterRegion !== 'all' && d.region !== filterRegion) return false;
      return true;
    });
  }, [demands, filterRegion, showClosed]);

  const openCount = useMemo(
    () => demands.filter((d) => d.status === 'open' && d.responses_count < d.max_responses).length,
    [demands]
  );

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const handleSubmitDemand = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (nights < 2) {
      setFormError('Minimální délka pobytu jsou 2 noci.');
      return;
    }
    if (numericBudget < 2000) {
      setFormError('Zadejte rozpočet alespoň 2 000 Kč.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/demands', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          region,
          date_from: dateFrom,
          date_to: dateTo,
          guests_count: parsedGuests,
          pets_count: parsedPets,
          budget_czk: numericBudget,
          tags: selectedTags,
          note,
          guest_name: guestName,
          guest_email: guestEmail,
          guest_phone: guestPhone,
        }),
      });
      const data = (await res.json()) as {
        demand_id?: number;
        guest_token?: string;
        masked_contact?: string;
        preview_code?: string;
        error?: string;
      };
      if (!res.ok || !data.demand_id || !data.guest_token) {
        setFormError(data.error || 'Poptávku se nepodařilo odeslat.');
        return;
      }
      setPendingVerify({
        demandId: data.demand_id,
        guestToken: data.guest_token,
        maskedContact: data.masked_contact || guestPhone,
        previewCode: data.preview_code,
      });
      setVerifyCode('');
      setVerifyError('');
    } catch {
      setFormError('Nepodařilo se spojit se serverem.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyCode = async (e: FormEvent) => {
    e.preventDefault();
    if (!pendingVerify) return;
    setVerifyError('');
    setVerifying(true);
    try {
      const res = await fetch(`/api/demands/${pendingVerify.demandId}/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: verifyCode.trim() }),
      });
      const data = (await res.json()) as { guest_token?: string; error?: string };
      if (!res.ok || !data.guest_token) {
        setVerifyError(data.error || 'Ověřovací kód nesouhlasí.');
        return;
      }
      onNavigate(`/poptavka?token=${encodeURIComponent(data.guest_token)}`);
    } catch {
      setVerifyError('Chyba připojení k serveru.');
    } finally {
      setVerifying(false);
    }
  };

  const handleQuickOwnerSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setOwnerError('');
    setOwnerSuccess(null);
    setOwnerSubmitting(true);
    try {
      const res = await fetch('/api/demands/quick-owner', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          property_name: ownerPropName,
          region: ownerRegion,
          capacity: Number(ownerCapacity) || 8,
          owner_email: ownerEmail,
          owner_phone: ownerPhone,
          owner_url: ownerWebUrl,
          tags: [],
        }),
      });
      const data = (await res.json()) as {
        message?: string;
        first_dispatch_token?: string | null;
        error?: string;
      };
      if (!res.ok) {
        setOwnerError(data.error || 'Registraci se nepodařilo uložit.');
        return;
      }
      setOwnerSuccess({
        message: data.message || 'Hotovo. Poptávky z vaší oblasti vám budeme posílat na e-mail.',
        firstDispatchToken: data.first_dispatch_token || null,
      });
      setOwnerPropName('');
      setOwnerEmail('');
      setOwnerPhone('');
      setOwnerWebUrl('');
      void loadFeed();
    } catch {
      setOwnerError('Nepodařilo se spojit se serverem.');
    } finally {
      setOwnerSubmitting(false);
    }
  };

  return (
    <main className="bg-white">
      {/* 1. Single-screen Demand Form */}
      <section className="border-b border-stone-200 bg-[#FAF9F6]">
        <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:py-12">
          <div className="mb-7 max-w-2xl">
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[#161A18] [text-wrap:balance]">
              Poptávka ubytování
            </h1>
            <p className="mt-2 text-sm sm:text-base text-zinc-600 leading-relaxed">
              Napište, co hledáte. Poptávku pošleme objektům v oblasti a po {DEMAND_MAX_RESPONSES}{' '}
              nabídkách ji uzavřeme.
            </p>
          </div>

          <div className="border border-stone-200 bg-white p-6 sm:p-8">
            {pendingVerify ? (
              <div className="space-y-5 max-w-lg">
                <div>
                  <h2 className="text-xl font-extrabold text-[#161A18]">
                    Ověřte poptávku kódem ze zprávy
                  </h2>
                  <p className="mt-1 text-sm text-zinc-600">
                    Kód jsme poslali na{' '}
                    <strong className="text-[#161A18]">{pendingVerify.maskedContact}</strong>. Po
                    zadání poptávku rozešleme majitelům.
                  </p>
                </div>

                {pendingVerify.previewCode && (
                  <div className="flex flex-wrap items-center justify-between gap-3 border border-stone-200 bg-[#FAF9F6] px-4 py-3 text-xs">
                    <span className="text-zinc-700">
                      Testovací kód:{' '}
                      <strong className="text-[#161A18] tabular-nums tracking-wider">
                        {pendingVerify.previewCode}
                      </strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => setVerifyCode(pendingVerify.previewCode || '')}
                      className="border border-stone-300 bg-white px-3 py-1 font-bold text-[#161A18] hover:border-[#161A18] cursor-pointer"
                    >
                      Vyplnit
                    </button>
                  </div>
                )}

                <form onSubmit={handleVerifyCode} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-zinc-700 mb-1.5">
                      6místný kód
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      value={verifyCode}
                      onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="123456"
                      className="w-full border border-stone-300 px-4 py-3 text-lg font-extrabold tracking-[0.3em] text-[#161A18] tabular-nums focus:border-[#00B86B] focus:outline-none"
                    />
                  </div>

                  {verifyError && (
                    <div className="border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-800">
                      {verifyError}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-3">
                    <button
                      type="submit"
                      disabled={verifying || verifyCode.length !== 6}
                      className="inline-flex items-center gap-2 bg-[#00B86B] px-5 py-3 text-sm font-bold text-white hover:bg-[#009E5B] disabled:opacity-50 cursor-pointer"
                    >
                      {verifying ? 'Ověřuji...' : 'Potvrdit a odeslat'}
                      <ArrowRight className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingVerify(null)}
                      className="border border-stone-300 px-4 py-3 text-xs font-bold text-zinc-700 hover:border-[#161A18] hover:text-[#161A18] cursor-pointer"
                    >
                      Upravit
                    </button>
                  </div>
                </form>
              </div>
            ) : (
              <form onSubmit={handleSubmitDemand} className="space-y-5">
                {/* Row 1: Where & When */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-zinc-700 mb-1.5">Oblast</label>
                    <select
                      value={region}
                      onChange={(e) => setRegion(e.target.value)}
                      className="w-full border border-stone-300 bg-white px-3 py-2.5 text-sm text-[#161A18] focus:border-[#00B86B] focus:outline-none"
                    >
                      <optgroup label="Oblíbené oblasti">
                        {POPULAR_AREAS.map((area) => (
                          <option key={area} value={area}>
                            {area}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="Kraje">
                        {REGIONS.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </optgroup>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-zinc-700 mb-1.5">Příjezd</label>
                    <input
                      type="date"
                      required
                      min={todayIso}
                      value={dateFrom}
                      onChange={(e) => {
                        const nextFrom = e.target.value;
                        setDateFrom(nextFrom);
                        if (nextFrom && diffNights(nextFrom, dateTo) < 2) {
                          setDateTo(addDaysIso(nextFrom, 2));
                        }
                      }}
                      className="w-full border border-stone-300 px-3 py-2.5 text-sm tabular-nums focus:border-[#00B86B] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-zinc-700 mb-1.5">
                      Odjezd {nights >= 2 ? `(${formatNightsCz(nights)})` : ''}
                    </label>
                    <input
                      type="date"
                      required
                      min={addDaysIso(dateFrom || todayIso, 2)}
                      value={dateTo}
                      onChange={(e) => setDateTo(e.target.value)}
                      className="w-full border border-stone-300 px-3 py-2.5 text-sm tabular-nums focus:border-[#00B86B] focus:outline-none"
                    />
                  </div>
                </div>

                {/* Row 2: Guests, Pets, Budget */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-zinc-700 mb-1.5">
                      Počet osob
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      required
                      value={guestsCount}
                      onChange={(e) => setGuestsCount(e.target.value)}
                      className="w-full border border-stone-300 px-3 py-2.5 text-sm tabular-nums focus:border-[#00B86B] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-zinc-700 mb-1.5">Psi</label>
                    <select
                      value={petsCount}
                      onChange={(e) => {
                        const val = e.target.value;
                        setPetsCount(val);
                        if (Number(val) > 0 && !selectedTags.includes('Pes povolen')) {
                          setSelectedTags((prev) => [...prev, 'Pes povolen']);
                        }
                      }}
                      className="w-full border border-stone-300 bg-white px-3 py-2.5 text-sm text-[#161A18] focus:border-[#00B86B] focus:outline-none"
                    >
                      <option value="0">Bez psa</option>
                      <option value="1">1 pes</option>
                      <option value="2">2 psi</option>
                      <option value="3">3 a více psů</option>
                    </select>
                  </div>
                  <div>
                    <div className="flex items-baseline justify-between gap-2 mb-1.5">
                      <label className="text-xs font-bold text-zinc-700">Rozpočet (Kč)</label>
                      {perPersonNight > 0 && (
                        <span className="text-[11px] text-zinc-500 tabular-nums">
                          {formatCzk(perPersonNight)} / os. / noc
                        </span>
                      )}
                    </div>
                    <input
                      type="number"
                      min={2000}
                      max={500000}
                      step={500}
                      required
                      value={budgetCzk}
                      onChange={(e) => setBudgetCzk(e.target.value)}
                      className="w-full border border-stone-300 px-3 py-2.5 text-sm font-bold text-[#161A18] tabular-nums focus:border-[#00B86B] focus:outline-none"
                    />
                  </div>
                </div>

                {/* Row 3: Note + 6 optional quick requirements */}
                <div className="space-y-2.5">
                  <label className="block text-xs font-bold text-zinc-700">
                    Poznámka (volitelné)
                  </label>
                  <textarea
                    rows={2}
                    maxLength={500}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Např. celá chata pro dvě rodiny, oplocená zahrada nebo sauna výhodou."
                    className="w-full border border-stone-300 px-3 py-2.5 text-sm focus:border-[#00B86B] focus:outline-none"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_TAGS.map((tag) => {
                      const active = selectedTags.includes(tag);
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => toggleTag(tag)}
                          className={`px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                            active
                              ? 'bg-[#161A18] text-white'
                              : 'border border-stone-200 bg-[#FAF9F6] text-zinc-700 hover:border-[#161A18]'
                          }`}
                        >
                          {tag}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Row 4: Contact */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-stone-200 pt-5">
                  <div>
                    <label className="block text-xs font-bold text-zinc-700 mb-1.5">Jméno</label>
                    <input
                      type="text"
                      required
                      value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                      placeholder="Jan Novák"
                      className="w-full border border-stone-300 px-3 py-2.5 text-sm focus:border-[#00B86B] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-zinc-700 mb-1.5">E-mail</label>
                    <input
                      type="email"
                      required
                      value={guestEmail}
                      onChange={(e) => setGuestEmail(e.target.value)}
                      placeholder="jan@email.cz"
                      className="w-full border border-stone-300 px-3 py-2.5 text-sm focus:border-[#00B86B] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-zinc-700 mb-1.5">Telefon</label>
                    <input
                      type="tel"
                      required
                      value={guestPhone}
                      onChange={(e) => setGuestPhone(e.target.value)}
                      placeholder="+420 777 123 456"
                      className="w-full border border-stone-300 px-3 py-2.5 text-sm tabular-nums focus:border-[#00B86B] focus:outline-none"
                    />
                  </div>
                </div>

                {formError && (
                  <div className="border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-800">
                    {formError}
                  </div>
                )}

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                  <p className="text-xs text-zinc-500 flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                    Kontakty nezveřejňujeme. Poptávku potvrdíte SMS kódem.
                  </p>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center justify-center gap-2 bg-[#00B86B] px-6 py-3 text-sm font-bold text-white transition-colors hover:bg-[#009E5B] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Send className="h-4 w-4" />
                    {submitting ? 'Odesílám...' : 'Odeslat poptávku'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </section>

      {/* 2. Clean Scannable List of Open Demands */}
      <section className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5">
          <div className="flex items-baseline gap-2.5">
            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#161A18]">
              Aktuální poptávky
            </h2>
            <span className="text-xs font-semibold text-zinc-500 tabular-nums">
              {openCount} otevřených
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <select
              value={filterRegion}
              onChange={(e) => setFilterRegion(e.target.value)}
              aria-label="Filtrovat podle oblasti"
              className="border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-[#161A18] focus:border-[#00B86B] focus:outline-none"
            >
              <option value="all">Všechny oblasti</option>
              {feedRegions.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>

            <label className="inline-flex items-center gap-1.5 text-zinc-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showClosed}
                onChange={(e) => setShowClosed(e.target.checked)}
                className="accent-[#161A18]"
              />
              I uzavřené
            </label>
          </div>
        </div>

        {loadingFeed ? (
          <div className="space-y-3 border-t border-stone-200 pt-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-24 animate-pulse bg-stone-100" />
            ))}
          </div>
        ) : visibleDemands.length === 0 ? (
          <div className="border-y border-stone-200 py-10 text-center text-sm text-zinc-600">
            V této oblasti teď žádná otevřená poptávka není.
          </div>
        ) : (
          <div className="divide-y divide-stone-200 border-y border-stone-200">
            {visibleDemands.map((d) => {
              const isOpen = d.status === 'open' && d.responses_count < d.max_responses;
              return (
                <article
                  key={d.id}
                  className={`py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                    isOpen ? '' : 'opacity-65'
                  }`}
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-600 tabular-nums">
                      <span className="font-extrabold text-[#161A18]">{d.region}</span>
                      <span aria-hidden="true" className="font-extrabold">•</span>
                      <span>
                        {formatDateRangeCz(d.date_from, d.date_to)} ({formatNightsCz(d.nights)})
                      </span>
                      <span aria-hidden="true" className="font-extrabold">•</span>
                      <span className="font-semibold text-[#161A18]">
                        {formatPeopleCz(d.guests_count)}
                        {d.pets_count > 0 ? ` + ${formatPetsCz(d.pets_count)}` : ''}
                      </span>
                    </div>

                    {d.note && (
                      <p className="text-sm text-zinc-700 leading-relaxed line-clamp-2">
                        {d.note}
                      </p>
                    )}

                    {d.tags.length > 0 && (
                      <div className="text-xs text-zinc-500">{d.tags.join(' • ')}</div>
                    )}
                  </div>

                  <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                    <div className="sm:text-right">
                      <div className="text-base font-extrabold text-[#161A18] tabular-nums">
                        {formatCzk(d.budget_czk)}
                      </div>
                      <div
                        className={`text-xs font-semibold tabular-nums ${
                          isOpen ? 'text-[#009E5B]' : 'text-zinc-500'
                        }`}
                      >
                        {isOpen
                          ? `${d.responses_count} z ${d.max_responses} nabídek`
                          : 'Uzavřeno'}
                      </div>
                    </div>

                    {isOpen && d.demo_dispatch_token ? (
                      <button
                        type="button"
                        onClick={() =>
                          onNavigate(
                            `/nabidnout?token=${encodeURIComponent(d.demo_dispatch_token || '')}`
                          )
                        }
                        className="inline-flex items-center gap-1.5 bg-[#161A18] px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#00B86B] whitespace-nowrap cursor-pointer"
                      >
                        Poslat nabídku
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    ) : isOpen ? (
                      <button
                        type="button"
                        onClick={() => {
                          setOwnerFormOpen(true);
                          document
                            .getElementById('odber-majitele')
                            ?.scrollIntoView({ behavior: 'smooth' });
                        }}
                        className="text-xs font-bold text-[#009E5B] hover:underline whitespace-nowrap cursor-pointer"
                      >
                        Zapnout příjem →
                      </button>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. Quiet Expandable Owner Bar */}
      <section id="odber-majitele" className="border-t border-stone-200 bg-[#FAF9F6] py-10">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-extrabold text-[#161A18]">Pronajímáte ubytování?</h2>
              <p className="mt-1 text-sm text-zinc-600">
                Pošleme vám poptávky z vaší oblasti. První {DEMAND_FREE_LEADS_LIMIT} odpovědi jsou
                zdarma, pak {formatCzk(DEMAND_ANNUAL_PASS_CZK)} / rok nebo{' '}
                {formatCzk(DEMAND_CREDITS_PACK_CZK)} za {DEMAND_CREDITS_PACK_COUNT} odpovědí.
              </p>
            </div>
            {!ownerSuccess && (
              <button
                type="button"
                onClick={() => setOwnerFormOpen((v) => !v)}
                className="bg-[#161A18] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#00B86B] transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
              >
                {ownerFormOpen ? 'Skrýt formulář' : 'Dostávat poptávky'}
              </button>
            )}
          </div>

          {ownerSuccess ? (
            <div className="border border-stone-200 bg-white p-6 space-y-3">
              <div className="inline-flex items-center gap-2 text-sm font-bold text-[#009E5B]">
                <CheckCircle2 className="h-4 w-4" />
                Příjem poptávek je zapnutý
              </div>
              <p className="text-sm text-zinc-600">{ownerSuccess.message}</p>
              <div className="flex flex-wrap gap-3 pt-1">
                {ownerSuccess.firstDispatchToken && (
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate(
                        `/nabidnout?token=${encodeURIComponent(ownerSuccess.firstDispatchToken || '')}`
                      )
                    }
                    className="inline-flex items-center gap-2 bg-[#00B86B] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#009E5B] cursor-pointer"
                  >
                    Odpovědět na první poptávku
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setOwnerSuccess(null);
                    setOwnerFormOpen(false);
                  }}
                  className="border border-stone-300 px-3.5 py-2.5 text-xs font-bold text-[#161A18] hover:border-[#161A18] cursor-pointer"
                >
                  Zavřít
                </button>
              </div>
            </div>
          ) : ownerFormOpen ? (
            <form
              onSubmit={handleQuickOwnerSubmit}
              className="border border-stone-200 bg-white p-6 space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">
                    Název objektu
                  </label>
                  <input
                    type="text"
                    required
                    value={ownerPropName}
                    onChange={(e) => setOwnerPropName(e.target.value)}
                    placeholder="Chalupa Pod Lesem"
                    className="w-full border border-stone-300 px-3 py-2 text-sm focus:border-[#00B86B] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">Oblast</label>
                  <select
                    value={ownerRegion}
                    onChange={(e) => setOwnerRegion(e.target.value)}
                    className="w-full border border-stone-300 bg-white px-3 py-2 text-sm focus:border-[#00B86B] focus:outline-none"
                  >
                    <optgroup label="Oblíbené oblasti">
                      {POPULAR_AREAS.filter((a) => a !== 'Kdekoliv v ČR').map((area) => (
                        <option key={area} value={area}>
                          {area}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Kraje">
                      {REGIONS.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">
                    Kapacita (osob)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    required
                    value={ownerCapacity}
                    onChange={(e) => setOwnerCapacity(e.target.value)}
                    className="w-full border border-stone-300 px-3 py-2 text-sm tabular-nums focus:border-[#00B86B] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">E-mail</label>
                  <input
                    type="email"
                    required
                    value={ownerEmail}
                    onChange={(e) => setOwnerEmail(e.target.value)}
                    placeholder="majitel@chalupa.cz"
                    className="w-full border border-stone-300 px-3 py-2 text-sm focus:border-[#00B86B] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">Telefon</label>
                  <input
                    type="tel"
                    required
                    value={ownerPhone}
                    onChange={(e) => setOwnerPhone(e.target.value)}
                    placeholder="+420 602 123 456"
                    className="w-full border border-stone-300 px-3 py-2 text-sm tabular-nums focus:border-[#00B86B] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">
                    Web objektu (volitelné)
                  </label>
                  <input
                    type="text"
                    value={ownerWebUrl}
                    onChange={(e) => setOwnerWebUrl(e.target.value)}
                    placeholder="https://www.mojechalupa.cz"
                    className="w-full border border-stone-300 px-3 py-2 text-sm focus:border-[#00B86B] focus:outline-none"
                  />
                </div>
              </div>

              {ownerError && (
                <div className="border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-800">
                  {ownerError}
                </div>
              )}

              <button
                type="submit"
                disabled={ownerSubmitting}
                className="inline-flex items-center gap-2 bg-[#00B86B] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#009E5B] disabled:opacity-60 cursor-pointer"
              >
                {ownerSubmitting ? 'Ukládám...' : 'Zapnout příjem poptávek'}
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          ) : null}
        </div>
      </section>
    </main>
  );
}
