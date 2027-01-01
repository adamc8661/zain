import { Check, Copy, Download, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  formatCzk,
  formatDateRangeCz,
  formatNightsCz,
  type AdminOffer,
} from '../shared/types';

interface FbCanvasModalProps {
  offer: AdminOffer;
  onClose: () => void;
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number
): number {
  const words = text.split(/\s+/);
  let line = '';
  let currentY = y;
  let lineCount = 0;

  for (let i = 0; i < words.length; i++) {
    const testLine = line ? `${line} ${words[i]}` : words[i];
    const width = ctx.measureText(testLine).width;
    if (width > maxWidth && line) {
      lineCount += 1;
      if (lineCount >= maxLines) {
        ctx.fillText(`${line}...`, x, currentY);
        return currentY + lineHeight;
      }
      ctx.fillText(line, x, currentY);
      line = words[i];
      currentY += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, currentY);
    currentY += lineHeight;
  }
  return currentY;
}


export function FbCanvasModal({ offer, onClose }: FbCanvasModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [copiedKey, setCopiedKey] = useState<'post' | 'comment' | null>(null);

  const dateRange = formatDateRangeCz(offer.date_from, offer.date_to);
  const nightsLabel = formatNightsCz(offer.nights);
  const detailUrl = `${window.location.origin}/detail/${offer.slug}`;

  // Post text intentionally WITHOUT any external link so Facebook does not throttle reach
  const postText = [
    `LAST MINUTE ÚNIK: ${offer.public_title}`,
    ``,
    `Lokalita: ${offer.region}, ${offer.city}`,
    `Volný termín: ${dateRange} (${nightsLabel}), až pro ${offer.capacity} osob`,
    `Běžná cena: ${formatCzk(offer.original_price)}`,
    `Akční cena nyní: ${formatCzk(offer.discount_price)} (úspora ${formatCzk(offer.savings_amount)})`,
    ``,
    `Vybavení: ${offer.amenities.slice(0, 5).join(', ')}.`,
    `Rezervace probíhá bez placení předem. Majitel nejprve potvrdí volný termín a teprve poté hradíte rezervační poplatek QR kódem.`,
    ``,
    `Odkaz na fotky a okamžitou rezervaci najdete v prvním komentáři pod příspěvkem.`,
  ].join('\n');

  const firstCommentText = `Fotogalerie, kompletní popis a bezpečná rezervace termínu bez placení předem zde: ${detailUrl}`;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 1080;
    const H = 1350;
    canvas.width = W;
    canvas.height = H;

    const drawCard = (img: HTMLImageElement | null) => {
      // Background base
      ctx.fillStyle = '#141518';
      ctx.fillRect(0, 0, W, H);

      // Top photo area (760px tall)
      if (img) {
        const targetH = 820;
        const scale = Math.max(W / img.width, targetH / img.height);
        const drawW = img.width * scale;
        const drawH = img.height * scale;
        const offsetX = (W - drawW) / 2;
        const offsetY = (targetH - drawH) / 2;
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, W, targetH);
        ctx.clip();
        ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
        ctx.restore();

        // Dark gradient transition into graphite lower panel
        const grad = ctx.createLinearGradient(0, 420, 0, 840);
        grad.addColorStop(0, 'rgba(20,21,24,0)');
        grad.addColorStop(0.65, 'rgba(20,21,24,0.85)');
        grad.addColorStop(1, 'rgba(20,21,24,1)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 420, W, 420);
      }

      // Top brand badge — clever typographic zain.cz with emerald pin over dotless i
      ctx.fillStyle = 'rgba(22, 26, 24, 0.94)';
      ctx.fillRect(56, 56, 232, 72);
      ctx.font = '800 38px "Open Sans", sans-serif';
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText('za', 84, 107);
      const zaW = ctx.measureText('za').width;
      const iX = 84 + zaW;
      ctx.fillText('ı', iX, 107);
      const iW = ctx.measureText('ı').width;
      // Draw emerald geometric pin centered above the dotless i stem
      const pinCx = iX + iW / 2;
      const pinTop = 67;
      ctx.fillStyle = '#00B86B';
      ctx.beginPath();
      ctx.moveTo(pinCx, pinTop);
      ctx.lineTo(pinCx + 7, pinTop + 6.5);
      ctx.lineTo(pinCx, pinTop + 16);
      ctx.lineTo(pinCx - 7, pinTop + 6.5);
      ctx.closePath();
      ctx.moveTo(pinCx, pinTop + 4);
      ctx.lineTo(pinCx - 2.3, pinTop + 6.3);
      ctx.lineTo(pinCx, pinTop + 8.6);
      ctx.lineTo(pinCx + 2.3, pinTop + 6.3);
      ctx.closePath();
      ctx.fill('evenodd');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText('n', iX + iW, 107);
      const nW = ctx.measureText('n').width;
      const dotX = iX + iW + nW + 3;
      ctx.fillStyle = '#00B86B';
      ctx.fillRect(dotX, 101, 6, 6);
      ctx.font = '600 31px "Open Sans", sans-serif';
      ctx.fillText('cz', dotX + 9, 107);

      // Top-right savings badge
      const savingsLabel = `ÚSPORA ${formatCzk(offer.savings_amount).toUpperCase()}`;
      ctx.font = '800 30px "Open Sans", sans-serif';
      const pillW = Math.max(320, ctx.measureText(savingsLabel).width + 64);
      ctx.fillStyle = '#00B86B';
      ctx.fillRect(W - pillW - 56, 56, pillW, 68);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(savingsLabel, W - pillW - 24, 101);

      // Region + property type kicker
      ctx.font = '700 28px "Open Sans", sans-serif';
      ctx.fillStyle = '#F59E0B';
      ctx.fillText(
        `${offer.property_type.toUpperCase()}  •  ${offer.region.toUpperCase()}, ${offer.city.toUpperCase()}`,
        64,
        790
      );

      // Offer title
      ctx.font = '800 50px "Open Sans", sans-serif';
      ctx.fillStyle = '#FFFFFF';
      const afterTitleY = wrapCanvasText(ctx, offer.public_title, 64, 862, W - 128, 62, 2);

      // Date and capacity bar
      const metaY = Math.max(afterTitleY + 24, 990);
      ctx.fillStyle = '#22242A';
      ctx.fillRect(64, metaY, W - 128, 86);
      ctx.font = '700 30px "Open Sans", sans-serif';
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(
        `Volný termín: ${dateRange} (${nightsLabel})  •  Až ${offer.capacity} osob`,
        96,
        metaY + 54
      );

      // Pricing footer panel
      const priceY = metaY + 124;
      ctx.font = '600 30px "Open Sans", sans-serif';
      ctx.fillStyle = '#A1A1AA';
      const origText = `Běžně ${formatCzk(offer.original_price)}`;
      ctx.fillText(origText, 64, priceY + 34);
      const origW = ctx.measureText(origText).width;
      ctx.strokeStyle = '#A1A1AA';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(64, priceY + 24);
      ctx.lineTo(64 + origW, priceY + 24);
      ctx.stroke();

      ctx.font = '800 72px "Open Sans", sans-serif';
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(formatCzk(offer.discount_price), 64, priceY + 114);

      // Bottom right CTA block
      ctx.fillStyle = '#00B86B';
      ctx.fillRect(W - 430, priceY + 36, 366, 86);
      ctx.font = '800 28px "Open Sans", sans-serif';
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText('Odkaz v 1. komentáři', W - 394, priceY + 89);

      // Subtle bottom note
      ctx.font = '500 22px "Open Sans", sans-serif';
      ctx.fillStyle = '#71717A';
      ctx.fillText('zain.cz | Last minute úniky z města | Rezervace bez placení předem', 64, H - 36);
    };

    const cover = offer.images[0];
    if (!cover) {
      drawCard(null);
      return;
    }

    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => drawCard(image);
    image.onerror = () => drawCard(null);
    image.src = cover;
  }, [offer, dateRange, nightsLabel]);

  const handleDownload = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `zain-fb-${offer.slug}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  const handleCopy = async (key: 'post' | 'comment', text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="max-h-[92vh] w-full max-w-5xl overflow-y-auto bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-200 px-6 py-4">
          <div>
            <h2 className="text-lg font-extrabold text-[#141518]">
              Podklady pro FB skupinu Ubytování CZ/SK
            </h2>
            <p className="text-xs text-zinc-500">
              Grafická karta 1080×1350 px, text příspěvku bez odkazu a text prvního komentáře s odkazem.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
            aria-label="Zavřít okno"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-6 p-6 lg:grid-cols-12">
          <div className="lg:col-span-5 flex flex-col items-center">
            <canvas
              ref={canvasRef}
              className="w-full max-w-[340px] shadow-md ring-1 ring-zinc-200"
              style={{ aspectRatio: '4 / 5' }}
            />
            <button
              type="button"
              onClick={handleDownload}
              className="mt-4 inline-flex w-full max-w-[340px] items-center justify-center gap-2 bg-[#141518] px-4 py-3 text-sm font-bold text-white hover:bg-[#00B86B] transition-colors"
            >
              <Download className="h-4 w-4" />
              Stáhnout grafiku (1080×1350 PNG)
            </button>
          </div>

          <div className="lg:col-span-7 space-y-5">
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-sm font-bold text-[#141518]">
                  1. Text příspěvku (bez externího odkazu)
                </label>
                <button
                  type="button"
                  onClick={() => handleCopy('post', postText)}
                  className="inline-flex items-center gap-1.5 bg-zinc-100 px-3 py-1.5 text-xs font-bold text-zinc-800 hover:bg-zinc-200"
                >
                  {copiedKey === 'post' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      Zkopírováno
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Kopírovat text
                    </>
                  )}
                </button>
              </div>
              <textarea
                readOnly
                value={postText}
                rows={11}
                className="w-full border border-zinc-200 bg-zinc-50 p-3.5 text-sm text-zinc-800 leading-relaxed focus:outline-none"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-sm font-bold text-[#141518]">
                  2. Text prvního komentáře (s odkazem na zain.cz)
                </label>
                <button
                  type="button"
                  onClick={() => handleCopy('comment', firstCommentText)}
                  className="inline-flex items-center gap-1.5 bg-zinc-100 px-3 py-1.5 text-xs font-bold text-zinc-800 hover:bg-zinc-200"
                >
                  {copiedKey === 'comment' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      Zkopírováno
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Kopírovat komentář
                    </>
                  )}
                </button>
              </div>
              <textarea
                readOnly
                value={firstCommentText}
                rows={3}
                className="w-full border border-zinc-200 bg-zinc-50 p-3.5 text-sm text-zinc-800 focus:outline-none"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
