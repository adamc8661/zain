<?php
declare(strict_types=1);

require_once __DIR__ . '/db.php';

if (session_status() === PHP_SESSION_NONE) {
    session_set_cookie_params([
        'httponly' => true,
        'samesite' => 'Lax',
        'secure' => (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off'),
    ]);
    session_start();
}

function e(?string $value): string
{
    return htmlspecialchars((string)$value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function csrf_token(): string
{
    if (empty($_SESSION['csrf_token'])) {
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    }
    return (string)$_SESSION['csrf_token'];
}

function verify_csrf(?string $token): bool
{
    return !empty($_SESSION['csrf_token'])
        && is_string($token)
        && hash_equals((string)$_SESSION['csrf_token'], $token);
}

function random_token(int $bytes = 24): string
{
    return bin2hex(random_bytes($bytes));
}

function zain_regions(): array
{
    return [
        'Beskydy',
        'Šumava',
        'Krkonoše',
        'Jižní Morava',
        'Jižní Čechy',
        'Jeseníky',
        'Český ráj',
        'Krušné hory',
        'Vysoké Tatry (SK)',
        'Nízké Tatry a Liptov (SK)',
    ];
}

function zain_property_types(): array
{
    return ['Roubenka', 'Chalupa', 'Chata', 'Glamping', 'Wellness apartmán'];
}

function zain_mood_tags(): array
{
    return [
        'Wellness a relax',
        'Samota v přírodě',
        'Krb a atmosféra',
        'Romantika pro dva',
        'Pro rodiny',
        'Pro partu',
        'Hory a příroda',
        'U vody',
    ];
}

function zain_amenities(): array
{
    return [
        'Celý objekt',
        'Vířivka',
        'Sauna',
        'Krb',
        'Mazlíčci povoleni',
        'Jen pro dospělé',
        'Bazén nebo koupací sud',
        'Wi-Fi zdarma',
        'Parkování u objektu',
        'Soukromé molo',
    ];
}

function calculate_deposit(int $discountPrice): int
{
    $pricing = zain_config()['pricing'];
    $raw = (int)round($discountPrice * (float)$pricing['deposit_rate']);
    return max((int)$pricing['min_deposit_czk'], $raw);
}

function calculate_discount_percent(int $originalPrice, int $discountPrice): int
{
    if ($originalPrice <= 0) {
        return 0;
    }
    return (int)round((($originalPrice - $discountPrice) / $originalPrice) * 100);
}

function format_czk(int $amount): string
{
    return number_format($amount, 0, ',', ' ') . ' Kč';
}

function format_date_range_cz(string $dateFrom, string $dateTo): string
{
    $d1 = new DateTimeImmutable($dateFrom);
    $d2 = new DateTimeImmutable($dateTo);
    if ($d1->format('n') === $d2->format('n')) {
        return $d1->format('j') . '. až ' . $d2->format('j. n.');
    }
    return $d1->format('j. n.') . ' až ' . $d2->format('j. n.');
}

function format_nights_cz(int $nights): string
{
    if ($nights === 1) {
        return '1 noc';
    }
    if ($nights >= 2 && $nights <= 4) {
        return $nights . ' noci';
    }
    return $nights . ' nocí';
}

function slugify_czech(string $text): string
{
    $map = [
        'á'=>'a','č'=>'c','ď'=>'d','é'=>'e','ě'=>'e','í'=>'i','ň'=>'n','ó'=>'o','ř'=>'r','š'=>'s','ť'=>'t','ú'=>'u','ů'=>'u','ý'=>'y','ž'=>'z',
        'Á'=>'a','Č'=>'c','Ď'=>'d','É'=>'e','Ě'=>'e','Í'=>'i','Ň'=>'n','Ó'=>'o','Ř'=>'r','Š'=>'s','Ť'=>'t','Ú'=>'u','Ů'=>'u','Ý'=>'y','Ž'=>'z',
        'ľ'=>'l','ĺ'=>'l','ŕ'=>'r','ô'=>'o','ä'=>'a',
    ];
    $clean = strtolower(strtr($text, $map));
    $clean = preg_replace('/[^a-z0-9]+/', '-', $clean) ?? 'nabidka';
    $clean = trim($clean, '-');
    return substr($clean ?: 'nabidka', 0, 60) . '-' . bin2hex(random_bytes(3));
}

function build_spd_payload(string $iban, int $amount, string $vs, string $message): string
{
    $cleanIban = strtoupper(preg_replace('/\s+/', '', $iban) ?? '');
    $cleanAmount = number_format((float)$amount, 2, '.', '');
    $cleanVs = substr(preg_replace('/\D+/', '', $vs) ?? '', 0, 10);
    $asciiMsg = iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $message) ?: $message;
    $asciiMsg = substr(trim(preg_replace('/[^A-Za-z0-9 .:\\/]/', ' ', $asciiMsg) ?? ''), 0, 60);
    return sprintf('SPD*1.0*ACC:%s*AM:%s*CC:CZK*X-VS:%s*MSG:%s', $cleanIban, $cleanAmount, $cleanVs, $asciiMsg);
}

// ===================================================
// Přesný výpočet expirace s noční pauzou (21:00 až 08:00)
// ===================================================
function is_night_hour(DateTimeImmutable $dt, int $nightStart, int $nightEnd): bool
{
    $h = (int)$dt->format('G');
    return $nightStart > $nightEnd ? ($h >= $nightStart || $h < $nightEnd) : ($h >= $nightStart && $h < $nightEnd);
}

function advance_out_of_night_pause(DateTimeImmutable $dt, int $nightStart, int $nightEnd): DateTimeImmutable
{
    if (!is_night_hour($dt, $nightStart, $nightEnd)) {
        return $dt;
    }
    $h = (int)$dt->format('G');
    $base = $h >= $nightStart ? $dt->modify('+1 day') : $dt;
    return $base->setTime($nightEnd, 0, 0);
}

function add_daytime_minutes(DateTimeImmutable $start, int $minutes): DateTimeImmutable
{
    $dl = zain_config()['deadlines'];
    $nightStart = (int)$dl['night_pause_start_hour'];
    $nightEnd = (int)$dl['night_pause_end_hour'];

    $cursor = advance_out_of_night_pause($start, $nightStart, $nightEnd);
    $remaining = max(0, $minutes);

    for ($i = 0; $i < 30 && $remaining > 0; $i++) {
        $windowEnd = $cursor->setTime($nightStart, 0, 0);
        if ($windowEnd <= $cursor) {
            $windowEnd = $windowEnd->modify('+1 day');
        }
        $availMin = (int)floor(($windowEnd->getTimestamp() - $cursor->getTimestamp()) / 60);
        if ($remaining <= $availMin) {
            return $cursor->modify('+' . $remaining . ' minutes');
        }
        $remaining -= $availMin;
        $cursor = $windowEnd->modify($nightStart > $nightEnd ? '+1 day' : '+0 day')->setTime($nightEnd, 0, 0);
    }

    return $cursor;
}

function elapsed_daytime_minutes(DateTimeImmutable $start, DateTimeImmutable $end): int
{
    if ($end <= $start) {
        return 0;
    }
    $dl = zain_config()['deadlines'];
    $nightStart = (int)$dl['night_pause_start_hour'];
    $nightEnd = (int)$dl['night_pause_end_hour'];

    $cursor = advance_out_of_night_pause($start, $nightStart, $nightEnd);
    $total = 0;

    for ($i = 0; $i < 30 && $cursor < $end; $i++) {
        $windowEnd = $cursor->setTime($nightStart, 0, 0);
        if ($windowEnd <= $cursor) {
            $windowEnd = $windowEnd->modify('+1 day');
        }
        $segEnd = $end < $windowEnd ? $end : $windowEnd;
        if ($segEnd > $cursor) {
            $total += (int)floor(($segEnd->getTimestamp() - $cursor->getTimestamp()) / 60);
        }
        if ($segEnd >= $end) {
            break;
        }
        $cursor = $windowEnd->modify($nightStart > $nightEnd ? '+1 day' : '+0 day')->setTime($nightEnd, 0, 0);
    }

    return $total;
}

function calculate_owner_deadlines(DateTimeImmutable $now, string $dateFrom): array
{
    $dl = zain_config()['deadlines'];
    $today = $now->setTime(0, 0, 0);
    $checkIn = (new DateTimeImmutable($dateFrom))->setTime(0, 0, 0);
    $diffDays = (int)$today->diff($checkIn)->format('%r%a');
    $isUrgent = $diffDays <= 1;

    $hours = $isUrgent ? (int)$dl['owner_urgent_hours'] : (int)$dl['owner_standard_hours'];
    $remHours = $isUrgent ? (int)$dl['owner_urgent_reminder_hours'] : (int)$dl['owner_standard_reminder_hours'];

    return [
        'expires_at' => add_daytime_minutes($now, $hours * 60),
        'reminder_minutes' => $remHours * 60,
        'hours_allowed' => $hours,
        'is_urgent' => $isUrgent,
    ];
}

function calculate_payment_deadline(DateTimeImmutable $confirmedAt): DateTimeImmutable
{
    $dl = zain_config()['deadlines'];
    $nightStart = (int)$dl['night_pause_start_hour'];
    $nightEnd = (int)$dl['night_pause_end_hour'];
    $h = (int)$confirmedAt->format('G');

    if ($h >= $nightStart) {
        return $confirmedAt->modify('+1 day')->setTime((int)$dl['guest_night_confirm_hour'], 0, 0);
    }
    if ($h < $nightEnd) {
        return $confirmedAt->setTime((int)$dl['guest_night_confirm_hour'], 0, 0);
    }
    return add_daytime_minutes($confirmedAt, (int)$dl['guest_payment_hours'] * 60);
}

// ===================================================
// Bezpečné nahrávání a zmenšování obrázků do WebP/JPG
// ===================================================
function process_uploaded_images(array $filesInput, int $maxFiles = 6): array
{
    $uploadDir = __DIR__ . '/uploads';
    if (!is_dir($uploadDir)) {
        mkdir($uploadDir, 0755, true);
    }

    $saved = [];
    if (empty($filesInput['name']) || !is_array($filesInput['name'])) {
        return $saved;
    }

    $finfo = new finfo(FILEINFO_MIME_TYPE);
    $count = min(count($filesInput['name']), $maxFiles);

    for ($i = 0; $i < $count; $i++) {
        if (($filesInput['error'][$i] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
            continue;
        }
        $tmpPath = (string)$filesInput['tmp_name'][$i];
        $size = (int)($filesInput['size'][$i] ?? 0);
        if ($size <= 0 || $size > 8 * 1024 * 1024) {
            continue;
        }

        $mime = (string)$finfo->file($tmpPath);
        if (!in_array($mime, ['image/jpeg', 'image/png', 'image/webp'], true)) {
            continue;
        }

        $src = match ($mime) {
            'image/jpeg' => @imagecreatefromjpeg($tmpPath),
            'image/png' => @imagecreatefrompng($tmpPath),
            'image/webp' => function_exists('imagecreatefromwebp') ? @imagecreatefromwebp($tmpPath) : false,
            default => false,
        };

        if (!$src) {
            continue;
        }

        $origW = imagesx($src);
        $origH = imagesy($src);
        $maxW = 1600;
        if ($origW > $maxW) {
            $newW = $maxW;
            $newH = (int)round(($origH / $origW) * $newW);
            $dst = imagecreatetruecolor($newW, $newH);
            imagecopyresampled($dst, $src, 0, 0, 0, 0, $newW, $newH, $origW, $origH);
            imagedestroy($src);
            $src = $dst;
        }

        $baseName = date('Ymd_His') . '_' . bin2hex(random_bytes(6));
        if (function_exists('imagewebp')) {
            $fileName = $baseName . '.webp';
            imagewebp($src, $uploadDir . '/' . $fileName, 84);
        } else {
            $fileName = $baseName . '.jpg';
            imagejpeg($src, $uploadDir . '/' . $fileName, 85);
        }
        imagedestroy($src);
        $saved[] = 'uploads/' . $fileName;
    }

    return $saved;
}

function generate_unique_vs(int $reservationId): string
{
    return date('Y') . str_pad((string)$reservationId, 4, '0', STR_PAD_LEFT) . (string)random_int(10, 99);
}

function mark_reservation_paid(PDO $pdo, int $reservationId): bool
{
    $stmt = $pdo->prepare('
        SELECT r.*, o.public_title, o.private_name, o.private_address, o.owner_name,
               o.owner_email, o.owner_phone, o.owner_url, o.date_from, o.date_to
        FROM reservations r
        JOIN offers o ON o.id = r.offer_id
        WHERE r.id = ?
        LIMIT 1
    ');
    $stmt->execute([$reservationId]);
    $row = $stmt->fetch();
    if (!$row || $row['status'] === 'paid') {
        return false;
    }

    $pdo->beginTransaction();
    try {
        $vs = $row['variable_symbol'] ?: generate_unique_vs($reservationId);
        $pdo->prepare("UPDATE reservations SET status = 'paid', variable_symbol = ?, paid_at = NOW() WHERE id = ?")
            ->execute([$vs, $reservationId]);
        $pdo->prepare("UPDATE offers SET status = 'sold' WHERE id = ?")
            ->execute([(int)$row['offer_id']]);
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }

    $row['variable_symbol'] = $vs;
    require_once __DIR__ . '/mailer.php';
    zain_notify_both_paid($row);
    return true;
}
