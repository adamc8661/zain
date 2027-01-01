<?php
declare(strict_types=1);

require_once __DIR__ . '/functions.php';

function zain_send_email(string $to, string $subject, string $body): bool
{
    $cfg = zain_config()['mail'];
    $encodedSubject = '=?UTF-8?B?' . base64_encode($subject) . '?=';
    $headers = [
        'MIME-Version: 1.0',
        'Content-Type: text/plain; charset=UTF-8',
        'From: ' . $cfg['from_name'] . ' <' . $cfg['from_email'] . '>',
        'Reply-To: ' . $cfg['from_email'],
    ];

    return @mail($to, $encodedSubject, $body, implode("\r\n", $headers));
}

/**
 * Připravený modulární hook pro SMS bránu (např. GoSMS, SMSbrána, BulkGate).
 */
function zain_send_sms(string $phone, string $message): bool
{
    $sms = zain_config()['sms'];
    if (empty($sms['gateway_url']) || empty($sms['api_key'])) {
        return false;
    }

    $ch = curl_init((string)$sms['gateway_url']);
    if ($ch === false) {
        return false;
    }

    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 8,
        CURLOPT_HTTPHEADER => [
            'Content-Type: application/json',
            'Authorization: Bearer ' . $sms['api_key'],
        ],
        CURLOPT_POSTFIELDS => json_encode([
            'to' => $phone,
            'message' => $message,
        ], JSON_UNESCAPED_UNICODE),
    ]);

    curl_exec($ch);
    $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    return $code >= 200 && $code < 300;
}

function zain_notify_owner_new_reservation(array $offer, array $reservation, int $hoursAllowed): void
{
    $base = zain_config()['app_url'];
    $approveUrl = $base . '/confirm-owner.php?token=' . urlencode($reservation['owner_token']) . '&action=approve';
    $rejectUrl = $base . '/confirm-owner.php?token=' . urlencode($reservation['owner_token']) . '&action=reject';
    $range = format_date_range_cz($offer['date_from'], $offer['date_to']);

    $body = "Dobrý den,\n\n"
        . "host {$reservation['guest_name']} žádá o rezervaci vaší nabídky \"{$offer['public_title']}\" v termínu {$range}.\n"
        . "Akční cena: " . format_czk((int)$reservation['total_price']) . "\n"
        . "Doplatek přímo pro vás (88 %): " . format_czk((int)$reservation['remaining_amount']) . "\n\n"
        . "Potvrďte prosím volný termín do {$hoursAllowed} hodin denního času:\n"
        . "POTVRDIT VOLNÝ TERMÍN: {$approveUrl}\n\n"
        . "UŽ JE OBSAZENO: {$rejectUrl}\n\n"
        . "Váš tým zain.cz";

    zain_send_email($offer['owner_email'], 'Nová rezervace na zain.cz: potvrďte volný termín', $body);
    zain_send_sms(
        $offer['owner_phone'],
        "zain.cz: Nova rezervace ({$range}). Potvrdte volno: {$approveUrl}"
    );
}

function zain_notify_owner_reminder(array $row): void
{
    $base = zain_config()['app_url'];
    $url = $base . '/confirm-owner.php?token=' . urlencode($row['owner_token']);
    $body = "Dobrý den,\n\nčekáme na vaše potvrzení volného termínu pro nabídku \"{$row['public_title']}\".\n"
        . "Odkaz pro potvrzení: {$url}\n\nzain.cz";
    zain_send_email($row['owner_email'], 'Připomínka potvrzení termínu na zain.cz', $body);
    zain_send_sms($row['owner_phone'], "zain.cz pripominka: Host ceka na potvrzeni nabidky {$row['public_title']}. {$url}");
}

