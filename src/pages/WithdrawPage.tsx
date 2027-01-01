import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatDateRangeCz } from '../shared/types';

interface WithdrawPageProps {
  token: string;
  onNavigate: (path: string) => void;
}

interface WithdrawOfferInfo {
  id: number;
  public_title: string;
  private_name: string;
  region: string;
  city: string;
  date_from: string;
  date_to: string;
  status: string;
}

export function WithdrawPage({ token, onNavigate }: WithdrawPageProps) {
  const [offer, setOffer] = useState<WithdrawOfferInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [acting, setActing] = useState(false);
  const [doneMessage, setDoneMessage] = useState('');

  useEffect(() => {
    if (!token) {
      setError('Chybí tajný odkaz pro správu nabídky.');
      setLoading(false);
      return;
    }
    fetch(`/api/withdraw/${encodeURIComponent(token)}`)
      .then(async (res) => {
        const data = (await res.json()) as { offer?: WithdrawOfferInfo; error?: string };
        if (!res.ok || !data.offer) {
          throw new Error(data.error || 'Odkaz není platný.');
        }
        setOffer(data.offer);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Chyba načítání.'))
      .finally(() => setLoading(false));
  }, [token]);

  const handleWithdraw = async () => {
    setActing(true);
    setError('');
    try {
      const res = await fetch(`/api/withdraw/${encodeURIComponent(token)}`, {
        method: 'POST',
      });
      const data = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        setError(data.error || 'Nepodařilo se stáhnout nabídku.');
      } else {
        setDoneMessage(data.message || 'Nabídku jsme okamžitě stáhli z webu.');
        setOffer((prev) => (prev ? { ...prev, status: 'withdrawn' } : prev));
      }
    } catch {
      setError('Nepodařilo se spojit se serverem.');
    } finally {
      setActing(false);
    }
  };

  if (loading) {
    return (
      <main className="mx-auto max-w-xl px-4 py-14">
        <div className="h-60 animate-pulse bg-white ring-1 ring-zinc-200" />
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-xl px-4 py-12 sm:px-6">
      <div className="bg-white p-6 sm:p-8 shadow-sm ring-1 ring-zinc-200 space-y-5">
        {!offer ? (
          <div className="text-center space-y-3">
            <h1 className="text-xl font-extrabold text-[#141518]">Neplatný odkaz</h1>
            <p className="text-sm text-zinc-600">{error}</p>
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="bg-[#141518] px-5 py-2.5 text-sm font-bold text-white"
            >
              Zpět na zain.cz
            </button>
          </div>
        ) : (
          <>
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#00B86B]">
                Rychlá správa nabídky majitelem
              </p>
              <h1 className="mt-1.5 text-2xl font-extrabold text-[#141518]">
                {offer.private_name}
              </h1>
              <p className="mt-1 text-sm text-zinc-600">
                {offer.public_title} ({offer.region}, {offer.city},{' '}
                {formatDateRangeCz(offer.date_from, offer.date_to)})
              </p>
            </div>

            {doneMessage || offer.status === 'withdrawn' ? (
              <div className="bg-emerald-50 p-5 ring-1 ring-emerald-200 flex items-start gap-3">
                <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5" />
                <div className="text-sm font-semibold text-emerald-950">
                  {doneMessage || 'Tuto nabídku jsme už stáhli a na webu se nezobrazuje.'}
                </div>
              </div>
            ) : offer.status === 'sold' ? (
              <div className="bg-zinc-100 p-5 text-sm font-semibold text-zinc-700">
                Tento termín si už host závazně zaplatil, proto jej nelze stáhnout.
              </div>
            ) : (
              <div className="space-y-4">
                <div className="bg-amber-50 p-4 ring-1 ring-amber-200 flex items-start gap-3 text-xs text-amber-950">
                  <AlertTriangle className="h-5 w-5 text-amber-700 shrink-0" />
                  <span>
                    Pokud jste termín obsadili mimo zain.cz, jedním kliknutím jej skryjete z veřejné
                    nabídky a zabráníte dvojí rezervaci.
                  </span>
                </div>

                {error && (
                  <div className="bg-red-50 p-3 text-xs font-semibold text-red-800">
                    {error}
                  </div>
                )}

                <button
                  type="button"
                  disabled={acting}
                  onClick={handleWithdraw}
                  className="w-full bg-[#00B86B] px-5 py-3.5 text-sm font-extrabold text-white hover:bg-[#009E5B] disabled:opacity-60"
                >
                  {acting ? 'Stahuji nabídku' : 'Okamžitě stáhnout termín z webu'}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}
