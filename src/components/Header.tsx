import { Heart, Menu, X } from 'lucide-react';
import { useState } from 'react';
import { useSavedOffers } from '../shared/favorites';
import { BrandLogo } from './BrandLogo';

interface HeaderProps {
  currentPath: string;
  onNavigate: (path: string) => void;
}

const NAV_ITEMS = [
  { path: '/', label: 'Pobyty' },
  { path: '/poptavky', label: 'Poptávky' },
  { path: '/pro-majitele', label: 'Pro majitele' },
] as const;

export function Header({ currentPath, onNavigate }: HeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { savedIds } = useSavedOffers();

  const go = (path: string) => {
    setMobileOpen(false);
    onNavigate(path);
  };

  const openSaved = () => {
    setMobileOpen(false);
    if (currentPath !== '/') {
      onNavigate('/?ulozene=1');
    } else {
      window.dispatchEvent(new CustomEvent('zain-open-saved-filter'));
      document.getElementById('nabidky')?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const isNavActive = (path: string) => {
    if (path === '/') {
      return (
        currentPath === '/' ||
        currentPath.startsWith('/detail/') ||
        currentPath === '/mapa' ||
        currentPath === '/lokality'
      );
    }
    if (path === '/poptavky') {
      return (
        currentPath === '/poptavky' ||
        currentPath === '/poptavka' ||
        currentPath === '/nabidnout'
      );
    }
    if (path === '/pro-majitele') {
      return currentPath === '/pro-majitele' || currentPath === '/majitel';
    }
    return currentPath === path;
  };

  return (
    <header className="no-print sticky top-0 z-40 border-b border-stone-200/80 bg-white/98 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Brand */}
        <button
          type="button"
          onClick={() => go('/')}
          className="inline-flex shrink-0 items-center text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00B86B] cursor-pointer"
        >
          <BrandLogo size="md" />
        </button>

        {/* Zone 2: 3 core nav links */}
        <nav className="hidden md:flex items-center gap-8 text-sm font-semibold">
          {NAV_ITEMS.map((item) => {
            const active = isNavActive(item.path);
            return (
              <button
                key={item.path}
                type="button"
                onClick={() => go(item.path)}
                className={`relative flex h-16 items-center whitespace-nowrap shrink-0 border-b-2 transition-colors hover:text-[#00B86B] cursor-pointer ${
                  active ? 'border-[#00B86B] text-[#00B86B]' : 'border-transparent text-[#161A18]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Saved + 1 Primary Action */}
        <div className="hidden md:flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={openSaved}
            aria-label="Uložené pobyty"
            className="relative inline-flex h-10 w-10 items-center justify-center text-zinc-600 transition-colors hover:bg-stone-100 hover:text-rose-500 cursor-pointer"
          >
            <Heart
              className={`h-4 w-4 ${savedIds.length > 0 ? 'fill-rose-500 text-rose-500' : ''}`}
            />
            {savedIds.length > 0 && (
              <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center bg-[#00B86B] px-1 text-[10px] font-extrabold text-white tabular-nums">
                {savedIds.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => go('/pridat-termin')}
            className={`px-4 py-2 text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              currentPath === '/pridat-termin'
                ? 'bg-[#00B86B] text-white'
                : 'bg-[#161A18] text-white hover:bg-[#00B86B]'
            }`}
          >
            Přidat objekt
          </button>
        </div>

        {/* Mobile controls */}
        <div className="md:hidden flex items-center gap-2">
          <button
            type="button"
            onClick={openSaved}
            aria-label="Uložené pobyty"
            className="relative inline-flex h-10 w-10 items-center justify-center border border-stone-200 text-zinc-700"
          >
            <Heart
              className={`h-4 w-4 ${savedIds.length > 0 ? 'fill-rose-500 text-rose-500' : ''}`}
            />
            {savedIds.length > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center bg-[#00B86B] px-1 text-[10px] font-extrabold text-white tabular-nums">
                {savedIds.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="inline-flex h-10 w-10 items-center justify-center border border-stone-200 text-zinc-700"
            aria-label="Otevřít navigaci"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-stone-200 bg-white px-4 py-4 space-y-1">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.path}
              type="button"
              onClick={() => go(item.path)}
              className={`block w-full px-3 py-2.5 text-left text-sm font-semibold hover:bg-stone-50 ${
                isNavActive(item.path) ? 'text-[#00B86B] bg-emerald-50/40' : 'text-[#161A18]'
              }`}
            >
              {item.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => go('/pridat-termin')}
            className="mt-2 block w-full bg-[#161A18] px-4 py-3 text-center text-sm font-bold text-white hover:bg-[#00B86B]"
          >
            Přidat objekt
          </button>
        </div>
      )}
    </header>
  );
}
