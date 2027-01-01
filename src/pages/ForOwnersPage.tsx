import { ArrowRight, Check, ChevronDown, Phone, PlayCircle, ShieldCheck } from 'lucide-react';
import { useMemo, useState } from 'react';
import { SUPPORT_PHONE, SUPPORT_PHONE_HREF } from '../shared/bookingTerms';
import { calculateDeposit, formatCzk } from '../shared/types';

interface ForOwnersPageProps {
  onNavigate: (path: string) => void;
}

const OWNER_STEPS = [
  {
    num: '01',
    title: 'Objekt přidáte za 2 minuty',
    desc: 'Vložíte odkaz na svůj web nebo kliknete na hotovou šablonu. Hned vedle vidíte, jak nabídku uvidí hosté.',
  },
  {
    num: '02',
    title: 'Propojíte kalendář z Bookingu i Airbnb',
    desc: 'Přidáte iCal odkazy ze všech portálů najednou. Víkendy a státní svátky můžete jedním klikem vynechat.',
  },
  {
    num: '03',
    title: 'Prázdné noci se zaplní samy',
    desc: 'Když zůstane díra od 2 nocí, sama se nabídne hostům. Jakmile se obsadí u vás nebo u nás, okamžitě zmizí.',
  },
] as const;

const COMPARISON_ROWS = [
  {
    area: 'Založení a správa profilu',
    zain: 'Předvyplnění z webu nebo šablony za 2 minuty, bez hesla přes magic link',
    ota: 'Složitá registrace, ověřování účtu a ruční přepisování',
  },
  {
    area: 'Měsíční paušál a inzerce',
    zain: '0 Kč za inzerci i provoz bez jakýchkoliv závazků',
    ota: 'Vysoké průběžné poplatky a měsíční vyúčtování',
  },
  {
    area: 'Obsazení děr 2–4 noci',
    zain: 'Automaticky vyhledá prázdné bloky v iCal a nabídne je last minute',
    ota: 'Volné všední dny musíte ručně hlídat a ručně zlevňovat',
  },
  {
    area: 'Ochrana víkendů a svátků',
    zain: 'Jedním přepínačem vyloučíte víkendy i české a slovenské svátky',
    ota: 'Nutné ruční nastavování ceníkových a sezónních výjimek',
  },
  {
    area: 'Ochrana před dvojí rezervací',
    zain: 'Obousměrný iCal (Booking.com, Airbnb, Previo i Google najednou)',
    ota: 'Bez channel manageru hrozí kolize při ručním přepisování',
  },
  {
    area: 'Výplata peněz majiteli',
    zain: 'Host uhradí rezervační zálohu a doplatek platí přímo vám',
    ota: 'Peníze zadržuje portál a vyplácí je se zpožděním',
  },
] as const;

const OWNER_STORIES = [
  {
    metric: '+38 400 Kč za zimní sezónu',
    quote:
      'Víkendy máme plné měsíce dopředu, ale mezi nedělí a středou chalupa často stála prázdná. Zapnuli jsme vyloučení víkendů a iCal z Bookingu a od té doby se díry plní samy bez jediného telefonátu navíc.',
    author: 'Martin Kovář',
    property: 'Roubenka Pod Smrkem • Beskydy',
  },
  {
    metric: '0 kolizí při Booking + Airbnb',
    quote:
      'Bál jsem se dvojích rezervací, protože jedeme na Bookingu i Airbnb zároveň. Na zain.cz jsem vložil oba iCal odkazy a náš export vrátil zpátky. Za půl roku neproběhla ani jedna kolize.',
    author: 'Lucie a Pavel Novotní',
    property: 'Skleněný tiny house • České Švýcarsko',
  },
  {
    metric: 'Hotovo za 3 minuty bez hesla',
    quote:
      'Nejsem technický typ a nesnáším složité registrace. Vložila jsem odkaz na náš web, nahrála 4 fotky a do e-mailu mi přišel přímý odkaz na správu. Zvládla jsem to z telefonu u ranní kávy.',
    author: 'Hana Dvořáková',
    property: 'Vinařský penzion • Jižní Morava',
  },
] as const;

