import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Mail,
  Phone,
  RefreshCw,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  formatCzk,
  formatDateRangeCz,
  formatNightsCz,
  formatPeopleCz,
  formatPetsCz,
  type DemandGuestPayload,
} from '../shared/types';

interface DemandGuestPageProps {
  token: string;
  onNavigate: (path: string) => void;
}

export function DemandGuestPage({ token, onNavigate }: DemandGuestPageProps) {
  const [payload, setPayload] = useState<DemandGuestPayload | null>(null);
  const [loading, setLoading] = useState(Boolean(token));
  const [error, setError] = useState('');
  const [selectingId, setSelectingId] = useState<number | null>(null);
  const [toast, setToast] = useState('');

  const loadData = useCallback(async () => {
    if (!token) {
      setLoading(false);
      setError('Chybí odkaz k vaší poptávce.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/demands/guest/${encodeURIComponent(token)}`);
      const data = (await res.json()) as DemandGuestPayload & { error?: string };
      if (!res.ok || !data.demand) {
        throw new Error(data.error || 'Poptávku se nepodařilo načíst.');
      }
      setPayload(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chyba načítání poptávky.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSelectOffer = async (offerId: number) => {
    if (!token) return;
    setSelectingId(offerId);
    try {
      const res = await fetch(`/api/demands/guest/${encodeURIComponent(token)}/select`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ offer_id: offerId }),
      });
      const data = (await res.json()) as {
        message?: string;
        payload?: DemandGuestPayload;
      };
      if (res.ok && data.payload) {
        setPayload(data.payload);
        setToast(data.message || 'Nabídku jsme označili jako vybranou.');
      }
    } finally {
      setSelectingId(null);
    }
  };

  if (loading) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <div className="h-72 animate-pulse bg-stone-100" />
      </main>
    );
  }

  if (error || !payload) {
    return (
      <main className="mx-auto max-w-xl px-4 py-16 text-center space-y-4">
        <h1 className="text-2xl font-extrabold text-[#161A18]">Poptávka nebyla nalezena</h1>
        <p className="text-sm text-zinc-600">{error}</p>
        <button
          type="button"
          onClick={() => onNavigate('/poptavky')}
          className="inline-flex items-center gap-2 bg-[#161A18] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#00B86B] cursor-pointer"
        >
          Zadat novou poptávku
        </button>
      </main>
    );
  }

  const { demand, offers, demo_owner_links: demoOwnerLinks } = payload;

  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6 space-y-6">
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => onNavigate('/poptavky')}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-600 hover:text-[#161A18] cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Zpět na poptávky
        </button>
        <button
          type="button"
          onClick={() => void loadData()}
          className="inline-flex items-center gap-1.5 border border-stone-300 bg-white px-3 py-1.5 text-xs font-bold text-[#161A18] hover:border-[#161A18] cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Obnovit
        </button>
      </div>

      {/* Summary */}
      <section className="border border-stone-200 bg-[#FAF9F6] p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-[#009E5B]">
            Oslovili jsme {demand.matched_owners_count} majitelů
          </span>
          <span className="font-bold text-[#161A18] tabular-nums">
            {offers.length} z {demand.max_responses} nabídek
          </span>
        </div>

        <h1 className="text-2xl font-extrabold tracking-tight text-[#161A18]">
          {demand.region} • {formatDateRangeCz(demand.date_from, demand.date_to)}
        </h1>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-zinc-700 tabular-nums">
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

        {demand.tags.length > 0 && (
          <div className="text-xs text-zinc-500">{demand.tags.join(' • ')}</div>
        )}
      </section>

      {toast && (
        <div className="border border-emerald-200 bg-emerald-50 p-4 text-sm font-bold text-emerald-950 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-[#009E5B] shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Received Offers */}
      <section className="space-y-4">
        <h2 className="text-lg font-extrabold text-[#161A18]">
          Nabídky ({offers.length}/{demand.max_responses})
        </h2>

        {offers.length === 0 ? (
          <div className="border border-stone-200 bg-white p-6 text-sm text-zinc-600">
            Jakmile některý z majitelů pošle nabídku, zobrazí se tady a upozorníme vás e-mailem.
          </div>
        ) : (
          <div className="divide-y divide-stone-200 border-y border-stone-200">
            {offers.map((offer) => (
              <article
                key={offer.id}
                className={`py-5 space-y-3 ${offer.is_selected ? 'bg-emerald-50/30 px-4 -mx-4' : ''}`}
              >
                <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
                  <div>
                    <div className="text-xs text-zinc-500">
                      {offer.property_region}
                      {offer.property_city ? `, ${offer.property_city}` : ''}
                      {offer.is_selected ? ' • Vybraná nabídka' : ''}
                    </div>
                    <h3 className="text-lg font-extrabold text-[#161A18]">
                      {offer.property_name}
                    </h3>
                  </div>

                  <div className="text-xl font-extrabold text-[#161A18] tabular-nums shrink-0">
                    {formatCzk(offer.price_czk)}
                  </div>
                </div>

                {offer.message && (
                  <p className="text-sm text-zinc-700 leading-relaxed">{offer.message}</p>
                )}

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-semibold text-zinc-700">
                    <span>{offer.owner_name}</span>
                    <a
                      href={`tel:${offer.owner_phone.replace(/\s+/g, '')}`}
                      className="inline-flex items-center gap-1 text-[#009E5B] hover:underline tabular-nums"
                    >
                      <Phone className="h-3.5 w-3.5" />
                      {offer.owner_phone}
                    </a>
                    <a
                      href={`mailto:${offer.owner_email}`}
                      className="inline-flex items-center gap-1 text-[#161A18] hover:underline"
                    >
                      <Mail className="h-3.5 w-3.5" />
                      {offer.owner_email}
                    </a>
                    {offer.property_url && (
                      <a
                        href={offer.property_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#161A18] hover:text-[#00B86B] hover:underline"
                      >
                        Web
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>

                  {!offer.is_selected && (
                    <button
                      type="button"
                      disabled={selectingId !== null}
                      onClick={() => void handleSelectOffer(offer.id)}
                      className="inline-flex items-center justify-center bg-[#161A18] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#00B86B] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
                    >
                      {selectingId === offer.id ? 'Ukládám...' : 'Vybrat nabídku'}
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Preview helper to test owner reply side */}
      {demoOwnerLinks && demoOwnerLinks.length > 0 && demand.status === 'open' && (
        <section className="border border-stone-200 bg-[#FAF9F6] p-5 space-y-2.5">
          <div className="text-xs font-bold text-zinc-600">
            Vyzkoušet odpověď z pohledu majitele
          </div>
          <div className="flex flex-wrap gap-2">
            {demoOwnerLinks.map((link) => (
              <button
                key={link.dispatch_token}
                type="button"
                onClick={() =>
                  onNavigate(`/nabidnout?token=${encodeURIComponent(link.dispatch_token)}`)
                }
                className="inline-flex items-center gap-1.5 border border-stone-300 bg-white px-3 py-1.5 text-xs font-bold text-[#161A18] hover:border-[#00B86B] hover:text-[#009E5B] cursor-pointer"
              >
                {link.property_name}
                {link.responded ? ' • odesláno' : ''}
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
