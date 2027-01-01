import { X } from 'lucide-react';
import { useState } from 'react';
import {
  SUPPORT_EMAIL,
  SUPPORT_HOURS,
  SUPPORT_PHONE,
  SUPPORT_PHONE_HREF,
} from '../shared/bookingTerms';
import { BrandLogo } from './BrandLogo';

interface FooterProps {
  onNavigate: (path: string) => void;
}

const TOP_CATEGORIES = [
  { id: 'Hotely', label: 'Hotely' },
  { id: 'Glamping', label: 'Glamping' },
  { id: 'Vily a zámky', label: 'Zámky a mlýny' },
  { id: 'Statky a sklepy', label: 'Statky a víno' },
  { id: 'Apartmány', label: 'Apartmány' },
  { id: 'Chaty a chalupy', label: 'Chalupy' },
] as const;

type LegalModalType = 'terms' | 'privacy' | null;

export function Footer({ onNavigate }: FooterProps) {
  const [legalModal, setLegalModal] = useState<LegalModalType>(null);

  return (
    <footer className="no-print mt-12 border-t border-stone-200 bg-[#FAF9F6]">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-12">
          {/* Brand */}
          <div className="lg:col-span-4 space-y-3">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="inline-flex text-left cursor-pointer"
            >
              <BrandLogo size="sm" />
            </button>
            <p className="max-w-xs text-xs text-zinc-600 leading-relaxed">
              Volné last minute pobyty od 2 nocí v Česku a na Slovensku se slevou alespoň 20 %.
              Přímá rezervace bez zbytečného obvolávání.
            </p>
          </div>

          {/* Pobyty */}
          <div className="lg:col-span-2">
            <div className="text-xs font-bold text-[#161A18]">Pobyty</div>
            <ul className="mt-3 space-y-2 text-xs text-zinc-600">
              {TOP_CATEGORIES.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => onNavigate(`/?kategorie=${encodeURIComponent(item.id)}`)}
                    className="hover:text-[#00B86B] transition-colors cursor-pointer"
                  >
                    {item.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Informace */}
          <div className="lg:col-span-3">
            <div className="text-xs font-bold text-[#161A18]">Portál</div>
            <ul className="mt-3 space-y-2 text-xs text-zinc-600">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('/poptavky')}
                  className="font-semibold text-[#161A18] hover:text-[#00B86B] transition-colors cursor-pointer"
                >
                  Poptávky ubytování
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('/jak-to-funguje')}
                  className="hover:text-[#00B86B] transition-colors cursor-pointer"
                >
                  Jak to funguje
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('/hlidac')}
                  className="hover:text-[#00B86B] transition-colors cursor-pointer"
                >
                  Hlídač volných termínů
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('/pro-majitele')}
                  className="hover:text-[#00B86B] transition-colors cursor-pointer"
                >
                  Pro majitele
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('/pridat-termin')}
                  className="font-semibold text-[#161A18] hover:text-[#00B86B] transition-colors cursor-pointer"
                >
                  Přidat objekt
                </button>
              </li>
            </ul>
          </div>

          {/* Kontakt & provozovatel */}
          <div className="lg:col-span-3 space-y-2 text-xs text-zinc-600">
            <div className="font-bold text-[#161A18]">Podpora a provozovatel</div>
            <div className="pt-1 space-y-1">
              <a
                href={SUPPORT_PHONE_HREF}
                className="block font-bold text-[#009E5B] hover:underline tabular-nums"
              >
                {SUPPORT_PHONE}
              </a>
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="block font-semibold text-[#161A18] hover:text-[#00B86B] hover:underline"
              >
                {SUPPORT_EMAIL}
              </a>
              <div className="text-[11px] text-zinc-500">{SUPPORT_HOURS}</div>
            </div>
            <div className="pt-2 text-[11px] text-zinc-500 leading-relaxed">
              zain.cz s.r.o. • IČO 19842516
              <br />
              Karlovo náměstí 288/17, Praha 2
            </div>
          </div>
        </div>

        <div className="mt-10 border-t border-stone-200/80 pt-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-[11px] text-zinc-500">
          <span>© {new Date().getFullYear()} zain.cz</span>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <button
              type="button"
              onClick={() => setLegalModal('terms')}
              className="hover:text-[#00B86B] cursor-pointer"
            >
              Podmínky rezervace
            </button>
            <button
              type="button"
              onClick={() => setLegalModal('privacy')}
              className="hover:text-[#00B86B] cursor-pointer"
            >
              Ochrana osobních údajů
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/admin')}
              className="hover:text-[#00B86B] cursor-pointer"
            >
              Správa
            </button>
          </div>
        </div>
      </div>

      {/* Legal Modal */}
      {legalModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={() => setLegalModal(null)}
        >
          <div
            className="w-full max-w-xl bg-white p-6 sm:p-8 shadow-2xl ring-1 ring-stone-200 space-y-4 max-h-[85vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-stone-200 pb-4">
              <h2 className="text-xl font-bold text-[#161A18]">
                {legalModal === 'terms' ? 'Podmínky rezervace' : 'Ochrana osobních údajů'}
              </h2>
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                aria-label="Zavřít"
                className="flex h-8 w-8 items-center justify-center border border-stone-200 text-zinc-600 hover:border-[#161A18] hover:text-[#161A18] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {legalModal === 'terms' ? (
              <div className="space-y-3 text-xs text-zinc-600 leading-relaxed">
                <p>
                  Provozovatelem portálu zain.cz je společnost zain.cz s.r.o., IČO 19842516, se
                  sídlem Karlovo náměstí 288/17, 120 00 Praha 2 (neplátce DPH).
                </p>
                <p>
                  Portál zprostředkovává přímou rezervaci volných last minute termínů (minimálně 2
                  noci). Po úhradě rezervační zálohy QR převodem termín uzamkneme a oběma stranám
                  předáme přímý kontakt. Zbývající doplatek uhradí host přímo majiteli ubytování.
                </p>
                <p>
                  Před uhrazením zálohy lze rezervaci zdarma zrušit. Pokud by majitel po zaplacení
                  nemohl pobyt poskytnout, vrátíme celou zálohu zpět do 24 hodin.
                </p>
              </div>
            ) : (
              <div className="space-y-3 text-xs text-zinc-600 leading-relaxed">
                <p>
                  Správcem osobních údajů je zain.cz s.r.o., IČO 19842516, Karlovo náměstí 288/17,
                  120 00 Praha 2. Údaje zpracováváme pouze pro vyřízení rezervace, zaslání
                  potvrzení a hlídač volných termínů.
                </p>
                <p>
                  Kontakty hosta a majitele si vzájemně předáváme až po závazné rezervaci. S žádostí
                  o přístup nebo výmaz údajů pište na{' '}
                  <a
                    href={`mailto:${SUPPORT_EMAIL}`}
                    className="font-bold text-[#009E5B] hover:underline"
                  >
                    {SUPPORT_EMAIL}
                  </a>
                  .
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </footer>
  );
}