const OWNER_FAQ = [
  {
    q: 'Nemůže mi přes zain.cz vzniknout dvojí rezervace s Bookingem nebo Airbnb?',
    a: 'Ne. Do Portálu majitele vložíte iCal odkazy ze všech portálů, kde ubytování nabízíte (Booking.com, Airbnb, Previo, Google), a zpět do nich vložíte náš exportní iCal odkaz. Obsazené dny přeskakujeme a potvrzené pobyty z zain.cz se okamžitě propíší zpět.',
  },
  {
    q: 'Nechci zlevňovat žádané víkendy ani státní svátky. Jde to omezit?',
    a: 'Ano, jedním zaškrtnutím. V Portálu majitele můžete kdykoliv vyloučit víkendy (pátek–neděle) i české a slovenské státní svátky. Sleva se pak nabídne jen na prázdné všední noci, které by jinak zůstaly neobsazené.',
  },
  {
    q: 'Jak a kdy dostanu peníze za rezervovaný pobyt?',
    a: 'Host zaplatí rezervační zálohu rychlým QR převodem, čímž je termín závazně potvrzený a host má jistotu pobytu. Zbývající doplatek za ubytování vám host uhradí přímo na váš účet nebo na místě podle vašich běžných zvyklostí.',
  },
  {
    q: 'Co když host rezervaci zruší těsně před příjezdem?',
    a: 'U last minute pobytů držíme férová a jasná storno pravidla, se kterými host souhlasí před úhradou zálohy. Díky zaplacené záloze jsou rezervace vážné a v případě uvolnění termínu automaticky oslovíme zapsané náhradníky.',
  },
  {
    q: 'Kolik stojí inzerce a mohu objekt kdykoliv pozastavit?',
    a: 'Vložení objektu, napojení iCal i správa v Portálu majitele jsou zcela zdarma bez měsíčních paušálů a závazků. Automatické vkládání termínů můžete kdykoliv jedním kliknutím pozastavit.',
  },
] as const;

const DISCOUNT_OPTIONS = [20, 25, 30, 35] as const;

