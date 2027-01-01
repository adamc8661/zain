import { Check, ChevronDown, Copy, HelpCircle, Link2 } from 'lucide-react';
import { useState } from 'react';

type PlatformId = 'booking' | 'airbnb' | 'other';

interface PlatformGuide {
  id: PlatformId;
  label: string;
  importTitle: string;
  importSteps: string[];
  exportTitle: string;
  exportSteps: string[];
  urlHint: string;
}

const PLATFORM_GUIDES: readonly PlatformGuide[] = [
  {
    id: 'booking',
    label: 'Booking.com',
    importTitle: '1. Import z Booking.com do zain.cz',
    importSteps: [
      'Přihlaste se do Booking Extranetu a v horním menu otevřete Ceny a dostupnost → Synchronizace kalendářů.',
      'Klikněte na Připojit kalendář a v pravé části zvolte Exportovat kalendář.',
      'Zkopírujte vygenerovaný odkaz končící na .ics a vložte ho výše do pole pro iCal.',
    ],
    exportTitle: '2. Export ze zain.cz zpět do Booking.com',
    exportSteps: [
      'Ve stejné sekci Synchronizace kalendářů klikněte na Přidat propojení kalendáře (Importovat).',
      'Vložte níže uvedený exportní odkaz ze zain.cz, pojmenujte ho „zain.cz“ a uložte.',
    ],
    urlHint: 'admin.booking.com/.../ical.ics',
  },
  {
    id: 'airbnb',
    label: 'Airbnb',
    importTitle: '1. Import z Airbnb do zain.cz',
    importSteps: [
      'Přepněte do režimu hostitele, otevřete Kalendář a v pravém panelu zvolte Dostupnost.',
      'Sjeďte k sekci Propojit kalendáře a klikněte na Exportovat kalendář.',
      'Zkopírujte odkaz airbnb.cz/calendar/ical/... a vložte ho výše do pole pro iCal.',
    ],
    exportTitle: '2. Export ze zain.cz zpět do Airbnb',
    exportSteps: [
      'V sekci Propojit kalendáře klikněte na Importovat kalendář.',
      'Vložte níže uvedený exportní odkaz ze zain.cz, pojmenujte ho „zain.cz“ a potvrďte.',
    ],
    urlHint: 'airbnb.cz/calendar/ical/123456.ics',
  },
  {
    id: 'other',
    label: 'Previo / Trevlix / Google',
    importTitle: '1. Import z rezervačního systému nebo Google',
    importSteps: [
      'V Previu, Trevlixu či e-chalupy otevřete Nastavení objektu → iCal / Synchronizace a zkopírujte exportní .ics odkaz.',
      'V Google Kalendáři otevřete Nastavení a sdílení vybraného kalendáře → Tajná adresa ve formátu iCal.',
      'Vložte odkaz výše. Pokud používáte více portálů najednou, připojte každý jako samostatný řádek.',
    ],
    exportTitle: '2. Export ze zain.cz zpět (obousměrná ochrana)',
    exportSteps: [
      'Ve svém rezervačním systému vložte náš exportní odkaz do sekce Import iCal.',
      'Každá zaplacená rezervace ze zain.cz pak automaticky zablokuje termín i u vás.',
    ],
    urlHint: 'calendar.google.com/calendar/ical/.../basic.ics',
  },
];

interface IcalSetupGuideProps {
  exportUrl?: string;
  defaultOpen?: boolean;
}

export function IcalSetupGuide({ exportUrl, defaultOpen = false }: IcalSetupGuideProps) {
  const [open, setOpen] = useState(defaultOpen);
  const [platform, setPlatform] = useState<PlatformId>('booking');
  const [copiedExport, setCopiedExport] = useState(false);

  const activeGuide = PLATFORM_GUIDES.find((g) => g.id === platform) || PLATFORM_GUIDES[0];

  const handleCopyExport = async () => {
    if (!exportUrl) return;
    try {
      await navigator.clipboard.writeText(exportUrl);
      setCopiedExport(true);
      setTimeout(() => setCopiedExport(false), 1800);
    } catch {
      // Clipboard might be blocked in restricted contexts
    }
  };

  return (
    <div className="border border-stone-200 bg-[#FAF9F6]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-stone-100/70 cursor-pointer"
      >
        <span className="inline-flex items-center gap-2 text-xs font-extrabold text-[#161A18]">
          <HelpCircle className="h-4 w-4 text-[#00B86B] shrink-0" />
          Návod krok za krokem: Kde najít iCal v Booking.com a Airbnb
        </span>
        <ChevronDown
          className={`h-4 w-4 text-zinc-500 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div className="border-t border-stone-200 bg-white p-4 space-y-4">
          {/* Platform Switcher */}
          <div className="flex flex-wrap gap-1.5 border-b border-stone-200 pb-3">
            {PLATFORM_GUIDES.map((item) => {
              const active = item.id === platform;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setPlatform(item.id)}
                  className={`px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#161A18] text-white'
                      : 'bg-stone-100 text-zinc-700 hover:bg-stone-200'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          {/* 2-Column Import & Export Steps */}
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <div className="space-y-2.5">
              <h3 className="text-xs font-extrabold text-[#161A18]">{activeGuide.importTitle}</h3>
              <ol className="space-y-2 text-xs text-zinc-600 leading-relaxed">
                {activeGuide.importSteps.map((step, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center bg-[#00B86B] text-[10px] font-extrabold text-white tabular-nums">
                      {idx + 1}
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
              <p className="text-[11px] text-zinc-500">
                Příklad odkazu:{' '}
                <code className="bg-stone-100 px-1.5 py-0.5 text-[11px] text-[#161A18]">
                  {activeGuide.urlHint}
                </code>
              </p>
            </div>

            <div className="space-y-2.5 md:border-l md:border-stone-200 md:pl-5">
              <h3 className="text-xs font-extrabold text-[#161A18]">{activeGuide.exportTitle}</h3>
              <ol className="space-y-2 text-xs text-zinc-600 leading-relaxed">
                {activeGuide.exportSteps.map((step, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center bg-[#161A18] text-[10px] font-extrabold text-white tabular-nums">
                      {idx + 1}
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>

              {exportUrl ? (
                <div className="flex items-center gap-2 border border-stone-200 bg-[#FAF9F6] p-2.5">
                  <Link2 className="h-3.5 w-3.5 text-[#00B86B] shrink-0" />
                  <code className="flex-1 truncate text-[11px] font-semibold text-zinc-700">
                    {exportUrl}
                  </code>
                  <button
                    type="button"
                    onClick={() => void handleCopyExport()}
                    className="inline-flex items-center gap-1 border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-bold text-[#161A18] hover:border-[#00B86B] whitespace-nowrap cursor-pointer"
                  >
                    {copiedExport ? (
                      <>
                        <Check className="h-3 w-3 text-[#00B86B]" />
                        Zkopírováno
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        Kopírovat
                      </>
                    )}
                  </button>
                </div>
              ) : (
                <p className="border-l-2 border-[#00B86B] bg-emerald-50/40 px-2.5 py-1.5 text-[11px] text-zinc-600">
                  Váš exportní odkaz ze zain.cz získáte hned po uložení objektu v Portálu majitele.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
