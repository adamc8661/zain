<?php
declare(strict_types=1);

require_once __DIR__ . '/functions.php';

$pdo = zain_db();
$token = trim((string)($_GET['token'] ?? ''));

$stmt = $pdo->prepare("
    SELECT r.*, o.private_name, o.private_address, o.date_from, o.date_to, o.nights,
           o.owner_name, o.owner_email, o.owner_phone
    FROM reservations r
    JOIN offers o ON o.id = r.offer_id
    WHERE r.guest_token = ? AND r.status = 'paid'
    LIMIT 1
");
$stmt->execute([$token]);
$row = $stmt->fetch();

if (!$row) {
    http_response_code(404);
    exit('Doklad je dostupný až po úhradě rezervace.');
}

$bank = zain_config()['bank'];
$paidDate = new DateTimeImmutable($row['paid_at'] ?: $row['created_at']);
$receiptNo = 'ZAIN-' . $paidDate->format('Y') . '-' . str_pad((string)$row['id'], 5, '0', STR_PAD_LEFT);

$pageTitle = 'Doklad ' . $receiptNo . ' | zain.cz';
require __DIR__ . '/includes/header.php';
?>
<main class="container section" style="max-width:780px;">
  <div class="no-print" style="display:flex;justify-content:space-between;margin-bottom:18px;">
    <a href="platba.php?token=<?= urlencode($token) ?>" style="font-weight:700;font-size:14px;">← Zpět na rezervaci</a>
    <button type="button" class="btn btn-dark" onclick="window.print()">Vytisknout nebo uložit jako PDF</button>
  </div>

  <article class="panel" style="padding:36px;">
    <div style="display:flex;justify-content:space-between;border-bottom:1px solid var(--border);padding-bottom:18px;margin-bottom:24px;flex-wrap:wrap;gap:12px;">
      <div>
        <div class="brand-title">zain<span>.cz</span></div>
        <div style="font-size:12px;color:var(--muted);margin-top:4px;">Potvrzení o úhradě rezervačního poplatku</div>
      </div>
      <div style="text-align:right;font-size:13px;">
        <strong>Doklad č. <?= e($receiptNo) ?></strong><br>
        Datum úhrady: <?= e($paidDate->format('j. n. Y')) ?><br>
        Variabilní symbol: <?= e($row['variable_symbol']) ?>
      </div>
    </div>

    <div class="filter-grid" style="margin-bottom:24px;font-size:14px;">
      <div>
        <div class="kicker">Dodavatel</div>
        <strong><?= e($bank['company_name']) ?></strong><br>
        IČO: <?= e($bank['company_ico']) ?><br>
        Účet: <?= e($bank['account_cz']) ?><br>
        <strong><?= e($bank['vat_note']) ?></strong>
      </div>
      <div>
        <div class="kicker">Odběratel (host)</div>
        <strong><?= e($row['guest_name']) ?></strong><br>
        <?= e($row['guest_email']) ?><br>
        <?= e($row['guest_phone']) ?>
      </div>
    </div>

    <div style="background:var(--bg);padding:16px;border-radius:12px;margin-bottom:24px;font-size:14px;">
      <strong><?= e($row['private_name']) ?></strong><br>
      Adresa: <?= e($row['private_address']) ?><br>
      Termín: <?= e(format_date_range_cz($row['date_from'], $row['date_to'])) ?> (<?= e(format_nights_cz((int)$row['nights'])) ?>)<br>
      Majitel: <?= e($row['owner_name']) ?>, tel. <?= e($row['owner_phone']) ?>, e-mail <?= e($row['owner_email']) ?>
    </div>

    <table style="width:100%;border-collapse:collapse;font-size:14px;">
      <tr style="border-bottom:1px solid var(--border);">
        <th style="text-align:left;padding:10px 0;">Položka</th>
        <th style="text-align:right;padding:10px 0;">Částka</th>
      </tr>
      <tr style="border-bottom:1px solid #f4f4f5;">
        <td style="padding:12px 0;">Rezervační poplatek 12 % (uhrazeno QR převodem na zain.cz)</td>
        <td style="text-align:right;font-weight:800;"><?= e(format_czk((int)$row['deposit_amount'])) ?></td>
      </tr>
      <tr style="border-bottom:1px solid #f4f4f5;">
        <td style="padding:12px 0;">Celková sjednaná akční cena pobytu</td>
        <td style="text-align:right;"><?= e(format_czk((int)$row['total_price'])) ?></td>
      </tr>
      <tr>
        <td style="padding:12px 0;font-weight:700;">Zbývající doplatek (88 %) splatný přímo majiteli</td>
        <td style="text-align:right;font-weight:800;color:var(--accent);"><?= e(format_czk((int)$row['remaining_amount'])) ?></td>
      </tr>
    </table>

    <p style="margin-top:24px;padding-top:14px;border-top:1px solid var(--border);font-size:12px;color:var(--muted);">
      <?= e($bank['vat_note']) ?>. Elektronický doklad vygenerovaný portálem zain.cz.
    </p>
  </article>
</main>
<?php require __DIR__ . '/includes/footer.php'; ?>