function zain_notify_guest_payment_ready(array $row): void
{
    $base = zain_config()['app_url'];
    $payUrl = $base . '/platba.php?token=' . urlencode($row['guest_token']);
    $body = "Dobrý den {$row['guest_name']},\n\n"
        . "majitel potvrdil dostupnost nabídky \"{$row['public_title']}\".\n"
        . "Uhraďte prosím rezervační poplatek " . format_czk((int)$row['deposit_amount'])
        . " (VS {$row['variable_symbol']}) pomocí QR kódu na této stránce:\n{$payUrl}\n\n"
        . "Zbývajících " . format_czk((int)$row['remaining_amount']) . " zaplatíte přímo majiteli po odemčení kontaktů.\n\nzain.cz";
    zain_send_email($row['guest_email'], 'Termín potvrzen: zaplaťte QR kódem na zain.cz', $body);
}

function zain_notify_guest_unavailable(string $guestEmail, string $offerTitle, string $reason): void
{
    $base = zain_config()['app_url'];
    $body = "Dobrý den,\n\n{$reason} (nabídka \"{$offerTitle}\"). Nic jste neplatili a můžete si ihned vybrat jiný volný termín na {$base}.\n\nzain.cz";
    zain_send_email($guestEmail, 'Informace k vaší rezervaci na zain.cz', $body);
}

function zain_notify_both_paid(array $row): void
{
    $base = zain_config()['app_url'];
    $receiptUrl = $base . '/doklad.php?token=' . urlencode($row['guest_token']);
    $range = format_date_range_cz($row['date_from'], $row['date_to']);

    $guestBody = "Dobrý den {$row['guest_name']},\n\n"
        . "platba rezervačního poplatku " . format_czk((int)$row['deposit_amount']) . " byla spárována.\n\n"
        . "Objekt: {$row['private_name']}\n"
        . "Přesná adresa: {$row['private_address']}\n"
        . "Termín: {$range}\n"
        . "Majitel: {$row['owner_name']}, tel. {$row['owner_phone']}, e-mail {$row['owner_email']}\n"
        . "Doplatek přímo majiteli (88 %): " . format_czk((int)$row['remaining_amount']) . "\n\n"
        . "Elektronický doklad k tisku: {$receiptUrl}\n\nzain.cz";
    zain_send_email($row['guest_email'], "Rezervace zaplacena: kontakty na {$row['private_name']}", $guestBody);

    $ownerBody = "Dobrý den {$row['owner_name']},\n\n"
        . "váš last minute termín ({$range}) pro objekt {$row['private_name']} je závazně zaplacen.\n\n"
        . "Host: {$row['guest_name']}, tel. {$row['guest_phone']}, e-mail {$row['guest_email']}\n"
        . "Doplatek od hosta pro vás: " . format_czk((int)$row['remaining_amount']) . "\n\nzain.cz";
    zain_send_email($row['owner_email'], "Termín prodán na zain.cz: kontakt na hosta", $ownerBody);
}

function zain_notify_waitlist_available(array $waiter, string $offerTitle, string $slug): void
{
    $base = zain_config()['app_url'];
    $url = $base . '/detail.php?slug=' . urlencode($slug);
    $body = "Dobrý den {$waiter['guest_name']},\n\ntermín pro nabídku \"{$offerTitle}\" se právě znovu uvolnil.\n"
        . "Rezervujte ihned zde: {$url}\n\nzain.cz";
    zain_send_email($waiter['guest_email'], "Termín je znovu volný: {$offerTitle}", $body);
    zain_send_sms($waiter['guest_phone'], "zain.cz: Termin {$offerTitle} je opet volny! {$url}");
}

function zain_notify_owner_offer_submitted(string $ownerEmail, string $publicTitle, string $manageToken): void
{
    $base = zain_config()['app_url'];
    $withdrawUrl = $base . '/stahnout-nabidku.php?token=' . urlencode($manageToken);
    $body = "Dobrý den,\n\nděkujeme za vložení nabídky \"{$publicTitle}\" na zain.cz.\n"
        . "Po schválení administrátorem se ihned objeví v katalogu.\n\n"
        . "Pokud termín prodáte jinde, kdykoliv jej jedním kliknutím stáhněte zde:\n{$withdrawUrl}\n\nzain.cz";
    zain_send_email($ownerEmail, 'Nabídka přijata na zain.cz', $body);
}
