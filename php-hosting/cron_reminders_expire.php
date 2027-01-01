<?php
declare(strict_types=1);

require_once __DIR__ . '/mailer.php';

if (PHP_SAPI !== 'cli') {
    $secret = zain_config()['cron_secret'];
    if ($secret === '' || !hash_equals($secret, (string)($_GET['secret'] ?? ''))) {
        http_response_code(403);
        exit('Forbidden');
    }
}

$pdo = zain_db();
$now = new DateTimeImmutable('now');
$stats = ['reminders' => 0, 'expired_owner' => 0, 'expired_payment' => 0, 'waitlist' => 0, 'expired_offers' => 0];

// 1. Připomínky a expirace u čekání na majitele
$waitingOwner = $pdo->query("
    SELECT r.*, o.public_title, o.owner_email, o.owner_phone, o.date_from
    FROM reservations r
    JOIN offers o ON o.id = r.offer_id
    WHERE r.status = 'waiting_owner'
")->fetchAll();

foreach ($waitingOwner as $r) {
    $expiresAt = !empty($r['owner_expires_at']) ? new DateTimeImmutable($r['owner_expires_at']) : null;
    if ($expiresAt && $now > $expiresAt) {
        $pdo->beginTransaction();
        $pdo->prepare("UPDATE reservations SET status = 'expired_owner' WHERE id = ?")->execute([(int)$r['id']]);
        $pdo->prepare("UPDATE offers SET status = 'active' WHERE id = ? AND status = 'checking'")->execute([(int)$r['offer_id']]);
        $pdo->commit();

        zain_notify_guest_unavailable(
            $r['guest_email'],
            $r['public_title'],
            'Omlouváme se, majitel nestihl potvrdit dostupnost v časovém limitu'
        );
        $stats['expired_owner']++;
        continue;
    }

    if ((int)$r['reminder_sent'] === 0) {
        $created = new DateTimeImmutable($r['created_at']);
        $dl = calculate_owner_deadlines($created, $r['date_from']);
        if (elapsed_daytime_minutes($created, $now) >= (int)$dl['reminder_minutes']) {
            $pdo->prepare("UPDATE reservations SET reminder_sent = 1 WHERE id = ?")->execute([(int)$r['id']]);
            zain_notify_owner_reminder($r);
            $stats['reminders']++;
        }
    }
}

// 2. Expirace nezaplacených QR plateb + notifikace náhradníků
$waitingPayment = $pdo->query("
    SELECT r.*, o.public_title, o.slug
    FROM reservations r
    JOIN offers o ON o.id = r.offer_id
    WHERE r.status = 'waiting_payment'
")->fetchAll();

foreach ($waitingPayment as $r) {
    $payExp = !empty($r['payment_expires_at']) ? new DateTimeImmutable($r['payment_expires_at']) : null;
    if ($payExp && $now > $payExp) {
        $pdo->beginTransaction();
        $pdo->prepare("UPDATE reservations SET status = 'expired_payment' WHERE id = ?")->execute([(int)$r['id']]);
        $pdo->prepare("UPDATE offers SET status = 'active' WHERE id = ? AND status = 'checking'")->execute([(int)$r['offer_id']]);
        $pdo->commit();
        $stats['expired_payment']++;

        $wStmt = $pdo->prepare("SELECT * FROM waitlist WHERE offer_id = ? AND notified = 0 ORDER BY id ASC");
        $wStmt->execute([(int)$r['offer_id']]);
        foreach ($wStmt->fetchAll() as $waiter) {
            zain_notify_waitlist_available($waiter, $r['public_title'], $r['slug']);
            $pdo->prepare("UPDATE waitlist SET notified = 1 WHERE id = ?")->execute([(int)$waiter['id']]);
            $stats['waitlist']++;
        }
    }
}

// 3. Expirace minulých nabídek
$expiredOffers = $pdo->exec("UPDATE offers SET status = 'expired' WHERE status = 'active' AND date_from < CURDATE()");
$stats['expired_offers'] = (int)$expiredOffers;

echo sprintf(
    "[%s] cron_reminders_expire OK: reminders=%d expired_owner=%d expired_payment=%d waitlist=%d expired_offers=%d\n",
    $now->format('Y-m-d H:i:s'),
    $stats['reminders'],
    $stats['expired_owner'],
    $stats['expired_payment'],
    $stats['waitlist'],
    $stats['expired_offers']
);
