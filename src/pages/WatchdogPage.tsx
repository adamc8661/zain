import { ArrowRight, Bell, Check, Mail, ShieldCheck, Zap } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { BrandPin } from '../components/BrandLogo';
import { MOOD_TAGS, REGIONS } from '../shared/types';

interface WatchdogPageProps {
  onNavigate: (path: string) => void;
}

const PRESETS = [
  {
    label: 'Wellness víkend do 10 000 Kč',
    region: '',
    mood: 'Wellness a relax',
    maxPrice: '10000',
  },
  {
    label: 'Jižní Morava za vínem',
    region: 'Jihomoravský kraj',
    mood: 'Za vínem a jídlem',
    maxPrice: '9000',
  },
  {
    label: 'Krkonoše a hory u krbu',
    region: 'Královéhradecký kraj',
    mood: 'Krb a atmosféra',
    maxPrice: '12000',
  },
  {
    label: 'Samota v Jižních Čechách',
    region: 'Jihočeský kraj',
    mood: 'Samota v přírodě',
    maxPrice: '10000',
  },
] as const;

export function WatchdogPage({ onNavigate }: WatchdogPageProps) {
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [region, setRegion] = useState('');
  const [mood, setMood] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setSuccessMsg('');
    setErrorMsg('');

    try {
      const res = await fetch('/api/alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim(),
          phone: phone.trim(),
          region,
          mood_tag: mood,
          max_price: maxPrice ? Number(maxPrice) : null,
        }),
      });
      const data = (await res.json()) as { error?: string; message?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Nepodařilo se uložit hlídač termínů.');
      }
      setSuccessMsg(
        data.message ||
          'Hlídač je aktivní. Jakmile přibude odpovídající volný termín, ihned vám pošleme upozornění.'
      );
      setEmail('');
      setPhone('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Nepodařilo se uložit hlídač.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="bg-white">
      {/* Header */}
      <section className="border-b border-stone-200 bg-[#FAF9F6]">
        <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <h1 className="font-editorial text-3xl sm:text-4xl font-bold tracking-tight text-[#161A18]">
              Hlídač volných last minute termínů
            </h1>
            <p className="mt-2.5 text-sm text-zinc-600 leading-relaxed">
              Nejlepší zlevněné chalupy, wellness hotely i glamping mizí během několika hodin.
              Nastavte si preferovaný kraj, styl pobytu a strop ceny a dáme vám vědět hned po
              zveřejnění nového termínu.
            </p>
          </div>
        </div>
      </section>

      {/* Main Content */}
      <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
          {/* Form Column */}
          <div className="lg:col-span-7 border border-stone-200 bg-[#FAF9F6] p-6 sm:p-8">
            <div className="flex items-center justify-between border-b border-stone-200 pb-4">
              <div>
                <h2 className="font-editorial text-2xl font-semibold text-[#161A18]">
                  Nastavení vlastního hlídače
                </h2>
                <p className="mt-1 text-xs text-zinc-500">
                  Zabere 20 sekund. Zdarma a kdykoliv odhlásitelné.
                </p>
              </div>
              <BrandPin className="h-7 w-6 text-[#00B86B]" />
            </div>

            {/* Quick Presets */}
            <div className="mt-5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                Rychlé předvolby
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setRegion(preset.region);
                      setMood(preset.mood);
                      setMaxPrice(preset.maxPrice);
                    }}
                    className="border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#161A18] transition-colors hover:border-[#00B86B] hover:text-[#00B86B] cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-bold text-[#161A18]">
                    Váš e-mail *
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="jmeno@email.cz"
                    className="w-full border border-stone-200 bg-white px-3.5 py-2.5 text-sm text-[#161A18] placeholder:text-zinc-400 focus:border-[#00B86B] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-bold text-[#161A18]">
                    Telefon pro SMS (volitelně)
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+420 777 123 456"
                    className="w-full border border-stone-200 bg-white px-3.5 py-2.5 text-sm text-[#161A18] placeholder:text-zinc-400 focus:border-[#00B86B] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-xs font-bold text-[#161A18]">
                    Preferovaný kraj
                  </label>
                  <select
                    value={region}
                    onChange={(e) => setRegion(e.target.value)}
                    className="w-full border border-stone-200 bg-white px-3 py-2.5 text-xs font-medium text-[#161A18] focus:border-[#00B86B] focus:outline-none"
                  >
                    <option value="">Jakýkoliv v CZ i SK</option>
                    {REGIONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-bold text-[#161A18]">
                    Styl pobytu
                  </label>
                  <select
                    value={mood}
                    onChange={(e) => setMood(e.target.value)}
                    className="w-full border border-stone-200 bg-white px-3 py-2.5 text-xs font-medium text-[#161A18] focus:border-[#00B86B] focus:outline-none"
                  >
                    <option value="">Libovolný styl</option>
                    {MOOD_TAGS.map((tag) => (
                      <option key={tag} value={tag}>
                        {tag}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-bold text-[#161A18]">
                    Max. cena za pobyt (Kč)
                  </label>
                  <input
                    type="number"
                    min={1000}
                    step={500}
                    value={maxPrice}
                    onChange={(e) => setMaxPrice(e.target.value)}
                    placeholder="Např. 10000"
                    className="w-full border border-stone-200 bg-white px-3 py-2.5 text-xs font-medium text-[#161A18] placeholder:text-zinc-400 focus:border-[#00B86B] focus:outline-none tabular-nums"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-3 border-t border-stone-200 pt-4 sm:flex-row sm:items-center sm:justify-between">
                <span className="text-xs text-zinc-500">
                  Posíláme výhradně nově uvolněné termíny se slevou 20 % a více.
                </span>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center justify-center gap-2 bg-[#00B86B] px-6 py-3 text-xs font-bold text-white transition-colors hover:bg-[#009E5B] disabled:opacity-60 whitespace-nowrap cursor-pointer"
                >
                  <Bell className="h-3.5 w-3.5" />
                  {submitting ? 'Ukládám hlídač…' : 'Aktivovat hlídač zdarma'}
                </button>
              </div>

              {successMsg && (
                <div className="flex items-start gap-2.5 border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-emerald-900">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#00B86B]" />
                  <span>{successMsg}</span>
                </div>
              )}
              {errorMsg && (
                <div className="border border-red-200 bg-red-50 p-4 text-xs font-semibold text-red-800">
                  {errorMsg}
                </div>
              )}
            </form>
          </div>

          {/* Benefits Column */}
          <div className="lg:col-span-5 space-y-4">
            <div className="border border-stone-200 bg-white p-6">
              <h3 className="text-sm font-bold text-[#161A18]">Proč se vyplatí mít hlídač</h3>
              <ul className="mt-4 space-y-4 text-xs text-zinc-600 leading-relaxed">
                <li className="flex items-start gap-3">
                  <Zap className="mt-0.5 h-4 w-4 shrink-0 text-[#00B86B]" />
                  <div>
                    <strong className="block text-[#161A18]">Přednost při zrušených rezervacích</strong>
                    Když hotel nebo majitel chalupy narychlo uvolní volný víkend v kalendáři,
                    dozvíte se to mezi prvními.
                  </div>
                </li>
                <li className="flex items-start gap-3">
                  <Mail className="mt-0.5 h-4 w-4 shrink-0 text-[#00B86B]" />
                  <div>
                    <strong className="block text-[#161A18]">Žádný hromadný spam</strong>
                    Hlídač reaguje pouze na vaše kritéria (kraj, typ pobytu a cenový strop). Pokud nic
                    neodpovídá, nic neposíláme.
                  </div>
                </li>
                <li className="flex items-start gap-3">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#00B86B]" />
                  <div>
                    <strong className="block text-[#161A18]">Vždy pevná sleva minimálně 20 %</strong>
                    Na portál pouštíme pouze skutečné last minute termíny výrazně levnější než běžný
                    ceník majitele.
                  </div>
                </li>
              </ul>
            </div>

            <div className="border border-stone-200 bg-[#161A18] p-6 text-white">
              <h3 className="font-editorial text-xl font-semibold">
                Chcete si prohlédnout dnešní volné termíny?
              </h3>
              <p className="mt-2 text-xs text-stone-300 leading-relaxed">
                Všechny aktuální nabídky v Česku i na Slovensku najdete ihned v katalogu nebo na
                přehledné mapě.
              </p>
              <div className="mt-4 flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => onNavigate('/')}
                  className="inline-flex items-center gap-1.5 bg-[#00B86B] px-4 py-2 text-xs font-bold text-white hover:bg-[#009E5B] cursor-pointer"
                >
                  Katalog nabídek
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/mapa')}
                  className="inline-flex items-center gap-1.5 border border-white/25 px-4 py-2 text-xs font-bold text-white hover:bg-white/10 cursor-pointer"
                >
                  Otevřít mapu
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
