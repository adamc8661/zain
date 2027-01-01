import { ArrowRight, ChevronDown, Phone } from 'lucide-react';
import { useState } from 'react';
import { SUPPORT_HOURS, SUPPORT_PHONE, SUPPORT_PHONE_HREF } from '../shared/bookingTerms';
import { calculateDeposit, formatCzk } from '../shared/types';

interface HowItWorksPageProps {
  onNavigate: (path: string) => void;
}

const STEPS = [
  {
    num: '01',
    title: 'Vyberete volný pobyt',
    desc: 'Všechny termíny jsou minimálně na 2 noci se slevou alespoň 20 %. Hned vidíte přesný název místa, adresu i hodnocení hostů.',
  },
  {
    num: '02',
    title: 'Termín pojistíte zálohou QR kódem',
    desc: 'Zálohu zaplatíte za pár vteřin z mobilního bankovnictví. Jakmile dorazí, pobyt je jen váš a z nabídky okamžitě zmizí.',
  },
  {
    num: '03',
    title: 'Zbytek doplatíte přímo majiteli',
    desc: 'Hned dostanete přímý telefon i e-mail na ubytovatele a pokyny k příjezdu. Doplatek řešíte přímo s ním.',
  },
] as const;

const FAQ_ITEMS = [
  {
    q: 'Vidím skutečný název a adresu objektu předem?',
    a: 'Ano. U každého pobytu ihned vidíte název ubytování, adresu i hodnocení z Google. Po zaplacení rezervační zálohy dostanete potvrzení a přímý kontakt na majitele.',
  },
  {
    q: 'Jak je rozdělená platba za pobyt?',
    a: 'Uvedená akční cena je konečná. Přes zain.cz zaplatíte QR kódem rezervační zálohu pro zablokování termínu a zbývající doplatek uhradíte přímo majiteli objektu.',
  },
  {
    q: 'Jak je zajištěno, že termín nebude mezitím obsazený jinde?',
    a: 'Kalendáře objektů pravidelně synchronizujeme přes iCal. Jakmile uhradíte zálohu, termín z nabídky okamžitě zmizí a zapíše se do kalendáře majitele.',
  },
  {
    q: 'Co když by majitel pobyt nemohl poskytnout?',
    a: 'Pokud by z jakéhokoli důvodu na straně majitele pobyt nemohl proběhnout, vrátíme vám rezervační zálohu v plné výši do 24 hodin.',
  },
] as const;

export function HowItWorksPage({ onNavigate }: HowItWorksPageProps) {
  const [samplePrice, setSamplePrice] = useState(10000);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const sampleDeposit = calculateDeposit(samplePrice);
  const sampleOwnerRemaining = Math.max(0, samplePrice - sampleDeposit);

  return (
    <main className="bg-white">
      {/* Header */}
      <section className="border-b border-stone-200 bg-[#FAF9F6]">
        <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div className="max-w-xl">
              <h1 className="font-editorial text-3xl sm:text-4xl font-bold tracking-tight text-[#161A18]">
                Jak funguje rezervace na zain.cz
              </h1>
              <p className="mt-2.5 text-sm text-zinc-600 leading-relaxed">
                Žádné skryté poplatky ani čekání na schválení. Vyberete volný termín, pošlete
                zálohu QR kódem a zbytek vyřešíte přímo s majitelem.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="inline-flex shrink-0 items-center gap-2 bg-[#00B86B] px-5 py-3 text-xs font-bold text-white transition-colors hover:bg-[#009E5B] cursor-pointer"
            >
              Prohlédnout volné termíny
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </section>

      {/* 3 Steps */}
      <section className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          {STEPS.map((item) => (
            <div key={item.num} className="border border-stone-200 bg-[#FAF9F6] p-6">
              <span className="text-xs font-extrabold text-[#00B86B] tabular-nums">{item.num}</span>
              <h2 className="mt-2 text-base font-bold text-[#161A18] leading-snug">{item.title}</h2>
              <p className="mt-2 text-xs text-zinc-600 leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Interactive CZK Payment Split */}
      <section className="border-y border-stone-200 bg-[#FAF9F6] py-12">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-5">
              <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-[#161A18]">
                Jak se dělí platba
              </h2>
              <p className="mt-2.5 text-sm text-zinc-600 leading-relaxed">
                Posuvníkem si vyzkoušejte konkrétní částky. Zálohu zaplatíte QR kódem při rezervaci
                a zbytek přímo majiteli ubytování.
              </p>
            </div>

            <div className="lg:col-span-7 border border-stone-200 bg-white p-6">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                  Akční cena pobytu
                </span>
                <span className="text-2xl font-extrabold text-[#161A18] tabular-nums">
                  {formatCzk(samplePrice)}
                </span>
              </div>

              <input
                type="range"
                min={3000}
                max={30000}
                step={500}
                value={samplePrice}
                onChange={(e) => setSamplePrice(Number(e.target.value))}
                aria-label="Modelová cena pobytu"
                className="mt-4 w-full accent-[#00B86B] cursor-pointer"
              />
              <div className="mt-1 flex justify-between text-[11px] text-zinc-400 tabular-nums">
                <span>3 000 Kč</span>
                <span>15 000 Kč</span>
                <span>30 000 Kč</span>
              </div>

              <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="border border-emerald-200 bg-emerald-50/60 p-4">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#009E5B]">
                    Záloha QR kódem
                  </div>
                  <div className="mt-1 text-xl font-extrabold text-[#161A18] tabular-nums">
                    {formatCzk(sampleDeposit)}
                  </div>
                  <div className="mt-0.5 text-[11px] text-zinc-600">
                    Zablokuje termín pro vás
                  </div>
                </div>

                <div className="border border-stone-200 bg-[#FAF9F6] p-4">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                    Doplatek majiteli
                  </div>
                  <div className="mt-1 text-xl font-extrabold text-[#161A18] tabular-nums">
                    {formatCzk(sampleOwnerRemaining)}
                  </div>
                  <div className="mt-0.5 text-[11px] text-zinc-600">
                    Platíte přímo majiteli objektu
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ + Compact Footer CTA */}
      <section className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
        <h2 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#161A18]">
          Časté dotazy
        </h2>

        <div className="mt-6 divide-y divide-stone-200 border border-stone-200 bg-white">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={item.q}>
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-bold text-[#161A18] hover:bg-[#FAF9F6] cursor-pointer"
                >
                  <span>{item.q}</span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-zinc-500 transition-transform ${
                      isOpen ? 'rotate-180 text-[#00B86B]' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="border-t border-stone-100 bg-[#FAF9F6] px-5 py-4 text-xs text-zinc-600 leading-relaxed">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-8 flex flex-col gap-4 border border-stone-200 bg-[#FAF9F6] p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-xs text-zinc-600">
            <strong className="font-bold text-[#161A18]">Potřebujete poradit?</strong> Jsme na
            telefonu {SUPPORT_HOURS}:{' '}
            <a
              href={SUPPORT_PHONE_HREF}
              className="inline-flex items-center gap-1 font-bold text-[#009E5B] hover:underline tabular-nums"
            >
              <Phone className="h-3.5 w-3.5" />
              {SUPPORT_PHONE}
            </a>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/pro-majitele')}
            className="inline-flex shrink-0 items-center gap-1.5 text-xs font-bold text-[#161A18] hover:text-[#00B86B] cursor-pointer"
          >
            Pronajímáte ubytování? Informace pro majitele
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </section>
    </main>
  );
}
