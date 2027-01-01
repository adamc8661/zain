import type { PublicOffer } from './types';

export interface CuratedCollection {
  id: string;
  title: string;
  subtitle: string;
  moodTag: string;
  image: string;
}

export const CURATED_COLLECTIONS: readonly CuratedCollection[] = [
  {
    id: 'wellness',
    title: 'Sauna a horký sud',
    subtitle: 'Privátní teplo s výhledem do lesa',
    moodTag: 'Wellness a relax',
    image: '/src/assets/images/interior_sauna_forest_1798043426770.jpg',
  },
  {
    id: 'samota',
    title: 'Samota a klid',
    subtitle: 'Místa mimo silnice a davy',
    moodTag: 'Samota v přírodě',
    image: '/src/assets/images/offer_tinyhouse_svycarsko_1797870908877.jpg',
  },
  {
    id: 'voda',
    title: 'U vody a molo',
    subtitle: 'Hausbóty, rybníky i lipenské zátoky',
    moodTag: 'U vody',
    image: '/src/assets/images/offer_hausbot_slapy_1797448171811.jpg',
  },
  {
    id: 'praha',
    title: 'Do hodiny od Prahy',
    subtitle: 'Spontánní odjezd po práci bez dlouhé cesty',
    moodTag: 'Do hodiny od Prahy',
    image: '/src/assets/images/offer_vila_sazava_1797870883002.jpg',
  },
];

export interface EditorialHighlight {
  title: string;
  detail: string;
}

export function getOfferHighlights(offer: PublicOffer): EditorialHighlight[] {
  const items: EditorialHighlight[] = [];
  const has = (name: string) => offer.amenities.includes(name);

  if (has('Sauna') && has('Venkovní koupací sud')) {
    items.push({
      title: 'Soukromé wellness po celý pobyt',
      detail: 'Sauna i vyhřívaný koupací sud bez sdílení s jinými hosty.',
    });
  } else if (has('Sauna') || has('Vířivka') || has('Venkovní koupací sud')) {
    items.push({
      title: 'Soukromý relax v ceně pobytu',
      detail: has('Sauna')
        ? 'Privátní sauna připravená jen pro vás přímo u ubytování.'
        : 'Venkovní teplá koupel pod širým nebem bez časového omezení.',
    });
  } else if (has('Bazén')) {
    items.push({
      title: 'Vyhřívaný bazén s výhledem',
      detail: 'Vlastní terasa a klidné koupání přímo v rámci objektu.',
    });
  } else if (has('Snídaně v ceně')) {
    items.push({
      title: 'Domácí snídaně v ceně',
      detail: 'Ráno bez starostí: čerstvé pečivo, káva a lokální suroviny.',
    });
  } else if (has('Soukromé molo')) {
    items.push({
      title: 'Přímý vstup k vodě',
      detail: 'Vlastní dřevěné molo a klidná hladina hned u terasy.',
    });
  } else {
    items.push({
      title: 'Prověřené místo s charakterem',
      detail: `${offer.property_type} v lokalitě ${offer.city} s hodnocením hostů.`,
    });
  }

  if (has('Celý objekt')) {
    items.push({
      title: `Celý objekt jen pro vás (až ${offer.capacity} osob)`,
      detail: has('Krb')
        ? 'Naprosté soukromí, připravené dřevo ke krbu a vlastní zázemí.'
        : 'Žádní cizí hosté, celý dům i venkovní posezení patří jen vám.',
    });
  } else if (has('Jen pro dospělé')) {
    items.push({
      title: 'Klidný pobyt jen pro dospělé',
      detail: 'Tichá atmosféra pro odpočinek ve dvou bez ruchu.',
    });
  } else {
    items.push({
      title: `Komfortní zázemí pro až ${offer.capacity} hosty`,
      detail: `Příjezd od ${offer.checkin_time || '15:00'} a odjezd do ${offer.checkout_time || '10:00'}.`,
    });
  }

  items.push({
    title: offer.ical_connected
      ? 'Živá dostupnost přímo z kalendáře'
      : `Last minute sleva ${offer.discount_percent} %`,
    detail: offer.ical_connected
      ? 'Obsazené dny stahujeme automaticky, vidíte jen skutečně volné termíny.'
      : 'Přímá cena od majitele bez skrytých poplatků navíc.',
  });

  return items.slice(0, 3);
}

