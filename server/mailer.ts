import { formatCzk, formatDateRangeCz } from '../src/shared/types.ts';
import { config } from './config.ts';
import { db } from './db.ts';

function logNotification(
  channel: 'email' | 'sms',
  recipient: string,
  subject: string,
  body: string,
  actionUrl: string | null = null
): void {
  db.prepare(`
    INSERT INTO notification_log (channel, recipient, subject, body, action_url)
    VALUES (?, ?, ?, ?, ?)
  `).run(channel, recipient, subject, body, actionUrl);
}

/**
 * Modular SMS Gateway hook. Validates URL before outbound call to avoid unsafe destinations.
 */
export async function sendSmsHook(
  phone: string,
  text: string,
  actionUrl: string | null = null
): Promise<void> {
  logNotification('sms', phone, 'SMS notifikace', text, actionUrl);

  if (!config.smsGatewayUrl || !config.smsGatewayKey) {
    return;
  }

  try {
    const parsed = new URL(config.smsGatewayUrl);
    if (parsed.protocol !== 'https:') return;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.')
    ) {
      return;
    }

    await fetch(parsed.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.smsGatewayKey}`,
      },
      body: JSON.stringify({ to: phone, message: text }),
    });
  } catch (err) {
    console.error('[SMS Hook] Odeslání selhalo:', err instanceof Error ? err.message : err);
  }
}

export function sendEmail(
  recipient: string,
  subject: string,
  body: string,
  actionUrl: string | null = null
): void {
  logNotification('email', recipient, subject, body, actionUrl);
}

export async function notifyOwnerNewReservation(params: {
  ownerEmail: string;
  ownerPhone: string;
  offerTitle: string;
  dateFrom: string;
  dateTo: string;
  guestName: string;
  discountPrice: number;
  depositAmount: number;
  remainingAmount: number;
  ownerToken: string;
  hoursAllowed: number;
}): Promise<void> {
  const link = `/confirm-owner?token=${params.ownerToken}`;
  const range = formatDateRangeCz(params.dateFrom, params.dateTo);
  const body = `Dobrý den, host ${params.guestName} má zájem o váš termín "${params.offerTitle}" (${range}) za akční cenu ${formatCzk(params.discountPrice)}. Po vašem potvrzení uhradí host rezervační poplatek (${formatCzk(params.depositAmount)}) a zbývající doplatek (${formatCzk(params.remainingAmount)}) zaplatí přímo vám. Potvrďte volno do ${params.hoursAllowed} hodin.`;
  sendEmail(params.ownerEmail, `Nová rezervace na zain.cz: ${params.offerTitle}`, body, link);
  await sendSmsHook(
    params.ownerPhone,
    `zain.cz: Nova poptavka terminu ${range}. Potvrdte volno jednim kliknutim: ${config.appUrl || ''}${link}`,
    link
  );
}

export async function notifyOwnerReminder(params: {
  ownerEmail: string;
  ownerPhone: string;
  offerTitle: string;
  ownerToken: string;
}): Promise<void> {
  const link = `/confirm-owner?token=${params.ownerToken}`;
  const body = `Připomínka: host čeká na vaše potvrzení volného termínu pro nabídku "${params.offerTitle}". Potvrďte dostupnost, než poptávka vyprší.`;
  sendEmail(params.ownerEmail, `Připomínka potvrzení termínu na zain.cz`, body, link);
  await sendSmsHook(
    params.ownerPhone,
    `zain.cz pripominka: Host ceka na potvrzeni nabidky ${params.offerTitle}.`,
    link
  );
}

export function notifyGuestPaymentReady(params: {
  guestEmail: string;
  offerTitle: string;
  depositAmount: number;
  remainingAmount: number;
  variableSymbol: string;
  guestToken: string;
  isInstant?: boolean;
}): void {
  const link = `/platba?token=${params.guestToken}`;
  const intro = params.isInstant
    ? `Termín nabídky "${params.offerTitle}" je ověřený v kalendáři a podržený pro vás.`
    : `Majitel potvrdil volný termín nabídky "${params.offerTitle}".`;
  const body = `${intro} Uhraďte rezervační poplatek ${formatCzk(params.depositAmount)} (VS ${params.variableSymbol}) pomocí QR kódu. Ihned po spárování platby vám pošleme potvrzení rezervace i přímý kontakt na majitele a zbývajících ${formatCzk(params.remainingAmount)} doplatíte přímo majiteli.`;
  sendEmail(
    params.guestEmail,
    `QR platba rezervačního poplatku: ${params.offerTitle}`,
    body,
    link
  );
}

export function notifyGuestOwnerRejected(params: {
  guestEmail: string;
  offerTitle: string;
}): void {
  const body = `Omlouváme se, majitel nabídky "${params.offerTitle}" nahlásil, že termín se mezitím obsadil. Nic jste neplatili a můžete si na zain.cz vybrat jiný volný termín.`;
  sendEmail(params.guestEmail, `Termín už je obsazený`, body, '/');
}

export function notifyGuestOwnerExpired(params: {
  guestEmail: string;
  offerTitle: string;
}): void {
  const body = `Omlouváme se, majitel nabídky "${params.offerTitle}" nestihl potvrdit dostupnost v časovém limitu. Rezervaci jsme bezplatně zrušili.`;
  sendEmail(params.guestEmail, `Rezervace vypršela bez potvrzení majitele`, body, '/');
}

export function notifyBothPaid(params: {
  guestEmail: string;
  guestName: string;
  guestPhone: string;
  ownerEmail: string;
  ownerName: string;
  ownerPhone: string;
  privateName: string;
  privateAddress: string;
  ownerUrl: string;
  dateFrom: string;
  dateTo: string;
  depositAmount: number;
  remainingAmount: number;
  variableSymbol: string;
  guestToken: string;
}): void {
  const range = formatDateRangeCz(params.dateFrom, params.dateTo);
  const receiptLink = `/doklad?token=${params.guestToken}`;
  const guestBody = `Rezervační poplatek ${formatCzk(params.depositAmount)} (VS ${params.variableSymbol}) jsme přijali. Objekt: ${params.privateName}, adresa: ${params.privateAddress}, termín ${range}. Majitel: ${params.ownerName}, telefon: ${params.ownerPhone}, e-mail: ${params.ownerEmail}. Zbývající doplatek ${formatCzk(params.remainingAmount)} uhradíte přímo majiteli.`;
  sendEmail(
    params.guestEmail,
    `Platba přijata, kontakty odemčeny: ${params.privateName}`,
    guestBody,
    receiptLink
  );

  const ownerBody = `Host uhradil rezervační poplatek (${formatCzk(params.depositAmount)}) za termín ${range} v objektu ${params.privateName}. Termín jsme automaticky zablokovali ve vašem kalendáři i iCal exportu. Kontakt na hosta: ${params.guestName}, telefon: ${params.guestPhone}, e-mail: ${params.guestEmail}. Zbývající doplatek ${formatCzk(params.remainingAmount)} zaplatí host přímo vám.`;
  sendEmail(params.ownerEmail, `Termín závazně rezervován: kontakt na hosta`, ownerBody, null);
}

export async function notifyWaitlistAvailable(params: {
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  offerTitle: string;
  offerSlug: string;
}): Promise<void> {
  const link = `/detail/${params.offerSlug}`;
  const body = `Dobrý den ${params.guestName}, termín pro nabídku "${params.offerTitle}" se právě znovu uvolnil. Můžete si jej ihned zarezervovat na zain.cz.`;
  sendEmail(params.guestEmail, `Termín je znovu volný: ${params.offerTitle}`, body, link);
  await sendSmsHook(
    params.guestPhone,
    `zain.cz: Termin ${params.offerTitle} se znovu uvolnil. Rezervujte na zain.cz.`,
    link
  );
}

export function notifyOwnerOfferSubmitted(params: {
  ownerEmail: string;
  offerTitle: string;
  manageToken: string;
  ownerPortalToken?: string;
}): void {
  const link = params.ownerPortalToken
    ? `/majitel?token=${params.ownerPortalToken}`
    : `/stahnout-nabidku?token=${params.manageToken}`;
  const body = `Děkujeme za uložení objektu "${params.offerTitle}" na zain.cz. Přes svůj Portál majitele můžete jedním klikem přidávat další volné termíny nebo připojit iCal kalendář. Při rezervaci hradí host rezervační poplatek portálu a zbytek ceny pobytu přímo vám.`;
  sendEmail(params.ownerEmail, `Přístup do Portálu majitele na zain.cz`, body, link);
}

export function notifyOwnerPortalLink(params: {
  ownerEmail: string;
  propertyName: string;
  ownerToken: string;
}): void {
  const link = `/majitel?token=${params.ownerToken}`;
  const body = `Posíláme váš soukromý přístupový odkaz do Portálu majitele pro objekt ${params.propertyName}. Odkaz si uložte pro rychlé přidávání last minute termínů a správu iCal kalendáře.`;
  sendEmail(params.ownerEmail, `Portál majitele: ${params.propertyName}`, body, link);
}

export function notifyOwnerIcalConflict(params: {
  ownerEmail: string;
  propertyName: string;
  dateFrom: string;
  dateTo: string;
  ownerToken: string;
}): void {
  const range = formatDateRangeCz(params.dateFrom, params.dateTo);
  const link = `/majitel?token=${params.ownerToken}`;
  const body = `Synchronizace iCal kalendáře u objektu ${params.propertyName} zjistila novou obsazenost v termínu ${range}. Kolidující last minute nabídku jsme automaticky stáhli, aby nevznikla dvojitá rezervace.`;
  sendEmail(
    params.ownerEmail,
    `Automatické stažení termínu (kolize v iCal): ${params.propertyName}`,
    body,
    link
  );
}

export async function sendDemandVerificationCode(params: {
  guestEmail: string;
  guestPhone: string;
  code: string;
  region: string;
  dateFrom: string;
  dateTo: string;
}): Promise<void> {
  const range = formatDateRangeCz(params.dateFrom, params.dateTo);
  const body = `Váš ověřovací kód pro poptávku ubytování (${params.region}, ${range}) na zain.cz je ${params.code}. Kód platí 15 minut. Po ověření rozešleme poptávku jen vhodným majitelům (max. 5 nabídek).`;
  sendEmail(params.guestEmail, `Ověřovací kód poptávky: ${params.code}`, body, '/poptavky');
  await sendSmsHook(
    params.guestPhone,
    `zain.cz: Overovaci kod vasi poptavky (${params.region}) je ${params.code}.`,
    '/poptavky'
  );
}

export async function notifyOwnerNewDemand(params: {
  ownerEmail: string;
  ownerPhone: string;
  propertyName: string;
  region: string;
  dateFrom: string;
  dateTo: string;
  guestsCount: number;
  petsCount: number;
  budgetCzk: number;
  tags: string[];
  dispatchToken: string;
}): Promise<void> {
  const range = formatDateRangeCz(params.dateFrom, params.dateTo);
  const link = `/nabidnout?token=${params.dispatchToken}`;
  const petsPart = params.petsCount > 0 ? ` + ${params.petsCount} ${params.petsCount === 1 ? 'pes' : 'psi'}` : '';
  const tagsPart = params.tags.length > 0 ? ` Požadavky: ${params.tags.join(', ')}.` : '';
  const subject = `Poptávka: ${params.guestsCount} osob${petsPart}, ${params.region}, ${range} (${formatCzk(params.budgetCzk)})`;
  const body = `Dobrý den, máte novou ověřenou poptávku pro ${params.propertyName}: ${params.guestsCount} osob${petsPart}, ${params.region}, termín ${range}, rozpočet ${formatCzk(params.budgetCzk)}.${tagsPart} Odpovězte bez přihlášení jedním kliknutím. Poptávka se automaticky uzavře po 5 nabídkách.`;
  sendEmail(params.ownerEmail, subject, body, link);
  await sendSmsHook(
    params.ownerPhone,
    `zain.cz Poptavka: ${params.guestsCount} osob${petsPart}, ${params.region}, ${range}, rozpocet ${formatCzk(params.budgetCzk)}. Mam volno - poslat nabidku: ${config.appUrl || ''}${link}`,
    link
  );
}

export function notifyGuestNewDemandOffer(params: {
  guestEmail: string;
  propertyName: string;
  priceCzk: number;
  responsesCount: number;
  maxResponses: number;
  guestToken: string;
}): void {
  const link = `/poptavka?token=${params.guestToken}`;
  const body = `Majitel objektu ${params.propertyName} vám právě poslal nabídku za ${formatCzk(params.priceCzk)} (${params.responsesCount} z ${params.maxResponses} nabídek). Porovnejte nabídky a vyberte si tu nejlepší na jednom místě.`;
  sendEmail(
    params.guestEmail,
    `Nová nabídka k vaší poptávce: ${params.propertyName} (${formatCzk(params.priceCzk)})`,
    body,
    link
  );
}

