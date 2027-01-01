import {
  ArrowRight,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Heart,
  ShieldCheck,
  Star,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSavedOffers } from '../shared/favorites';
import { BrandPin } from './BrandLogo';
import {
  formatCzk,
  formatDateRangeCz,
  formatNightsCz,
  formatRatingCz,
  type PublicOffer,
} from '../shared/types';

interface OfferQuickViewModalProps {
  offer: PublicOffer | null;
  onClose: () => void;
  onOpenDetail: (slug: string) => void;
}

export function OfferQuickViewModal({
  offer,
  onClose,
  onOpenDetail,
}: OfferQuickViewModalProps) {
  const [imgIdx, setImgIdx] = useState(0);
  const { isSaved, toggle } = useSavedOffers();

  useEffect(() => {
    setImgIdx(0);
  }, [offer?.id]);

  useEffect(() => {
    if (!offer) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [offer, onClose]);

  if (!offer) return null;

  const images = offer.images.length > 0 ? offer.images : [];
  const activeImg = images[imgIdx] || '';
  const saved = isSaved(offer.id);
  const isChecking = offer.status === 'checking';
  const pricePerNight =
    offer.nights > 0 ? Math.round(offer.discount_price / offer.nights) : offer.discount_price;
  const pricePerPersonNight =
    offer.nights > 0 && offer.capacity > 0
      ? Math.round(offer.discount_price / offer.nights / offer.capacity)
      : pricePerNight;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Rychlý náhled: ${offer.public_title}`}
    >
      <div
        className="relative grid w-full max-w-4xl max-h-[90vh] overflow-y-auto bg-white shadow-2xl md:grid-cols-12"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Zavřít náhled"
          className="absolute right-3.5 top-3.5 z-20 flex h-9 w-9 items-center justify-center bg-white/95 text-[#161A18] shadow-md transition-colors hover:bg-zinc-100 cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Left: Photo Gallery */}
        <div className="relative bg-zinc-900 md:col-span-6 min-h-[260px] md:min-h-[460px]">
          {activeImg && (
            <img
              src={activeImg}
              alt={offer.public_title}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          )}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/65 to-transparent" />

          <div className="absolute left-4 top-4 flex flex-wrap gap-1.5 pr-12">
            <span className="bg-[#00B86B] px-2.5 py-1 text-xs font-bold text-white shadow-sm tabular-nums">
              Sleva {offer.discount_percent} %
            </span>
          </div>

          {images.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => setImgIdx((prev) => (prev - 1 + images.length) % images.length)}
                aria-label="Předchozí fotografie"
                className="absolute left-3 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center bg-white/90 text-[#161A18] shadow-sm hover:bg-white cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setImgIdx((prev) => (prev + 1) % images.length)}
                aria-label="Další fotografie"
                className="absolute right-3 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center bg-white/90 text-[#161A18] shadow-sm hover:bg-white cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <div className="absolute bottom-3.5 inset-x-4 flex items-center justify-between text-xs font-semibold text-white">
                <span className="bg-black/55 px-2.5 py-1 backdrop-blur-xs tabular-nums">
                  Fotografie {imgIdx + 1} z {images.length}
                </span>
                <div className="flex gap-1.5">
                  {images.map((_, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setImgIdx(idx)}
                      aria-label={`Zobrazit fotografii ${idx + 1}`}
                      className={`h-1.5 transition-all cursor-pointer ${
 idx === imgIdx ? 'w-5 bg-white' : 'w-1.5 bg-white/55'
 }`}
                    />
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Right: Structured Editorial Summary */}
        <div className="flex flex-col p-6 sm:p-7 md:col-span-6">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold text-zinc-500 pr-8">
            <span className="text-[#00B86B] font-bold">{offer.property_type}</span>
            <span aria-hidden="true" className="font-extrabold">•</span>
            <span className="inline-flex items-center gap-1">
              <BrandPin className="h-3.5 w-3 text-[#00B86B]" />
              {offer.region}, {offer.city}
            </span>
            {offer.rating_score > 0 && offer.reviews_count > 0 && (
              <>
                <span aria-hidden="true" className="font-extrabold">•</span>
                <span className="inline-flex items-center gap-1 font-bold text-[#161A18] tabular-nums">
                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                  {formatRatingCz(offer.rating_score)} ({offer.reviews_count} recenzí na Google)
                </span>
              </>
            )}
            {offer.amenities.includes('Celý objekt') && (
              <>
                <span aria-hidden="true" className="font-extrabold">•</span>
                <span className="font-bold text-[#161A18]">Celý objekt</span>
              </>
            )}
          </div>

          <h3 className="mt-2 font-editorial text-2xl font-semibold text-[#161A18] leading-snug">
            {offer.property_name || offer.public_title}
          </h3>
          {offer.property_name && offer.property_name !== offer.public_title && (
            <p className="mt-1 text-xs text-zinc-600 leading-relaxed">{offer.public_title}</p>
          )}
          {offer.property_address && (
            <p className="mt-1 text-xs font-semibold text-zinc-500">{offer.property_address}</p>
          )}

          <div className="mt-4 grid grid-cols-2 gap-2.5 bg-[#FAF9F6] p-3.5 ring-1 ring-stone-200/80 text-xs">
            <div className="flex items-center gap-2 font-bold text-[#161A18] tabular-nums">
              <Calendar className="h-4 w-4 text-[#00B86B] shrink-0" />
              <span>
                {formatDateRangeCz(offer.date_from, offer.date_to)} ({formatNightsCz(offer.nights)})
              </span>
            </div>
            <div className="flex items-center gap-2 font-semibold text-zinc-700">
              <Users className="h-4 w-4 text-zinc-400 shrink-0" />
              <span>Kapacita až {offer.capacity} osob</span>
            </div>
          </div>

          <p className="mt-4 text-xs sm:text-[13px] text-zinc-600 leading-relaxed line-clamp-4">
            {offer.description}
          </p>

          {offer.amenities.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-1.5">
              {offer.amenities.slice(0, 6).map((item) => (
                <span
                  key={item}
                  className="inline-flex items-center gap-1 bg-stone-100 px-2.5 py-1 text-[11px] font-semibold text-zinc-700"
                >
                  <Check className="h-3 w-3 text-[#00B86B]" />
                  {item}
                </span>
              ))}
            </div>
          )}

          {/* Transparent Direct Price Breakdown */}
          <div className="mt-5 border border-stone-200 p-4 space-y-2 text-xs tabular-nums">
            <div className="flex items-baseline justify-between">
              <div>
                <span className="text-zinc-400 line-through mr-2">
                  {formatCzk(offer.original_price)}
                </span>
                <span className="text-2xl font-extrabold text-[#161A18]">
                  {formatCzk(offer.discount_price)}
                </span>
              </div>
              <span className="text-zinc-500 font-semibold">
                {formatCzk(pricePerNight)} / noc
              </span>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-stone-100 text-zinc-700">
              <span>Rezervační poplatek (QR převod)</span>
              <strong className="text-[#161A18] font-bold">{formatCzk(offer.deposit_amount)}</strong>
            </div>
            <div className="flex items-center justify-between text-zinc-600">
              <span>Doplatek přímo majiteli</span>
              <span className="font-semibold text-[#161A18]">
                {formatCzk(offer.remaining_amount)}
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span>Přepočet při plném obsazení</span>
              <span>od {formatCzk(pricePerPersonNight)} / os. / noc</span>
            </div>
          </div>

          <div className="mt-3 flex items-center gap-2 text-[11px] text-zinc-600">
            {isChecking ? (
              <>
                <Clock className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                <span>Termín se právě dokončuje pro jiného hosta. Můžete se zapsat jako náhradník.</span>
              </>
            ) : (
              <>
                <ShieldCheck className="h-3.5 w-3.5 text-[#00B86B] shrink-0" />
                <span>
                  Po úhradě rezervační zálohy QR kódem termín ihned zablokujeme. Doplatek hradíte
                  přímo majiteli.
                </span>
              </>
            )}
          </div>

          {/* Actions */}
          <div className="mt-auto pt-5 flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => toggle(offer.id)}
              className={`inline-flex items-center justify-center gap-1.5 border px-4 py-3 text-xs font-bold transition-colors cursor-pointer ${
                saved
                  ? 'border-rose-300 bg-rose-50 text-rose-600'
                  : 'border-stone-300 bg-white text-[#161A18] hover:border-stone-400'
              }`}
            >
              <Heart className={`h-4 w-4 ${saved ? 'fill-rose-500 text-rose-500' : ''}`} />
              {saved ? 'Uloženo' : 'Uložit'}
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenDetail(offer.slug);
              }}
              className="flex-1 inline-flex items-center justify-center gap-2 bg-[#00B86B] px-5 py-3 text-xs font-bold text-white transition-colors hover:bg-[#009E5B] cursor-pointer"
            >
              {isChecking ? 'Zapsat se jako náhradník' : 'Otevřít a rezervovat'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