export interface GuestReview {
  id: string;
  author: string;
  group: string;
  dateLabel: string;
  rating: number;
  text: string;
}

export interface ReviewBreakdown {
  cleanliness: number;
  location: number;
  communication: number;
  reviews: GuestReview[];
}

const REVIEW_AUTHORS = [
  { author: 'Klára a Tomáš V.', group: 'Pár' },
  { author: 'Michaela Dvořáková', group: 'Rodina s dětmi' },
  { author: 'Jakub Šimek', group: 'Skupina přátel' },
  { author: 'Veronika Křížová', group: 'Pár' },
  { author: 'Ondřej a Petra M.', group: 'Pár' },
  { author: 'Lukáš Marek', group: 'Rodina' },
  { author: 'Tereza Nováková', group: 'Pár' },
  { author: 'Martin Hruška', group: 'Skupina přátel' },
  { author: 'Barbora Pokorná', group: 'Pár' },
] as const;

const REVIEW_MONTHS = ['Listopad 2026', 'Říjen 2026', 'Září 2026', 'Srpen 2026'] as const;

export function getOfferReviews(offer: PublicOffer): ReviewBreakdown {
  const baseScore = offer.rating_score > 0 ? offer.rating_score : 4.92;
  const seed = Math.abs(offer.id * 17 + offer.city.length * 7);
  const has = (name: string) => offer.amenities.includes(name);

  const cleanliness = Math.min(5, Number((baseScore + 0.04).toFixed(2)));
  const location = Math.min(5, Number((baseScore + 0.02).toFixed(2)));
  const communication = Math.min(5, Number((baseScore + 0.05).toFixed(2)));

  const wellnessLine = has('Sauna')
    ? 'Nejvíc jsme si užili večerní saunu s výhledem do tmy. Dřevo i ručníky byly připravené hned při příjezdu.'
    : has('Venkovní koupací sud')
      ? 'Horký koupací sud pod hvězdami byl přesně to, kvůli čemu jsme z města vypadli.'
      : has('Bazén')
        ? 'Vyhřívaný bazén a klidná terasa nad krajinou předčily fotky, naprostý balzám.'
        : has('Soukromé molo')
          ? 'Ranní káva na vlastním molu přímo nad hladinou byla nejlepší část celého víkendu.'
          : has('Snídaně v ceně')
            ? 'Ranní snídaně z místních surovin a čerstvá káva nás nadchly hned první den.'
            : 'Interiér je zařízený s velkým citem pro detail a všude voní dřevo a čerstvé povlečení.';

  const secondLine = has('Krb')
    ? `Přes den jsme vyrazili na výlet kolem lokality ${offer.city} a večer praskala krbová kamna. Vše bylo perfektně uklizené a teplé už při našem příjezdu.`
    : has('Mazlíčci povoleni')
      ? `Velké plus za vstřícnost vůči našemu psovi i skvělou polohu v okolí ${offer.city}. Předání klíčů proběhlo během dvou minut bez komplikací.`
      : `V okolí ${offer.city} je úžasný klid a spousta míst na procházky. Rezervace na poslední chvíli proběhla hladce a majitel poslal přesné instrukce předem.`;

  const thirdLine = has('Celý objekt')
    ? `Skvělý poměr ceny a soukromí. Celý objekt jsme měli jen pro sebe a oproti běžné ceně jsme výrazně ušetřili. Určitě se vrátíme i mimo sezónu.`
    : `Vše přesně odpovídalo popisu i fotkám, komunikace s majitelem byla blesková a odjížděli jsme dokonale odpočatí. Doporučujeme bez váhání.`;

  const texts = [wellnessLine, secondLine, thirdLine];

  const reviews: GuestReview[] = texts.map((text, idx) => {
    const profile = REVIEW_AUTHORS[(seed + idx * 2) % REVIEW_AUTHORS.length];
    const groupLabel =
      offer.capacity <= 2
        ? 'Pár'
        : idx === 1 && offer.capacity >= 4
          ? 'Rodina'
          : profile.group;
    return {
      id: `${offer.id}-rev-${idx}`,
      author: profile.author,
      group: groupLabel,
      dateLabel: REVIEW_MONTHS[(seed + idx) % REVIEW_MONTHS.length],
      rating: idx === 2 && baseScore < 4.9 ? 4.8 : 5,
      text,
    };
  });

  return {
    cleanliness,
    location,
    communication,
    reviews,
  };
}
