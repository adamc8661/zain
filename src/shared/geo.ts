import type { PublicOffer } from './types';

export interface GeoPoint {
  lat: number;
  lng: number;
}

export const CZ_SK_DEFAULT_CENTER: GeoPoint = { lat: 49.45, lng: 16.45 };
export const CZ_SK_DEFAULT_ZOOM = 7;

export const REGION_GEO_CENTERS: Record<string, GeoPoint> = {
  'Hlavní město Praha': { lat: 50.0755, lng: 14.4378 },
  'Středočeský kraj': { lat: 49.948, lng: 14.48 },
  'Jihočeský kraj': { lat: 48.9745, lng: 14.4743 },
  'Plzeňský kraj': { lat: 49.68, lng: 13.3776 },
  'Karlovarský kraj': { lat: 50.2327, lng: 12.8712 },
  'Ústecký kraj': { lat: 50.6607, lng: 14.0323 },
  'Liberecký kraj': { lat: 50.7663, lng: 15.0543 },
  'Královéhradecký kraj': { lat: 50.62, lng: 15.72 },
  'Pardubický kraj': { lat: 49.98, lng: 16.25 },
  'Vysočina': { lat: 49.3961, lng: 15.5912 },
  'Jihomoravský kraj': { lat: 48.94, lng: 16.65 },
  'Olomoucký kraj': { lat: 49.95, lng: 17.12 },
  'Zlínský kraj': { lat: 49.2244, lng: 17.6628 },
  'Moravskoslezský kraj': { lat: 49.58, lng: 18.35 },
  'Bratislavský kraj': { lat: 48.1486, lng: 17.1077 },
  'Trnavský kraj': { lat: 48.3774, lng: 17.5872 },
  'Trenčínský kraj': { lat: 48.8945, lng: 18.0444 },
  'Nitranský kraj': { lat: 48.3061, lng: 18.0764 },
  'Žilinský kraj': { lat: 49.08, lng: 19.35 },
  'Banskobystrický kraj': { lat: 48.7363, lng: 19.1462 },
  'Prešovský kraj': { lat: 49.14, lng: 20.28 },
  'Košický kraj': { lat: 48.7164, lng: 21.2611 },
};

