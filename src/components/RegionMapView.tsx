import {
  ArrowRight,
  Calendar,
  Eye,
  Maximize2,
  Minus,
  Plus,
  Users,
  X,
  Zap,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import { getApproximateOfferCoords, type GeoPoint } from '../shared/geo';
import {
  formatCzk,
  formatDateRangeCz,
  formatNightsCz,
  type PublicOffer,
} from '../shared/types';
import { BrandPin } from './BrandLogo';

interface RegionMapViewProps {
  offers: PublicOffer[];
  onSelectOffer: (slug: string) => void;
  onQuickView?: (offer: PublicOffer) => void;
}

interface ProjectedPoint {
  x: number;
  y: number;
}

interface PlottedOffer {
  offer: PublicOffer;
  coords: GeoPoint;
  point: ProjectedPoint;
}

// Self-contained equirectangular projection tuned specifically for Czechia & Slovakia (47.55°–51.25°N, 11.8°–22.85°E)
const SVG_WIDTH = 860;
const SVG_HEIGHT = 430;
const MIN_LNG = 11.75;
const MAX_LNG = 22.85;
const MIN_LAT = 47.48;
const MAX_LAT = 51.28;

function projectLatLng(lat: number, lng: number): ProjectedPoint {
  const x = ((lng - MIN_LNG) / (MAX_LNG - MIN_LNG)) * SVG_WIDTH;
  const y = ((MAX_LAT - lat) / (MAX_LAT - MIN_LAT)) * SVG_HEIGHT;
  return { x, y };
}

function buildSvgPath(coords: [number, number][], close = false): string {
  return (
    coords
      .map(([lat, lng], idx) => {
        const { x, y } = projectLatLng(lat, lng);
        return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ') + (close ? ' Z' : '')
  );
}

// Accurate real-world geographic border vertices [lat, lng] for Czechia
const CZECHIA_BORDER: [number, number][] = [
  [50.25, 12.1],
  [50.38, 12.42],
  [50.44, 12.92],
  [50.65, 13.42],
  [50.79, 13.92],
  [51.03, 14.32],
  [50.86, 14.82],
  [50.94, 15.18],
  [50.78, 15.55],
  [50.74, 15.88],
  [50.62, 16.22],
  [50.32, 16.48],
  [50.15, 16.72],
  [50.39, 17.12],
  [50.27, 17.64],
  [49.98, 18.12],
  [49.92, 18.52],
  [49.55, 18.85],
  [49.38, 18.42],
  [49.18, 18.12],
  [48.95, 17.88],
  [48.84, 17.42],
  [48.62, 16.95],
  [48.77, 16.45],
  [48.83, 15.85],
  [48.98, 15.18],
  [48.68, 14.75],
  [48.56, 14.32],
  [48.78, 13.84],
  [49.02, 13.48],
  [49.24, 13.1],
  [49.42, 12.74],
  [49.74, 12.42],
  [50.02, 12.38],
  [50.15, 12.12],
];

// Accurate real-world geographic border vertices [lat, lng] for Slovakia
const SLOVAKIA_BORDER: [number, number][] = [
  [49.55, 18.85],
  [49.61, 19.35],
  [49.42, 19.72],
  [49.26, 20.18],
  [49.41, 20.68],
  [49.44, 21.32],
  [49.28, 21.85],
  [49.09, 22.56],
  [48.64, 22.34],
  [48.38, 22.14],
  [48.36, 21.62],
  [48.55, 21.18],
  [48.52, 20.52],
  [48.24, 20.12],
  [48.12, 19.55],
  [48.06, 18.92],
  [47.82, 18.74],
  [47.76, 18.14],
  [47.88, 17.55],
  [48.04, 17.16],
  [48.24, 16.96],
  [48.62, 16.95],
  [48.84, 17.42],
  [48.95, 17.88],
  [49.18, 18.12],
  [49.38, 18.42],
];

// Major rivers for natural cartographic context
const RIVERS: [number, number][][] = [
  // Vltava
  [
    [48.66, 14.18],
    [48.97, 14.47],
    [49.45, 14.18],
    [49.82, 14.41],
    [50.08, 14.42],
    [50.35, 14.48],
  ],
  // Labe
  [
    [50.72, 15.61],
    [50.21, 15.82],
    [50.03, 15.78],
    [50.15, 15.1],
    [50.35, 14.48],
    [50.56, 14.12],
    [50.87, 14.23],
  ],
  // Morava
  [
    [50.12, 16.82],
    [49.59, 17.25],
    [49.22, 17.52],
    [48.88, 17.08],
    [48.62, 16.95],
    [48.18, 16.97],
  ],
  // Váh
  [
    [49.08, 19.62],
    [49.22, 18.74],
    [48.89, 18.04],
    [48.59, 17.82],
    [48.15, 17.92],
    [47.76, 18.14],
  ],
  // Dunaj (southern border)
  [
    [48.15, 17.02],
    [47.92, 17.54],
    [47.76, 18.14],
    [47.82, 18.74],
  ],
];

// Mountain labels for instant Czech & Slovak holiday orientation
const MOUNTAIN_LABELS: { name: string; lat: number; lng: number }[] = [
  { name: 'KRKONOŠE', lat: 50.72, lng: 15.65 },
  { name: 'ŠUMAVA', lat: 48.98, lng: 13.68 },
  { name: 'BESKYDY', lat: 49.48, lng: 18.38 },
  { name: 'JESENÍKY', lat: 50.14, lng: 17.22 },
  { name: 'PÁLAVA', lat: 48.86, lng: 16.65 },
  { name: 'VYSOKÉ TATRY', lat: 49.18, lng: 20.15 },
  { name: 'NÍZKE TATRY', lat: 48.94, lng: 19.55 },
];

// Subtle major reference cities
const REFERENCE_CITIES: { name: string; lat: number; lng: number; major?: boolean }[] = [
  { name: 'Praha', lat: 50.0755, lng: 14.4378, major: true },
  { name: 'Brno', lat: 49.1951, lng: 16.6068, major: true },
  { name: 'Ostrava', lat: 49.8209, lng: 18.2625 },
  { name: 'Plzeň', lat: 49.7384, lng: 13.3736 },
  { name: 'Liberec', lat: 50.7663, lng: 15.0543 },
  { name: 'Č. Budějovice', lat: 48.9745, lng: 14.4743 },
  { name: 'Olomouc', lat: 49.5938, lng: 17.2509 },
  { name: 'Bratislava', lat: 48.1486, lng: 17.1077, major: true },
  { name: 'Žilina', lat: 49.2231, lng: 18.7394 },
  { name: 'Košice', lat: 48.7164, lng: 21.2611 },
];

interface CameraViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

const DEFAULT_VIEWBOX: CameraViewBox = { x: 0, y: 0, w: SVG_WIDTH, h: SVG_HEIGHT };

function clampViewBox(vb: CameraViewBox): CameraViewBox {
  const minW = SVG_WIDTH / 3.8;
  const maxW = SVG_WIDTH;
  const w = Math.max(minW, Math.min(maxW, vb.w));
  const h = (w / SVG_WIDTH) * SVG_HEIGHT;
  const maxX = SVG_WIDTH - w;
  const maxY = SVG_HEIGHT - h;
  const x = Math.max(0, Math.min(maxX, vb.x));
  const y = Math.max(0, Math.min(maxY, vb.y));
  return { x, y, w, h };
}

export function RegionMapView({
  offers,
  onSelectOffer,
  onQuickView,
}: RegionMapViewProps) {
  const [selectedRegion, setSelectedRegion] = useState<string | null>(null);
  const [selectedOfferId, setSelectedOfferId] = useState<number | null>(null);
  const [hoveredOfferId, setHoveredOfferId] = useState<number | null>(null);
  const [viewBox, setViewBox] = useState<CameraViewBox>(DEFAULT_VIEWBOX);
  const [isDragging, setIsDragging] = useState(false);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragStartRef = useRef<{
    clientX: number;
    clientY: number;
    vb: CameraViewBox;
    moved: boolean;
  } | null>(null);

  const czechiaPath = useMemo(() => buildSvgPath(CZECHIA_BORDER, true), []);
  const slovakiaPath = useMemo(() => buildSvgPath(SLOVAKIA_BORDER, true), []);
  const riverPaths = useMemo(() => RIVERS.map((r) => buildSvgPath(r, false)), []);

  const byRegion = useMemo(() => {
    const map = new Map<string, PublicOffer[]>();
    for (const offer of offers) {
      const existing = map.get(offer.region) || [];
      existing.push(offer);
      map.set(offer.region, existing);
    }
    return map;
  }, [offers]);

  const activeRegionEntries = useMemo(() => Array.from(byRegion.entries()), [byRegion]);

  const activeOffers = useMemo(() => {
    if (selectedRegion && byRegion.has(selectedRegion)) {
      return byRegion.get(selectedRegion)!;
    }
    return offers;
  }, [selectedRegion, byRegion, offers]);

  const plottedOffers = useMemo<PlottedOffer[]>(
    () =>
      activeOffers.map((offer) => {
        const coords = getApproximateOfferCoords(offer);
        return {
          offer,
          coords,
          point: projectLatLng(coords.lat, coords.lng),
        };
      }),
    [activeOffers]
  );

  // Order pins so hovered & selected always render on top in SVG paint order
  const orderedPlottedOffers = useMemo(() => {
    return [...plottedOffers].sort((a, b) => {
      const rank = (id: number) => (id === selectedOfferId ? 2 : id === hoveredOfferId ? 1 : 0);
      return rank(a.offer.id) - rank(b.offer.id);
    });
  }, [plottedOffers, selectedOfferId, hoveredOfferId]);

  const selectedPlotted = useMemo(
    () => plottedOffers.find((item) => item.offer.id === selectedOfferId) || null,
    [plottedOffers, selectedOfferId]
  );

  // Zoom scale factor for counter-scaling pins so they stay crisp & proportionate
  const zoomRatio = SVG_WIDTH / viewBox.w;
  const pinScale = 1 / Math.pow(zoomRatio, 0.72);

  // Clear selection if current filters removed the selected offer
  useEffect(() => {
    if (selectedOfferId !== null && !activeOffers.some((o) => o.id === selectedOfferId)) {
      setSelectedOfferId(null);
    }
  }, [activeOffers, selectedOfferId]);

  const fitOffersView = useCallback((items: PlottedOffer[]) => {
    if (items.length === 0) {
      setViewBox(DEFAULT_VIEWBOX);
      return;
    }
    if (items.length === 1) {
      const p = items[0].point;
      const w = SVG_WIDTH / 2.2;
      const h = (w / SVG_WIDTH) * SVG_HEIGHT;
      setViewBox(clampViewBox({ x: p.x - w / 2, y: p.y - h / 2, w, h }));
      return;
    }
    const xs = items.map((i) => i.point.x);
    const ys = items.map((i) => i.point.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const spanX = Math.max(180, maxX - minX + 180);
    const spanY = Math.max(110, maxY - minY + 130);
    const neededW = Math.max(spanX, (spanY * SVG_WIDTH) / SVG_HEIGHT);
    const w = Math.min(SVG_WIDTH, Math.max(SVG_WIDTH / 2.6, neededW));
    const h = (w / SVG_WIDTH) * SVG_HEIGHT;
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    setViewBox(clampViewBox({ x: cx - w / 2, y: cy - h / 2, w, h }));
  }, []);

  // Automatically zoom to region when region chip changes
  useEffect(() => {
    if (selectedRegion) {
      fitOffersView(plottedOffers);
    } else {
      setViewBox(DEFAULT_VIEWBOX);
    }
  }, [selectedRegion, plottedOffers, fitOffersView]);

  const focusPoint = useCallback((point: ProjectedPoint, targetZoom = 2.0) => {
    setViewBox((prev) => {
      const currentZoom = SVG_WIDTH / prev.w;
      const nextZoom = Math.max(currentZoom, targetZoom);
      const w = SVG_WIDTH / nextZoom;
      const h = (w / SVG_WIDTH) * SVG_HEIGHT;
      // Bias view slightly downward so the bottom floating preview card never covers the pin
      return clampViewBox({
        x: point.x - w / 2,
        y: point.y - h * 0.36,
        w,
        h,
      });
    });
  }, []);

  const handleSelectPin = (item: PlottedOffer) => {
    setSelectedOfferId(item.offer.id);
    focusPoint(item.point, 2.0);
  };

  const handleZoomBy = (factor: number, anchor?: { x: number; y: number }) => {
    setViewBox((prev) => {
      const nextW = prev.w / factor;
      const nextH = (nextW / SVG_WIDTH) * SVG_HEIGHT;
      const ax = anchor ? anchor.x : prev.x + prev.w / 2;
      const ay = anchor ? anchor.y : prev.y + prev.h / 2;
      const ratioX = (ax - prev.x) / prev.w;
      const ratioY = (ay - prev.y) / prev.h;
      return clampViewBox({
        x: ax - ratioX * nextW,
        y: ay - ratioY * nextH,
        w: nextW,
        h: nextH,
      });
    });
  };

  const handleWheel = (e: ReactWheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const relX = (e.clientX - rect.left) / rect.width;
    const relY = (e.clientY - rect.top) / rect.height;
    const anchor = {
      x: viewBox.x + relX * viewBox.w,
      y: viewBox.y + relY * viewBox.h,
    };
    handleZoomBy(e.deltaY < 0 ? 1.25 : 0.8, anchor);
  };

  const handlePointerDown = (e: ReactMouseEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    dragStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      vb: viewBox,
      moved: false,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: ReactMouseEvent<SVGSVGElement>) => {
    const drag = dragStartRef.current;
    const rect = svgRef.current?.getBoundingClientRect();
    if (!drag || !rect) return;
    const dxPx = e.clientX - drag.clientX;
    const dyPx = e.clientY - drag.clientY;
    if (Math.abs(dxPx) > 3 || Math.abs(dyPx) > 3) {
      drag.moved = true;
    }
    const dxSvg = (dxPx / rect.width) * drag.vb.w;
    const dySvg = (dyPx / rect.height) * drag.vb.h;
    setViewBox(
      clampViewBox({
        ...drag.vb,
        x: drag.vb.x - dxSvg,
        y: drag.vb.y - dySvg,
      })
    );
  };

  const handlePointerUp = () => {
    dragStartRef.current = null;
    setIsDragging(false);
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
      {/* Left: Self-Contained Interactive Vector Map of CZ & SK */}
      <div className="lg:col-span-7 overflow-hidden bg-[#FAF9F6] p-4 sm:p-5 ring-1 ring-stone-200/90">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-editorial text-lg font-semibold text-[#161A18]">
              Interaktivní mapa pobytů v ČR a na Slovensku
            </h3>
            <p className="text-xs text-zinc-500">
              Klikněte na špendlík pro náhled pobytu. Mapu můžete přibližovat i posouvat tažením.
            </p>
          </div>
          {selectedRegion && (
            <button
              type="button"
              onClick={() => {
                setSelectedRegion(null);
                setSelectedOfferId(null);
              }}
              className="bg-white px-3 py-1.5 text-xs font-bold text-[#00B86B] ring-1 ring-[#00B86B]/30 hover:bg-[#00B86B] hover:text-white transition-colors cursor-pointer"
            >
              Všechny kraje ({offers.length})
            </button>
          )}
        </div>

        {/* Self-contained interactive SVG map viewport */}
        <div className="relative h-[430px] sm:h-[490px] w-full overflow-hidden bg-[#EDF3EE] ring-1 ring-stone-300/90 select-none">
          <svg
            ref={svgRef}
            viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.w} ${viewBox.h}`}
            preserveAspectRatio="xMidYMid slice"
            onWheel={handleWheel}
            onMouseDown={handlePointerDown}
            onMouseMove={handlePointerMove}
            onMouseUp={handlePointerUp}
            onMouseLeave={handlePointerUp}
            onClick={() => {
              if (!dragStartRef.current?.moved) {
                setSelectedOfferId(null);
              }
            }}
            className={`h-full w-full ${isDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
            role="img"
            aria-label="Interaktivní mapa volných last minute pobytů v Česku a na Slovensku"
          >
            {/* Soft cartographic latitude/longitude graticule */}
            <g stroke="#DCE5DE" strokeWidth={0.8 / zoomRatio} strokeDasharray={`${3 / zoomRatio} ${5 / zoomRatio}`}>
              {[48, 49, 50, 51].map((lat) => {
                const { y } = projectLatLng(lat, MIN_LNG);
                return <line key={`lat-${lat}`} x1={0} y1={y} x2={SVG_WIDTH} y2={y} />;
              })}
              {[13, 14, 15, 16, 17, 18, 19, 20, 21, 22].map((lng) => {
                const { x } = projectLatLng(MAX_LAT, lng);
                return <line key={`lng-${lng}`} x1={x} y1={0} x2={x} y2={SVG_HEIGHT} />;
              })}
            </g>

            {/* Czechia land silhouette */}
            <path
              d={czechiaPath}
              fill="#FFFFFF"
              stroke="#B7C9BC"
              strokeWidth={1.8 / Math.sqrt(zoomRatio)}
              strokeLinejoin="miter"
            />

            {/* Slovakia land silhouette */}
            <path
              d={slovakiaPath}
              fill="#FFFFFF"
              stroke="#B7C9BC"
              strokeWidth={1.8 / Math.sqrt(zoomRatio)}
              strokeLinejoin="miter"
            />

            {/* Rivers */}
            <g
              fill="none"
              stroke="#D2E4EB"
              strokeWidth={1.7 / Math.sqrt(zoomRatio)}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {riverPaths.map((d, idx) => (
                <path key={idx} d={d} />
              ))}
            </g>

            {/* Subtle mountain range labels */}
            <g pointerEvents="none">
              {MOUNTAIN_LABELS.map((m) => {
                const { x, y } = projectLatLng(m.lat, m.lng);
                return (
                  <text
                    key={m.name}
                    x={x}
                    y={y}
                    textAnchor="middle"
                    fontSize={8.5 * pinScale}
                    fontWeight="700"
                    fontFamily="Open Sans, sans-serif"
                    fill="#B7C6BC"
                    letterSpacing="0.14em"
                  >
                    {m.name}
                  </text>
                );
              })}
            </g>

            {/* Country watermarks */}
            <g pointerEvents="none">
              {(() => {
                const cz = projectLatLng(49.72, 15.35);
                const sk = projectLatLng(48.62, 19.35);
                return (
                  <>
                    <text
                      x={cz.x}
                      y={cz.y}
                      textAnchor="middle"
                      fontSize={13 * pinScale}
                      fontWeight="700"
                      fontFamily="Open Sans, sans-serif"
                      fill="#CAD7CE"
                      letterSpacing="0.22em"
                    >
                      ČESKO
                    </text>
                    <text
                      x={sk.x}
                      y={sk.y}
                      textAnchor="middle"
                      fontSize={12 * pinScale}
                      fontWeight="700"
                      fontFamily="Open Sans, sans-serif"
                      fill="#CAD7CE"
                      letterSpacing="0.22em"
                    >
                      SLOVENSKO
                    </text>
                  </>
                );
              })()}
            </g>

            {/* Reference cities for orientation */}
            <g pointerEvents="none">
              {REFERENCE_CITIES.map((c) => {
                const { x, y } = projectLatLng(c.lat, c.lng);
                const dotSize = (c.major ? 4.5 : 3.2) * pinScale;
                return (
                  <g key={c.name} transform={`translate(${x}, ${y})`}>
                    <rect
                      x={-dotSize / 2}
                      y={-dotSize / 2}
                      width={dotSize}
                      height={dotSize}
                      fill={c.major ? '#8B9A92' : '#AAB8B0'}
                    />
                    <text
                      x={dotSize + 3 * pinScale}
                      y={3 * pinScale}
                      fontSize={(c.major ? 10 : 8.8) * pinScale}
                      fontWeight={c.major ? '700' : '600'}
                      fontFamily="Open Sans, sans-serif"
                      fill={c.major ? '#7A8981' : '#96A69D'}
                    >
                      {c.name}
                    </text>
                  </g>
                );
              })}
            </g>

            {/* Approximate privacy zone circle around currently selected stay */}
            {selectedPlotted && (
              <g
                transform={`translate(${selectedPlotted.point.x}, ${selectedPlotted.point.y})`}
                pointerEvents="none"
              >
                <circle
                  cx={0}
                  cy={0}
                  r={24 * pinScale}
                  fill="#00B86B"
                  fillOpacity="0.14"
                  stroke="#00B86B"
                  strokeWidth={1.5 * pinScale}
                  strokeDasharray={`${4 * pinScale} ${3 * pinScale}`}
                />
              </g>
            )}

            {/* Individual stay pins with signature zain.cz sharp geometric pin + price tag */}
            {orderedPlottedOffers.map((item) => {
              const { offer, point } = item;
              const isSelected = selectedOfferId === offer.id;
              const isHovered = hoveredOfferId === offer.id;
              const label = formatCzk(offer.discount_price);
              const boxW = Math.max(76, label.length * 6.8 + 18);
              const boxH = 24;
              const boost = isSelected ? 1.09 : isHovered ? 1.05 : 1;

              return (
                <g
                  key={offer.id}
                  transform={`translate(${point.x}, ${point.y}) scale(${pinScale * boost})`}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleSelectPin(item);
                  }}
                  onMouseEnter={() => setHoveredOfferId(offer.id)}
                  onMouseLeave={() =>
                    setHoveredOfferId((prev) => (prev === offer.id ? null : prev))
                  }
                  className="cursor-pointer"
                >
                  {/* Soft focus halo on hover/select */}
                  {(isSelected || isHovered) && (
                    <rect
                      x={-boxW / 2 - 3}
                      y={-boxH - 16}
                      width={boxW + 6}
                      height={boxH + 6}
                      fill="#00B86B"
                      fillOpacity={isSelected ? 0.24 : 0.14}
                    />
                  )}

                  {/* Sharp price tag */}
                  <rect
                    x={-boxW / 2}
                    y={-boxH - 13}
                    width={boxW}
                    height={boxH}
                    fill={isSelected ? '#00B86B' : isHovered ? '#161A18' : '#FFFFFF'}
                    stroke={isSelected ? '#009E5B' : isHovered ? '#161A18' : '#00B86B'}
                    strokeWidth="1.4"
                    style={{
                      filter: 'drop-shadow(0px 3px 6px rgba(22, 26, 24, 0.18))',
                    }}
                  />
                  <text
                    x="0"
                    y={-boxH / 2 - 9}
                    textAnchor="middle"
                    fontSize="10.5"
                    fontWeight="700"
                    fontFamily="Open Sans, sans-serif"
                    fill={isSelected || isHovered ? '#FFFFFF' : '#161A18'}
                  >
                    {label}
                  </text>

                  {/* Signature zain.cz sharp geometric location pin pointing cleanly to coordinate (0,0) */}
                  <g transform="translate(-6, -13.6)">
                    <path
                      fillRule="evenodd"
                      clipRule="evenodd"
                      d="M6 0L12 5.4L6 13.6L0 5.4L6 0ZM6 3.4L4.1 5.3L6 7.2L7.9 5.3L6 3.4Z"
                      fill={isSelected || isHovered ? '#161A18' : '#00B86B'}
                    />
                  </g>
                </g>
              );
            })}
          </svg>

          {/* Top-left count badge */}
          <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-2 bg-white/95 px-3 py-1.5 text-[11px] font-semibold text-[#161A18] shadow-sm ring-1 ring-stone-200/90">
            <BrandPin className="h-3.5 w-3 text-[#00B86B]" />
            <span className="tabular-nums font-bold">
              {activeOffers.length}{' '}
              {activeOffers.length === 1
                ? 'pobyt na mapě'
                : activeOffers.length < 5
                  ? 'pobyty na mapě'
                  : 'pobytů na mapě'}
            </span>
          </div>

          {/* Top-right sharp zoom & reset controls */}
          <div className="absolute right-3 top-3 flex flex-col gap-1.5">
            <div className="flex flex-col bg-white shadow-sm ring-1 ring-stone-300/90">
              <button
                type="button"
                onClick={() => handleZoomBy(1.35)}
                aria-label="Přiblížit mapu"
                title="Přiblížit"
                className="flex h-8 w-8 items-center justify-center text-[#161A18] hover:bg-stone-100 border-b border-stone-200 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => handleZoomBy(0.74)}
                aria-label="Oddálit mapu"
                title="Oddálit"
                className="flex h-8 w-8 items-center justify-center text-[#161A18] hover:bg-stone-100 cursor-pointer"
              >
                <Minus className="h-4 w-4" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedOfferId(null);
                if (selectedRegion) {
                  fitOffersView(plottedOffers);
                } else {
                  setViewBox(DEFAULT_VIEWBOX);
                }
              }}
              aria-label="Zobrazit celou mapu"
              title="Zobrazit celou mapu"
              className="flex h-8 w-8 items-center justify-center bg-white text-[#161A18] shadow-sm ring-1 ring-stone-300/90 hover:bg-[#00B86B] hover:text-white transition-colors cursor-pointer"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Floating In-Map Preview Card when a stay pin is clicked */}
          {selectedPlotted && (
            <div className="absolute inset-x-3 bottom-3 z-20 max-w-md bg-white shadow-[0_16px_40px_rgba(22,26,24,0.22)] ring-1 ring-stone-300/90">
              <div className="flex flex-col sm:flex-row">
                <div className="relative h-32 sm:h-auto sm:w-36 shrink-0 bg-stone-100 overflow-hidden">
                  {selectedPlotted.offer.images[0] && (
                    <img
                      src={selectedPlotted.offer.images[0]}
                      alt={selectedPlotted.offer.public_title}
                      className="h-full w-full object-cover"
                    />
                  )}
                  <span className="absolute left-2 top-2 bg-[#00B86B] px-2 py-0.5 text-[10px] font-bold text-white tabular-nums">
                    -{selectedPlotted.offer.discount_percent} %
                  </span>
                </div>

                <div className="min-w-0 flex-1 p-3.5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1 text-[11px] font-semibold text-zinc-500 truncate">
                          <BrandPin className="h-3 w-2.5 shrink-0 text-[#00B86B]" />
                          <span className="truncate">
                            {selectedPlotted.offer.property_type} • {selectedPlotted.offer.city}
                          </span>
                        </div>
                        <h4 className="mt-0.5 text-sm font-bold text-[#161A18] leading-snug line-clamp-2">
                          {selectedPlotted.offer.property_name || selectedPlotted.offer.public_title}
                        </h4>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedOfferId(null)}
                        aria-label="Zavřít náhled na mapě"
                        className="flex h-6 w-6 shrink-0 items-center justify-center text-zinc-400 hover:bg-stone-100 hover:text-[#161A18] cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zinc-600 tabular-nums">
                      <span className="inline-flex items-center gap-1 font-semibold text-[#161A18]">
                        <Calendar className="h-3 w-3 text-[#00B86B]" />
                        {formatDateRangeCz(
                          selectedPlotted.offer.date_from,
                          selectedPlotted.offer.date_to
                        )}{' '}
                        ({formatNightsCz(selectedPlotted.offer.nights)})
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3 w-3 text-zinc-400" />
                        {selectedPlotted.offer.capacity} os.
                      </span>
                      {selectedPlotted.offer.booking_mode === 'instant' && (
                        <span className="inline-flex items-center gap-0.5 font-semibold text-[#009E5B]">
                          <Zap className="h-3 w-3" />
                          Ihned
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 pt-2.5 border-t border-stone-100 flex items-center justify-between gap-2">
                    <div className="tabular-nums">
                      <div className="text-[11px] text-zinc-400 line-through leading-none">
                        {formatCzk(selectedPlotted.offer.original_price)}
                      </div>
                      <div className="text-base font-extrabold text-[#161A18] leading-tight">
                        {formatCzk(selectedPlotted.offer.discount_price)}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {onQuickView && (
                        <button
                          type="button"
                          onClick={() => onQuickView(selectedPlotted.offer)}
                          aria-label="Rychlý náhled pobytu"
                          title="Rychlý náhled"
                          className="flex h-8 w-8 items-center justify-center border border-stone-300 bg-white text-[#161A18] hover:border-[#161A18] cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onSelectOffer(selectedPlotted.offer.slug)}
                        className="inline-flex items-center gap-1.5 bg-[#00B86B] px-3 py-2 text-xs font-bold text-white hover:bg-[#009E5B] transition-colors cursor-pointer"
                      >
                        Detail
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 bg-[#FAF9F6] px-3 py-1.5 border-t border-stone-200/80 text-[10px] font-semibold text-zinc-600">
                <BrandPin className="h-3 w-2.5 shrink-0 text-[#00B86B]" />
                <span className="truncate">
                  {selectedPlotted.offer.property_address ||
                    `${selectedPlotted.offer.city}, ${selectedPlotted.offer.region}`}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Region quick selector chips */}
        <div className="mt-3.5 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => {
              setSelectedRegion(null);
              setSelectedOfferId(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              selectedRegion === null
                ? 'bg-[#161A18] text-white'
                : 'bg-white text-[#161A18] ring-1 ring-stone-200 hover:ring-[#161A18]'
            }`}
          >
            Vše ({offers.length})
          </button>
          {activeRegionEntries.map(([regionName, regionOffers]) => {
            const isSelected = selectedRegion === regionName;
            return (
              <button
                key={regionName}
                type="button"
                onClick={() => {
                  setSelectedRegion(isSelected ? null : regionName);
                  setSelectedOfferId(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[#00B86B] text-white'
                    : 'bg-white text-[#161A18] ring-1 ring-stone-200 hover:ring-[#00B86B]'
                }`}
              >
                <BrandPin className={`h-3 w-2.5 ${isSelected ? 'text-white' : 'text-[#00B86B]'}`} />
                {regionName} ({regionOffers.length})
              </button>
            );
          })}
        </div>
      </div>

      {/* Right: Synced Offers Sidebar */}
      <div className="lg:col-span-5 space-y-3">
        <div className="flex items-center justify-between text-xs font-semibold text-zinc-500">
          <span>
            {selectedRegion
              ? `Vybraný kraj: ${selectedRegion}`
              : 'Všechny pobyty na mapě'}
          </span>
          <span className="tabular-nums font-bold text-[#161A18]">
            {activeOffers.length}{' '}
            {activeOffers.length === 1
              ? 'termín'
              : activeOffers.length < 5
                ? 'termíny'
                : 'termínů'}
          </span>
        </div>

        <div className="space-y-3 max-h-[580px] overflow-y-auto pr-1">
          {plottedOffers.map((item) => {
            const { offer } = item;
            const isSelected = selectedOfferId === offer.id;
            const isHovered = hoveredOfferId === offer.id;
            return (
              <div
                key={offer.id}
                onClick={() => onSelectOffer(offer.slug)}
                onMouseEnter={() => setHoveredOfferId(offer.id)}
                onMouseLeave={() => setHoveredOfferId((prev) => (prev === offer.id ? null : prev))}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectOffer(offer.slug);
                  }
                }}
                className={`group flex w-full gap-3.5 p-3 text-left transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-emerald-50/40 ring-2 ring-[#00B86B] shadow-md'
                    : isHovered
                      ? 'bg-white ring-1 ring-[#00B86B] shadow-md'
                      : 'bg-white ring-1 ring-stone-200 hover:ring-[#00B86B] hover:shadow-md'
                }`}
              >
                <div className="relative h-24 w-28 shrink-0 overflow-hidden bg-stone-100">
                  {offer.images[0] && (
                    <img
                      src={offer.images[0]}
                      alt={offer.public_title}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  )}
                  <span className="absolute left-1.5 top-1.5 bg-[#00B86B] px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                    -{offer.discount_percent} %
                  </span>
                </div>

                <div className="min-w-0 flex-1 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-zinc-500">
                      <span className="truncate">
                        {offer.property_type} • {offer.city}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (isSelected) {
                              setSelectedOfferId(null);
                            } else {
                              handleSelectPin(item);
                            }
                          }}
                          aria-label="Ukázat pobyt na mapě"
                          title="Ukázat na mapě"
                          className={`flex h-6 w-6 items-center justify-center transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-[#00B86B] text-white'
                              : 'text-zinc-400 hover:bg-stone-100 hover:text-[#00B86B]'
                          }`}
                        >
                          <BrandPin className="h-3.5 w-3" />
                        </button>
                        {onQuickView && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onQuickView(offer);
                            }}
                            aria-label="Rychlý náhled"
                            title="Rychlý náhled"
                            className="flex h-6 w-6 items-center justify-center text-zinc-400 hover:bg-stone-100 hover:text-[#00B86B] cursor-pointer"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="mt-0.5 font-editorial text-sm font-semibold text-[#161A18] line-clamp-1 group-hover:text-[#00B86B]">
                      {offer.public_title}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-zinc-600 tabular-nums">
                      <span className="inline-flex items-center gap-1 font-semibold">
                        <Calendar className="h-3 w-3 text-[#00B86B]" />
                        {formatDateRangeCz(offer.date_from, offer.date_to)} ({formatNightsCz(offer.nights)})
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3 w-3 text-zinc-400" />
                        {offer.capacity} os.
                      </span>
                    </div>
                  </div>

                  <div className="mt-2 flex items-baseline justify-between gap-2 tabular-nums">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-sm font-extrabold text-[#161A18]">
                        {formatCzk(offer.discount_price)}
                      </span>
                      <span className="text-[11px] text-zinc-400 line-through">
                        {formatCzk(offer.original_price)}
                      </span>
                    </div>
                    <span className="text-[11px] font-bold text-[#00B86B]">
                      Detail
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
