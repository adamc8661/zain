import { ArrowLeft, ArrowRight, CheckCircle2, Lock, Send } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  DEMAND_ANNUAL_PASS_CZK,
  DEMAND_CREDITS_PACK_COUNT,
  DEMAND_CREDITS_PACK_CZK,
  formatCzk,
  formatDateRangeCz,
  formatNightsCz,
  formatPeopleCz,
  formatPetsCz,
  type DemandRespondPayload,
} from '../shared/types';

interface DemandRespondPageProps {
  token: string;
  onNavigate: (path: string) => void;
}

export function DemandRespondPage({ token, onNavigate }: DemandRespondPageProps) {
  const [payload, setPayload] = useState<DemandRespondPayload | null>(null);
  const [loading, setLoading] = useState(Boolean(token));
  const [error, setError] = useState('');

  const [priceCzk, setPriceCzk] = useState('');
  const [propertyUrl, setPropertyUrl] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [upgradingPlan, setUpgradingPlan] = useState<'annual' | 'credits_5' | null>(null);

  const loadData = useCallback(async () => {
    if (!token) {
      setLoading(false);
      setError('Chybí odkaz pro odpověď na poptávku.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/demands/respond/${encodeURIComponent(token)}`);
      const data = (await res.json()) as DemandRespondPayload & { error?: string };
      if (!res.ok || !data.demand) {
        throw new Error(data.error || 'Odkaz pro odpověď není platný.');
      }
      setPayload(data);
      const suggested = Math.min(
        data.demand.budget_czk,
        Math.max(3000, Math.round((data.owner.default_night_price * data.demand.nights) / 100) * 100)
      );
      setPriceCzk((prev) => prev || String(suggested));
      setPropertyUrl((prev) => prev || data.owner.owner_url || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nepodařilo se načíst poptávku.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setSubmitError('');
    setSubmitting(true);
    try {
      const res = await fetch(`/api/demands/respond/${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          price_czk: Number(priceCzk),
          property_url: propertyUrl.trim(),
          message: message.trim(),
        }),
      });
      const data = (await res.json()) as {
        message?: string;
        error?: string;
        payload?: DemandRespondPayload;
      };
      if (!res.ok) {
        setSubmitError(data.error || 'Nabídku se nepodařilo odeslat.');
        if (res.status === 402) void loadData();
        return;
      }
      if (data.payload) setPayload(data.payload);
      setSuccessMsg(data.message || 'Nabídku jsme odeslali hostovi.');
    } catch {
      setSubmitError('Nepodařilo se spojit se serverem.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpgrade = async (plan: 'annual' | 'credits_5') => {
    if (!token) return;
    setUpgradingPlan(plan);
    setSubmitError('');
    try {
      const res = await fetch(`/api/demands/respond/${encodeURIComponent(token)}/upgrade`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan }),
      });
      const data = (await res.json()) as {
        message?: string;
        error?: string;
        payload?: DemandRespondPayload;
      };
      if (!res.ok) {
        setSubmitError(data.error || 'Aktivace tarifu se nezdařila.');
        return;
      }
      if (data.payload) setPayload(data.payload);
      setSuccessMsg(data.message || 'Tarif je aktivní.');
    } catch {
      setSubmitError('Chyba připojení k serveru.');
    } finally {
      setUpgradingPlan(null);
    }
  };

  if (loading) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
        <div className="h-72 animate-pulse bg-stone-100" />
      </main>
    );
  }

  if (error || !payload) {
    return (
      <main className="mx-auto max-w-xl px-4 py-16 text-center space-y-4">
        <h1 className="text-2xl font-extrabold text-[#161A18]">Poptávka není dostupná</h1>
        <p className="text-sm text-zinc-600">{error || 'Zkontrolujte prosím odkaz ze zprávy.'}</p>
        <button
          type="button"
          onClick={() => onNavigate('/poptavky')}
          className="inline-flex items-center gap-2 bg-[#161A18] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#00B86B] cursor-pointer"
        >
          Zpět na poptávky
        </button>
      </main>
    );
  }

  const { demand, owner, already_responded: alreadyResponded, existing_offer: existingOffer } =
    payload;
  const remainingSlots = Math.max(0, demand.max_responses - demand.responses_count);
  const isClosed = demand.status !== 'open' || remainingSlots === 0;
  const freeLeft = Math.max(0, owner.free_leads_limit - owner.free_leads_used);

  const quotaText =
    owner.demand_plan === 'annual'
      ? 'Roční členství aktivní'
      : freeLeft > 0
        ? `Zbývá ${freeLeft} ze ${owner.free_leads_limit} odpovědí zdarma`
        : owner.lead_credits > 0
          ? `Zůstatek: ${owner.lead_credits} ${owner.lead_credits === 1 ? 'kredit' : 'kredity'}`
          : 'Zkušební odpovědi jsou vyčerpány';

  return (
    <main className="mx-auto max-w-2xl px-4 py-10 sm:px-6 space-y-6">
      <button
        type="button"
        onClick={() => onNavigate('/poptavky')}
        className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-600 hover:text-[#161A18] cursor-pointer"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Zpět na poptávky
      </button>

      {/* Demand Summary */}
      <section className="border border-stone-200 bg-[#FAF9F6] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-600">
          <span>
            Odpovídáte za <strong className="text-[#161A18]">{owner.property_name}</strong>
          </span>
          <span className="font-bold text-[#009E5B] tabular-nums">
            {isClosed
              ? 'Uzavřeno'
              : `Zbývá ${remainingSlots} z ${demand.max_responses} míst`}
          </span>
        </div>

        <h1 className="text-2xl font-extrabold tracking-tight text-[#161A18]">
          {demand.region} • {formatDateRangeCz(demand.date_from, demand.date_to)}
        </h1>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-zinc-700 tabular-nums">
          <span>{formatNightsCz(demand.nights)}</span>
          <span aria-hidden="true" className="font-extrabold text-zinc-400">•</span>
          <span>
            {formatPeopleCz(demand.guests_count)}
            {demand.pets_count > 0 ? ` + ${formatPetsCz(demand.pets_count)}` : ''}
          </span>
          <span aria-hidden="true" className="font-extrabold text-zinc-400">•</span>
          <span>
            Rozpočet <strong className="text-[#161A18]">{formatCzk(demand.budget_czk)}</strong>
          </span>
        </div>

        {demand.note && (
          <p className="border-t border-stone-200 pt-3 text-sm text-zinc-700 leading-relaxed">
            {demand.note}
          </p>
        )}

        {demand.tags.length > 0 && (
          <div className="text-xs text-zinc-500">{demand.tags.join(' • ')}</div>
        )}
      </section>

      {successMsg && (
        <div className="border border-emerald-200 bg-emerald-50 p-4 text-sm font-bold text-emerald-950 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-[#009E5B] shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Action Area */}
      {alreadyResponded && existingOffer ? (
        <section className="border border-stone-200 bg-white p-6 space-y-4">
          <div className="inline-flex items-center gap-2 text-sm font-bold text-[#009E5B]">
            <CheckCircle2 className="h-4 w-4" />
            Nabídku jsme odeslali hostovi
          </div>
          <div className="flex flex-wrap gap-8 border-t border-stone-100 pt-4 text-sm">
            <div>
              <div className="text-xs text-zinc-500">Cena</div>
              <div className="mt-0.5 text-lg font-extrabold text-[#161A18] tabular-nums">
                {formatCzk(existingOffer.price_czk)}
              </div>
            </div>
            {existingOffer.property_url && (
              <div>
                <div className="text-xs text-zinc-500">Odkaz</div>
                <div className="mt-0.5 font-semibold text-[#161A18] break-all">
                  {existingOffer.property_url}
                </div>
              </div>
            )}
          </div>
          {existingOffer.message && (
            <p className="text-sm text-zinc-600">{existingOffer.message}</p>
          )}
          <button
            type="button"
            onClick={() => onNavigate('/poptavky')}
            className="inline-flex items-center gap-2 bg-[#161A18] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#00B86B] cursor-pointer"
          >
            Další poptávky
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </section>
      ) : isClosed ? (
        <section className="border border-stone-200 bg-white p-6 space-y-3">
          <h2 className="text-lg font-extrabold text-[#161A18]">Poptávka je už uzavřená</h2>
          <p className="text-sm text-zinc-600">
            Každou poptávku po {demand.max_responses}. nabídce uzavíráme. O dalších poptávkách z
            vaší oblasti vám dáme vědět.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/poptavky')}
            className="inline-flex items-center gap-2 bg-[#161A18] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#00B86B] cursor-pointer"
          >
            Otevřené poptávky
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </section>
      ) : payload.needs_upgrade ? (
        <section className="border border-stone-200 bg-white p-6 space-y-5">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-600">
              <Lock className="h-3.5 w-3.5 text-[#00B86B]" />
              {quotaText}
            </div>
            <h2 className="text-xl font-extrabold text-[#161A18]">
              Pro další odpovědi vyberte tarif
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="border border-[#161A18] bg-[#161A18] text-white p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="text-sm font-bold">Roční členství</div>
                <div className="mt-1 text-2xl font-extrabold tabular-nums">
                  {formatCzk(DEMAND_ANNUAL_PASS_CZK)}{' '}
                  <span className="text-xs font-normal text-stone-300">/ rok</span>
                </div>
                <p className="mt-2 text-xs text-stone-300">
                  Neomezené odpovědi po celý rok na jednu fakturu.
                </p>
              </div>
              <button
                type="button"
                disabled={upgradingPlan !== null}
                onClick={() => void handleUpgrade('annual')}
                className="w-full bg-[#00B86B] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#009E5B] disabled:opacity-60 cursor-pointer"
              >
                {upgradingPlan === 'annual' ? 'Aktivuji...' : 'Aktivovat roční členství'}
              </button>
            </div>

            <div className="border border-stone-300 bg-[#FAF9F6] p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="text-sm font-bold text-[#161A18]">
                  Balíček {DEMAND_CREDITS_PACK_COUNT} odpovědí
                </div>
                <div className="mt-1 text-2xl font-extrabold text-[#161A18] tabular-nums">
                  {formatCzk(DEMAND_CREDITS_PACK_CZK)}
                </div>
                <p className="mt-2 text-xs text-zinc-600">
                  118 Kč za jednu odeslanou nabídku.
                </p>
              </div>
              <button
                type="button"
                disabled={upgradingPlan !== null}
                onClick={() => void handleUpgrade('credits_5')}
                className="w-full border border-[#161A18] bg-white px-4 py-2.5 text-xs font-bold text-[#161A18] hover:bg-[#161A18] hover:text-white disabled:opacity-60 transition-colors cursor-pointer"
              >
                {upgradingPlan === 'credits_5' ? 'Připisuji...' : 'Dobít 5 kreditů'}
              </button>
            </div>
          </div>

          {submitError && (
            <div className="border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-800">
              {submitError}
            </div>
          )}
        </section>
      ) : (
        <section className="border border-stone-200 bg-white p-6">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg font-extrabold text-[#161A18]">Odeslat nabídku</h2>
              <span className="text-xs text-zinc-500 tabular-nums">{quotaText}</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-zinc-700 mb-1.5">
                  Celková cena za {formatNightsCz(demand.nights)} (Kč)
                </label>
                <input
                  type="number"
                  min={1000}
                  max={500000}
                  step={100}
                  required
                  value={priceCzk}
                  onChange={(e) => setPriceCzk(e.target.value)}
                  className="w-full border border-stone-300 px-3 py-2.5 text-base font-extrabold text-[#161A18] tabular-nums focus:border-[#00B86B] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-zinc-700 mb-1.5">
                  Odkaz na váš objekt
                </label>
                <input
                  type="text"
                  value={propertyUrl}
                  onChange={(e) => setPropertyUrl(e.target.value)}
                  placeholder="https://www.vasechalupa.cz"
                  className="w-full border border-stone-300 px-3 py-2.5 text-sm focus:border-[#00B86B] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-zinc-700 mb-1.5">
                Zpráva hostovi (volitelné)
              </label>
              <textarea
                rows={3}
                maxLength={600}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Termín máme volný, cena je včetně energií a sauny."
                className="w-full border border-stone-300 px-3 py-2.5 text-sm focus:border-[#00B86B] focus:outline-none"
              />
            </div>

            {submitError && (
              <div className="border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-800">
                {submitError}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 bg-[#00B86B] px-6 py-3 text-sm font-bold text-white transition-colors hover:bg-[#009E5B] disabled:opacity-60 cursor-pointer"
            >
              <Send className="h-4 w-4" />
              {submitting ? 'Odesílám...' : 'Poslat nabídku'}
            </button>
          </form>
        </section>
      )}
    </main>
  );
}