const CITY_GEO_COORDS: Record<string, GeoPoint> = {
  // Seeded stays & top Czech destinations
  'celadna': { lat: 49.5493, lng: 18.3389 },
  'kvilda': { lat: 49.0184, lng: 13.5798 },
  'pec pod snezkou': { lat: 50.6933, lng: 15.7336 },
  'tatranska lomnica': { lat: 49.1643, lng: 20.2738 },
  'pavlov': { lat: 48.8744, lng: 16.6717 },
  'frymburk': { lat: 48.6656, lng: 14.1656 },
  'spindleruv mlyn': { lat: 50.7259, lng: 15.6095 },
  'mikulov': { lat: 48.8056, lng: 16.6378 },
  'jindrichuv hradec': { lat: 49.144, lng: 15.003 },
  'slapy': { lat: 49.8114, lng: 14.3982 },

  // Major Czech cities & mountain/lake/wine regions
  'praha': { lat: 50.0755, lng: 14.4378 },
  'brno': { lat: 49.1951, lng: 16.6068 },
  'ostrava': { lat: 49.8209, lng: 18.2625 },
  'plzen': { lat: 49.7384, lng: 13.3736 },
  'liberec': { lat: 50.7663, lng: 15.0543 },
  'olomouc': { lat: 49.5938, lng: 17.2509 },
  'ceske budejovice': { lat: 48.9745, lng: 14.4743 },
  'hradec kralove': { lat: 50.2104, lng: 15.8252 },
  'pardubice': { lat: 50.0343, lng: 15.7812 },
  'zlin': { lat: 49.2244, lng: 17.6628 },
  'karlovy vary': { lat: 50.2327, lng: 12.8712 },
  'marianske lazne': { lat: 49.9646, lng: 12.7012 },
  'frantiskovy lazne': { lat: 50.1199, lng: 12.3504 },
  'bozi dar': { lat: 50.4099, lng: 12.9242 },
  'klinovec': { lat: 50.3964, lng: 12.9679 },
  'lipno': { lat: 48.6379, lng: 14.2302 },
  'lipno nad vltavou': { lat: 48.6379, lng: 14.2302 },
  'cesky krumlov': { lat: 48.8127, lng: 14.3175 },
  'trebon': { lat: 49.0036, lng: 14.7706 },
  'telc': { lat: 49.1842, lng: 15.4528 },
  'zelezna ruda': { lat: 49.1375, lng: 13.2353 },
  'modrava': { lat: 49.0243, lng: 13.4979 },
  'kasperske hory': { lat: 49.1439, lng: 13.5553 },
  'harrachov': { lat: 50.7721, lng: 15.4317 },
  'rokytnice nad jizerou': { lat: 50.7256, lng: 15.4336 },
  'bedrichov': { lat: 50.7916, lng: 15.1422 },
  'vrchlabi': { lat: 50.627, lng: 15.6094 },
  'janske lazne': { lat: 50.6311, lng: 15.7805 },
  'adrspach': { lat: 50.6147, lng: 16.1128 },
  'dolni morava': { lat: 50.1235, lng: 16.7988 },
  'jesenik': { lat: 50.2294, lng: 17.2046 },
  'velke losiny': { lat: 50.0294, lng: 17.0439 },
  'karlova studanka': { lat: 50.0725, lng: 17.3069 },
  'roznov pod radhostem': { lat: 49.4585, lng: 18.143 },
  'velke karlovice': { lat: 49.3608, lng: 18.2836 },
  'frenstat pod radhostem': { lat: 49.5483, lng: 18.2108 },
  'ostravice': { lat: 49.5326, lng: 18.3905 },
  'luhacovice': { lat: 49.0998, lng: 17.7575 },
  'lednice': { lat: 48.7999, lng: 16.8033 },
  'valtice': { lat: 48.7405, lng: 16.7556 },
  'znojmo': { lat: 48.8555, lng: 16.0488 },
  'vranov nad dyji': { lat: 48.8946, lng: 15.8124 },
  'velke bilovice': { lat: 48.8492, lng: 16.8923 },
  'palava': { lat: 48.85, lng: 16.65 },
  'orlik': { lat: 49.5128, lng: 14.1695 },
  'hrensko': { lat: 50.8744, lng: 14.2367 },
  'jetrichovice': { lat: 50.8515, lng: 14.3941 },
  'turnov': { lat: 50.5874, lng: 15.1569 },
  'jicin': { lat: 50.4372, lng: 15.3516 },
  'kutna hora': { lat: 49.9484, lng: 15.2682 },
  'karlstejn': { lat: 49.9395, lng: 14.1881 },
  'nove mesto na morave': { lat: 49.5614, lng: 16.0742 },

  // Major Slovak destinations
  'bratislava': { lat: 48.1486, lng: 17.1077 },
  'vysoke tatry': { lat: 49.146, lng: 20.221 },
  'strbske pleso': { lat: 49.1195, lng: 20.0631 },
  'stary smokovec': { lat: 49.1404, lng: 20.2213 },
  'poprad': { lat: 49.0511, lng: 20.2954 },
  'demanovska dolina': { lat: 48.972, lng: 19.5819 },
  'jasna': { lat: 48.9711, lng: 19.5807 },
  'liptovsky mikulas': { lat: 49.0836, lng: 19.6118 },
  'besenova': { lat: 49.0998, lng: 19.4422 },
  'donovaly': { lat: 48.8781, lng: 19.2241 },
  'terchova': { lat: 49.2577, lng: 19.0315 },
  'piestany': { lat: 48.5918, lng: 17.8281 },
  'bojnice': { lat: 48.7851, lng: 18.5864 },
  'banska stiavnica': { lat: 48.4587, lng: 18.8931 },
  'banska bystrica': { lat: 48.7363, lng: 19.1462 },
  'kosice': { lat: 48.7164, lng: 21.2611 },
  'zilina': { lat: 49.2231, lng: 18.7394 },
};

function normalizeGeoKey(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function deterministicHash(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

/**
 * Returns approximate privacy-safe coordinates for an offer based on its city/region.
 * Applies a small deterministic offset (~1.2–2.2 km) so exact addresses stay hidden
 * prior to payment and co-located stays remain distinctly clickable on the map.
 */
export function getApproximateOfferCoords(offer: Pick<PublicOffer, 'id' | 'slug' | 'city' | 'region'>): GeoPoint {
  const cityKey = normalizeGeoKey(offer.city || '');
  let base: GeoPoint | undefined = CITY_GEO_COORDS[cityKey];

  if (!base && cityKey) {
    for (const [knownCity, point] of Object.entries(CITY_GEO_COORDS)) {
      if (cityKey.includes(knownCity) || knownCity.includes(cityKey)) {
        base = point;
        break;
      }
    }
  }

  if (!base) {
    base = REGION_GEO_CENTERS[offer.region] || CZ_SK_DEFAULT_CENTER;
  }

  const h1 = deterministicHash(`${offer.id}-${offer.slug}-lat`);
  const h2 = deterministicHash(`${offer.id}-${offer.slug}-lng`);
  const angle = ((h1 % 360) * Math.PI) / 180;
  // ~0.011–0.019 deg lat (~1.2 to 2.1 km) privacy ring
  const dist = 0.011 + (h2 % 80) * 0.0001;

  return {
    lat: Number((base.lat + Math.sin(angle) * dist).toFixed(5)),
    lng: Number((base.lng + Math.cos(angle) * dist * 1.45).toFixed(5)),
  };
}
