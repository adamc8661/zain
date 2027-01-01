import {
  ArrowRight,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  Heart,
  Home,
  Star,
  Users,
} from 'lucide-react';
import { useState, type MouseEvent } from 'react';
import { useSavedOffers } from '../shared/favorites';
import {
  formatCzk,
  formatDateRangeCz,
  formatNightsCz,
  formatRatingCz,
  type PublicOffer,
} from '../shared/types';

interface OfferCardProps {
  offer: PublicOffer;
  onSelect: (slug: string) => void;
  onQuickView?: (offer: PublicOffer) => void;
}

function getUrgencyLabel(dateFromIso: string): string | null {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const start = new Date(`${dateFromIso.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(start.getTime())) return null;
  const diffDays = Math.round((start.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays <= 0) return 'Nástup dnes';
  if (diffDays === 1) return 'Nástup zítra';
  return null;
}

export function OfferCard({ offer, onSelect, onQuickView }: OfferCardProps) {
  const [imgIdx, setImgIdx] = useState(0);
  const [imgError, setImgError] = useState(false);
  const { isSaved, toggle } = useSavedOffers();

  const images = offer.images.length > 0 ? offer.images : [];
  const activeImage = images[imgIdx] || '';
  const hasGallery = images.length > 1;
  const isChecking = offer.status === 'checking';
  const saved = isSaved(offer.id);
  const urgencyLabel = getUrgencyLabel(offer.date_from);
  const pricePerNight =
    offer.nights > 0 ? Math.round(offer.discount_price / offer.nights) : offer.discount_price;

  const handlePrev = (e: MouseEvent) => {
    e.stopPropagation();
    setImgError(false);
    setImgIdx((prev) => (prev - 1 + images.length) % images.length);
  };

  const handleNext = (e: MouseEvent) => {
    e.stopPropagation();
    setImgError(false);
    setImgIdx((prev) => (prev + 1) % images.length);
  };

  const handleToggleSave = (e: MouseEvent) => {
    e.stopPropagation();
    toggle(offer.id);
  };

  const handleQuickView = (e: MouseEvent) => {
    e.stopPropagation();
    onQuickView?.(offer);
  };

  return (
    <article
      onClick={() => onSelect(offer.slug)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(offer.slug);
        }
      }}
      className="group flex flex-col overflow-hidden bg-white ring-1 ring-stone-200/90 transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] hover:-translate-y-0.5 hover:shadow-[0_18px_40px_rgba(22,26,24,0.08)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00B86B]"
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-stone-100">
        {activeImage && !imgError ? (
          <img
            src={activeImage}
            alt={offer.public_title}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="h-full w-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.035]"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-stone-100 to-stone-200 text-zinc-500 px-6 text-center">
            <Home className="h-8 w-8 mb-2 opacity-50" />
            <span className="text-xs font-semibold">{offer.property_type}</span>
          </div>
        )}

        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/45 via-black/10 to-transparent" />

        {/* Single restrained discount corner tag */}
        <div className="absolute left-3 top-3">
          <span className="inline-block bg-[#00B86B] px-2.5 py-1 text-[11px] font-bold tracking-wide text-white shadow-sm tabular-nums">
            -{offer.discount_percent} %
          </span>
        </div>

        {/* Hover-revealed icon actions on desktop, always accessible on touch */}
        <div className="absolute right-3 top-3 flex items-center gap-1.5">
          {onQuickView && (
            <button
              type="button"
              onClick={handleQuickView}
              aria-label="Rychlý náhled pobytu"
              title="Rychlý náhled"
              className="flex h-8 w-8 items-center justify-center bg-white/92 text-[#161A18] shadow-sm backdrop-blur-xs transition-all duration-200 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100 hover:bg-white cursor-pointer"
            >
              <Eye className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={handleToggleSave}
            aria-label={saved ? 'Odebrat z uložených' : 'Uložit do oblíbených'}
            title={saved ? 'Uloženo' : 'Uložit'}
            className={`flex h-8 w-8 items-center justify-center bg-white/92 text-[#161A18] shadow-sm backdrop-blur-xs transition-all duration-200 hover:bg-white cursor-pointer ${
              saved
                ? 'opacity-100'
                : 'opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100'
            }`}
          >
            <Heart
              className={`h-4 w-4 transition-colors ${
                saved ? 'fill-rose-500 text-rose-500' : 'text-[#161A18]'
              }`}
            />
          </button>
        </div>

        {hasGallery && (
          <>
            <button
              type="button"
              onClick={handlePrev}
              aria-label="Předchozí fotografie"
              className="absolute left-2.5 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center bg-white/90 text-[#161A18] opacity-0 shadow-sm transition-opacity group-hover:opacity-100 hover:bg-white cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleNext}
              aria-label="Další fotografie"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center bg-white/90 text-[#161A18] opacity-0 shadow-sm transition-opacity group-hover:opacity-100 hover:bg-white cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>

            {!isChecking && (
              <div className="absolute inset-x-0 bottom-2.5 flex justify-center gap-1.5">
                {images.slice(0, 5).map((_, idx) => (
                  <span
                    key={idx}
                    className={`h-[2px] transition-all ${
                      idx === imgIdx ? 'w-5 bg-white' : 'w-2.5 bg-white/50'
                    }`}
                  />
                ))}
              </div>
            )}
          </>
        )}

        {isChecking && (
          <div className="absolute inset-x-3 bottom-3 flex items-center gap-2 bg-amber-50/95 px-3 py-2 text-xs font-bold text-amber-900 shadow-sm ring-1 ring-amber-300/80">
            <Clock className="h-3.5 w-3.5 shrink-0 text-amber-700" />
            <span>Právě se dokončuje rezervace</span>
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2 text-xs text-zinc-500">
          <div className="flex items-center gap-1.5 min-w-0 truncate">
            <span className="font-semibold text-[#161A18] shrink-0">{offer.property_type}</span>
            <span aria-hidden="true" className="font-extrabold">•</span>
            <span className="truncate">
              {offer.city}, {offer.region}
            </span>
          </div>
          {offer.rating_score > 0 && offer.reviews_count > 0 && (
            <span
              title={`Hodnocení na Google (${offer.reviews_count} recenzí)`}
              className="inline-flex shrink-0 items-center gap-1 font-bold text-[#161A18] tabular-nums"
            >
              <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
              <span>{formatRatingCz(offer.rating_score)}</span>
            </span>
          )}
        </div>

        <h3 className="mt-2 font-editorial text-[18px] font-bold text-[#161A18] leading-[1.25] line-clamp-1 group-hover:text-[#00B86B] transition-colors">
          {offer.property_name || offer.public_title}
        </h3>
        {offer.property_name && offer.property_name !== offer.public_title && (
          <p className="mt-1 text-xs text-zinc-500 line-clamp-1">{offer.public_title}</p>
        )}

        <div className="mt-3.5 mb-5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-zinc-600 tabular-nums">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[#161A18]">
            <Calendar className="h-3.5 w-3.5 text-[#00B86B]" />
            {formatDateRangeCz(offer.date_from, offer.date_to)} ({formatNightsCz(offer.nights)})
          </span>
          <span aria-hidden="true" className="font-extrabold text-zinc-500">•</span>
          <span className="inline-flex items-center gap-1">
            <Users className="h-3.5 w-3.5 text-zinc-400" />
            Až {offer.capacity} osob
          </span>
          {urgencyLabel && !isChecking && (
            <>
              <span aria-hidden="true" className="font-extrabold text-zinc-500">•</span>
              <span className="font-bold text-[#009E5B]">{urgencyLabel}</span>
            </>
          )}
        </div>

        <div className="mt-auto pt-4 border-t border-stone-200/80 flex items-end justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs tabular-nums">
              <span className="text-zinc-400 line-through">
                {formatCzk(offer.original_price)}
              </span>
              <span className="text-[11px] font-medium text-zinc-500">
                {formatCzk(pricePerNight)} / noc
              </span>
            </div>
            <div className="mt-0.5 text-xl font-extrabold text-[#161A18] tabular-nums leading-tight">
              {formatCzk(offer.discount_price)}
            </div>
          </div>

          <span
            className={`inline-flex items-center gap-1 text-xs font-bold whitespace-nowrap transition-colors ${
              isChecking
                ? 'text-amber-800 group-hover:text-amber-950'
                : 'text-[#161A18] group-hover:text-[#00B86B]'
            }`}
          >
            <span>{isChecking ? 'Náhradník' : 'Detail pobytu'}</span>
            <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
          </span>
        </div>
      </div>
    </article>
  );
}
