<?php
declare(strict_types=1);

require_once __DIR__ . '/mailer.php';

$pdo = zain_db();
$token = trim((string)($_GET['token'] ?? ''));

$stmt = $pdo->prepare("
    SELECT r.*, o.public_title, o.private_name, o.region, o.city, o.date_from, o.date_to, o.nights, o.id AS oid
    FROM reservations r
    JOIN offers o ON o.id = r.offer_id
    WHERE r.owner_token = ?
    LIMIT 1
");
$stmt->execute([$token]);
$row = $stmt->fetch();

$msg = '';
$err = '';

if ($row && $_SERVER['REQUEST_METHOD'] === 'POST') {
    if (!verify_csrf($_POST['csrf'] ?? null)) {
        $err = 'Neplatný bezpečnostní token.';
    } elseif ($row['status'] !== 'waiting_owner') {
        $err = 'O této rezervaci již bylo rozhodnuto nebo její lhůta vypršela.';
    } else {
        $action = (string)($_POST['action'] ?? '');
        if ($action === 'approve') {
            $vs = generate_unique_vs((int)$row['id']);
            $payExp = calculate_payment_deadline(new DateTimeImmutable('now'))->format('Y-m-d H:i:s');
            $pdo->prepare("UPDATE reservations SET status = 'waiting_payment', variable_symbol = ?, payment_expires_at = ? WHERE id = ?")
                ->execute([$vs, $payExp, (int)$row['id']]);
            $row['status'] = 'waiting_payment';
            $row['variable_symbol'] = $vs;
            $row['payment_expires_at'] = $payExp;
            zain_notify_guest_payment_ready($row);
            $msg = 'Termín jste potvrdili. Hostovi jsme právě odeslali e-mail s QR kódem k zaplacení rezervačního poplatku.';
        } elseif ($action === 'reject') {
            $pdo->beginTransaction();
            $pdo->prepare("UPDATE reservations SET status = 'rejected_owner' WHERE id = ?")->execute([(int)$row['id']]);
            $pdo->prepare("UPDATE offers SET status = 'rejected' WHERE id = ?")->execute([(int)$row['oid']]);
            $pdo->commit();
            $row['status'] = 'rejected_owner';
            zain_notify_guest_unavailable($row['guest_email'], $row['public_title'], 'Majitel právě nahlásil, že termín se mezitím obsadil');
            $msg = 'Nabídka byla stažena z webu a hostovi jsme odeslali omluvný e-mail.';
        }
    }
}

$pageTitle = 'Potvrzení dostupnosti majitelem | zain.cz';
require __DIR__ . '/includes/header.php';
?>
<main class="container section" style="max-width:640px;">
  <div class="panel">
    <?php if (!$row): ?>
      <h1>Odkaz není platný</h1>
      <p>Rezervace nebyla nalezena.</p>
    <?php else: ?>
      <div class="kicker">Potvrzení dostupnosti pro majitele</div>
      <h1 style="margin:6px 0 8px;font-size:24px;font-weight:800;"><?= e($row['private_name']) ?></h1>
      <p style="margin:0 0 18px;color:var(--muted);font-size:14px;">
        <?= e($row['public_title']) ?> · <?= e(format_date_range_cz($row['date_from'], $row['date_to'])) ?> (<?= e(format_nights_cz((int)$row['nights'])) ?>)
      </p>

      <div style="background:var(--bg);border-radius:12px;padding:16px;font-size:14px;margin-bottom:18px;">
        <div><strong>Host:</strong> <?= e($row['guest_name']) ?></div>
        <div><strong>Akční cena:</strong> <?= e(format_czk((int)$row['total_price'])) ?></div>
        <div><strong>Doplatek 88 % přímo pro vás:</strong> <?= e(format_czk((int)$row['remaining_amount'])) ?></div>
        <?php if (!empty($row['note'])): ?>
          <div style="margin-top:8px;"><strong>Poznámka hosta:</strong> <?= e($row['note']) ?></div>
        <?php endif; ?>
      </div>

      <?php if ($msg): ?><div class="notice notice-ok"><?= e($msg) ?></div><?php endif; ?>
      <?php if ($err): ?><div class="notice notice-err"><?= e($err) ?></div><?php endif; ?>

      <?php if ($row['status'] === 'waiting_owner'): ?>
        <form method="post" style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
          <input type="hidden" name="csrf" value="<?= e(csrf_token()) ?>">
          <button type="submit" name="action" value="approve" class="btn btn-success" style="padding:15px;">Potvrdit volný termín</button>
          <button type="submit" name="action" value="reject" class="btn btn-muted" style="padding:15px;">Už je obsazeno</button>
        </form>
      <?php endif; ?>
    <?php endif; ?>
  </div>
</main>
<?php require __DIR__ . '/includes/footer.php'; ?>