export function ForOwnersPage({ onNavigate }: ForOwnersPageProps) {
  const [nightPrice, setNightPrice] = useState(5000);
  const [emptyNightsPerMonth, setEmptyNightsPerMonth] = useState(6);
  const [discountPct, setDiscountPct] = useState<number>(25);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  const calc = useMemo(() => {
    const discountedNight = Math.max(
      500,
      Math.round(((nightPrice * (100 - discountPct)) / 100) / 50) * 50
    );
    const twoNightTotal = discountedNight * 2;
    const twoNightDeposit = calculateDeposit(twoNightTotal);
    const twoNightOwnerPayout = Math.max(0, twoNightTotal - twoNightDeposit);
    const ownerPerNight = twoNightOwnerPayout / 2;
    const monthlyOwnerPayout = Math.round((ownerPerNight * emptyNightsPerMonth) / 100) * 100;
    const yearlyOwnerPayout = monthlyOwnerPayout * 12;

    return {
      discountedNight,
      twoNightTotal,
      twoNightDeposit,
      twoNightOwnerPayout,
      monthlyOwnerPayout,
      yearlyOwnerPayout,
    };
  }, [nightPrice, emptyNightsPerMonth, discountPct]);

  return (
    <main className="bg-white">
      {/* 1. Dark Hero + Embedded Interactive Empty-Nights Earnings Calculator */}
      <section className="bg-[#161A18] text-white">
        <div className="mx-auto grid max-w-6xl grid-cols-1 gap-10 px-4 py-12 sm:px-6 lg:grid-cols-12 lg:items-center lg:px-8 lg:py-16">
          <div className="lg:col-span-6">
            <h1 className="font-editorial text-3xl sm:text-5xl font-bold tracking-tight leading-[1.1] text-balance">
              Proměňte prázdné všední noci v jistý výdělek
            </h1>
            <p className="mt-4 max-w-xl text-sm sm:text-base text-stone-300 leading-relaxed">
              Víkendy prodáte sami, ale díry mezi nedělí a středou zbytečně zejí prázdnotou.
              Napojte svůj kalendář za 2 minuty a nechte je obsazovat automaticky, bez měsíčního
              paušálu a bez dvojích rezervací.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() =>
                  onNavigate(`/pridat-termin?cena=${nightPrice}&sleva=${discountPct}`)
                }
                className="inline-flex items-center gap-2 bg-[#00B86B] px-6 py-3.5 text-xs font-bold text-white transition-colors hover:bg-[#009E5B] whitespace-nowrap cursor-pointer"
              >
                Přidat objekt za 2 minuty
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/majitel?demo=1')}
                className="inline-flex items-center gap-2 border border-white/25 bg-white/5 px-5 py-3.5 text-xs font-bold text-white transition-colors hover:bg-white/15 whitespace-nowrap cursor-pointer"
              >
                <PlayCircle className="h-4 w-4 text-[#00B86B]" />
                Ukázka Portálu majitele
              </button>
            </div>

            <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 border-t border-white/10 pt-5 text-xs text-stone-300">
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 text-[#00B86B]" />
                0 Kč za inzerci i správu
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 text-[#00B86B]" />
                Obousměrný iCal bez kolizí
              </span>
              <a
                href={SUPPORT_PHONE_HREF}
                className="inline-flex items-center gap-1.5 font-semibold text-white hover:text-[#00B86B] tabular-nums"
              >
                <Phone className="h-3.5 w-3.5 text-[#00B86B]" />
                {SUPPORT_PHONE}
              </a>
            </div>
          </div>

          {/* Interactive Empty-Nights Calculator */}
          <div className="lg:col-span-6">
            <div className="border border-white/15 bg-[#1F2421] p-6 sm:p-7 space-y-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base sm:text-lg font-bold text-white">
                  Spočítejte si přivýdělek z prázdných nocí
                </h2>
                <span className="text-[11px] font-semibold text-stone-400 whitespace-nowrap">
                  Živý výpočet
                </span>
              </div>

              <div className="space-y-4">
                <div>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <label htmlFor="calc-night-price" className="font-semibold text-stone-300">
                      Běžná cena za noc
                    </label>
                    <span className="font-extrabold text-white tabular-nums">
                      {formatCzk(nightPrice)} / noc
                    </span>
                  </div>
                  <input
                    id="calc-night-price"
                    type="range"
                    min={2000}
                    max={12000}
                    step={500}
                    value={nightPrice}
                    onChange={(e) => setNightPrice(Number(e.target.value))}
                    className="w-full accent-[#00B86B] cursor-pointer"
                  />
                  <div className="mt-1 flex justify-between text-[11px] text-stone-500 tabular-nums">
                    <span>2 000 Kč</span>
                    <span>12 000 Kč</span>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <label htmlFor="calc-empty-nights" className="font-semibold text-stone-300">
                      Prázdných nocí měsíčně
                    </label>
                    <span className="font-extrabold text-white tabular-nums">
                      {emptyNightsPerMonth}{' '}
                      {emptyNightsPerMonth <= 4 ? 'noci' : 'nocí'} / měsíc
                    </span>
                  </div>
                  <input
                    id="calc-empty-nights"
                    type="range"
                    min={2}
                    max={14}
                    step={1}
                    value={emptyNightsPerMonth}
                    onChange={(e) => setEmptyNightsPerMonth(Number(e.target.value))}
                    className="w-full accent-[#00B86B] cursor-pointer"
                  />
                  <div className="mt-1 flex justify-between text-[11px] text-stone-500 tabular-nums">
                    <span>2 noci</span>
                    <span>14 nocí</span>
                  </div>
                </div>

                <div>
                  <div className="text-xs font-semibold text-stone-300 mb-2">
                    Zvolená last minute sleva
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {DISCOUNT_OPTIONS.map((pct) => {
                      const active = discountPct === pct;
                      return (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => setDiscountPct(pct)}
                          className={`py-2 text-xs font-bold tabular-nums transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#00B86B] text-white'
                              : 'border border-white/15 bg-black/20 text-stone-300 hover:border-white/40 hover:text-white'
                          }`}
                        >
                          -{pct} %
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="border-t border-white/10 pt-5 space-y-4">
                <div className="grid grid-cols-2 gap-4 tabular-nums">
                  <div>
                    <div className="text-xs text-stone-400">Měsíčně navíc pro vás</div>
                    <div className="mt-1 text-2xl sm:text-3xl font-extrabold text-[#00B86B] leading-tight">
                      +{formatCzk(calc.monthlyOwnerPayout)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-stone-400">Za celý rok navíc</div>
                    <div className="mt-1 text-2xl sm:text-3xl font-extrabold text-white leading-tight">
                      +{formatCzk(calc.yearlyOwnerPayout)}
                    </div>
                  </div>
                </div>

                <div className="border border-white/10 bg-black/25 px-3.5 py-2.5 text-xs text-stone-300 tabular-nums flex flex-wrap items-center justify-between gap-2">
                  <span>Příklad na 2 noci ({formatCzk(calc.twoNightTotal)})</span>
                  <span>
                    Záloha hosta: <strong className="text-white">{formatCzk(calc.twoNightDeposit)}</strong>
                    {' • '}Doplatek přímo vám:{' '}
                    <strong className="text-[#00B86B]">{formatCzk(calc.twoNightOwnerPayout)}</strong>
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. 3 Simple Steps (Fast 2-minute onboarding) */}
      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
        <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-[#161A18]">
          Profil za 2 minuty, pak už běží samo
        </h2>

        <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-3">
          {OWNER_STEPS.map((step) => (
            <div key={step.num} className="border border-stone-200 bg-[#FAF9F6] p-6">
              <div className="text-xs font-extrabold text-[#00B86B] tabular-nums">{step.num}</div>
              <h3 className="mt-2 text-base font-bold text-[#161A18]">{step.title}</h3>
              <p className="mt-2 text-xs text-zinc-600 leading-relaxed">{step.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 3. Comparison: zain.cz vs Booking.com / Airbnb */}
      <section className="border-y border-stone-200 bg-[#FAF9F6] py-14">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mb-8">
            <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-[#161A18]">
              V čem je zain.cz jiný než Booking a Airbnb
            </h2>
            <p className="mt-2 text-sm text-zinc-600 leading-relaxed">
              zain.cz nenahrazuje vaše hlavní prodejní kanály, ale doplňuje je tam, kde jinak zůstávají
              neprodané mezery mezi rezervacemi.
            </p>
          </div>

          <div className="overflow-x-auto border border-stone-200 bg-white">
            <table className="w-full min-w-[640px] border-collapse text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-stone-200 bg-[#FAF9F6]">
                  <th className="py-3.5 px-5 font-bold text-zinc-500 w-[26%]">Oblast</th>
                  <th className="py-3.5 px-5 font-extrabold text-[#009E5B] w-[39%]">zain.cz</th>
                  <th className="py-3.5 px-5 font-bold text-zinc-500 w-[35%]">
                    Booking.com / Airbnb
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200/80">
                {COMPARISON_ROWS.map((row) => (
                  <tr key={row.area} className="align-top">
                    <td className="py-4 px-5 font-bold text-[#161A18]">{row.area}</td>
                    <td className="py-4 px-5 text-[#161A18] font-semibold">
                      <span className="inline-flex items-start gap-2">
                        <Check className="h-4 w-4 text-[#00B86B] shrink-0 mt-0.5" />
                        <span>{row.zain}</span>
                      </span>
                    </td>
                    <td className="py-4 px-5 text-zinc-500">{row.ota}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* 4. Owner Testimonials / Proof */}
      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
        <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-[#161A18]">
          Zkušenosti majitelů z Česka
        </h2>

        <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
          {OWNER_STORIES.map((story) => (
            <article
              key={story.author}
              className="flex flex-col justify-between border border-stone-200 bg-white p-6"
            >
              <div>
                <div className="text-sm font-extrabold text-[#009E5B] tabular-nums">
                  {story.metric}
                </div>
                <p className="mt-3 text-sm text-zinc-700 leading-relaxed">„{story.quote}“</p>
              </div>
              <div className="mt-6 border-t border-stone-100 pt-4 text-xs">
                <div className="font-bold text-[#161A18]">{story.author}</div>
                <div className="mt-0.5 text-zinc-500">{story.property}</div>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* 5. Owner FAQ Accordion */}
      <section className="border-t border-stone-200 bg-[#FAF9F6] py-14">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-[#161A18]">
            Časté otázky majitelů
          </h2>

          <div className="mt-7 border border-stone-200 bg-white divide-y divide-stone-200">
            {OWNER_FAQ.map((item, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-bold text-[#161A18] hover:bg-[#FAF9F6] transition-colors cursor-pointer"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-zinc-500 transition-transform duration-200 ${
                        isOpen ? 'rotate-180 text-[#00B86B]' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-5 pb-5 text-sm text-zinc-600 leading-relaxed max-w-prose">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 6. Final Action Strip */}
      <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="flex flex-col items-start justify-between gap-6 border border-stone-200 bg-white p-7 sm:p-9 lg:flex-row lg:items-center">
          <div className="max-w-xl">
            <h2 className="font-editorial text-xl sm:text-2xl font-bold text-[#161A18]">
              Vyzkoušejte si správu nanečisto nebo přidejte objekt hned
            </h2>
            <p className="mt-2 text-xs sm:text-sm text-zinc-600 leading-relaxed">
              Bez registrace a hesel. Po přidání objektu vám pošleme soukromý odkaz do Portálu
              majitele, kde vše kdykoliv upravíte nebo jedním klikem pozastavíte.
            </p>
            <div className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#009E5B]">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>Osobní podpora na telefonu {SUPPORT_PHONE}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() =>
                onNavigate(`/pridat-termin?cena=${nightPrice}&sleva=${discountPct}`)
              }
              className="inline-flex items-center gap-2 bg-[#00B86B] px-6 py-3.5 text-xs font-bold text-white transition-colors hover:bg-[#009E5B] whitespace-nowrap cursor-pointer"
            >
              Přidat vlastní objekt
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/majitel?demo=1')}
              className="inline-flex items-center gap-2 border border-stone-300 bg-white px-5 py-3.5 text-xs font-bold text-[#161A18] transition-colors hover:border-[#161A18] whitespace-nowrap cursor-pointer"
            >
              Otevřít ukázku portálu
            </button>
          </div>
        </div>
      </section>
    </main>
  );
}
