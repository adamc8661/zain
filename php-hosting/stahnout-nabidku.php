<?php
declare(strict_types=1);

require_once __DIR__ . '/functions.php';

$pdo = zain_db();
$token = trim((string)($_GET['token'] ?? ''));

$stmt = $pdo->prepare('SELECT id, public_title, private_name, region, city, date_from, date_to, status FROM offers WHERE manage_token = ? LIMIT 1');
$stmt->execute([$token]);
$offer = $stmt->fetch();

$msg = '';
$err = '';

if ($offer && $_SERVER['REQUEST_METHOD'] === 'POST') {
    if (!verify_csrf($_POST['csrf'] ?? null)) {
        $err = 'Neplatný bezpečnostní token.';
    } elseif ($offer['status'] === 'sold') {
        $err = 'Termín již byl na zain.cz závazně prodán.';
    } else {
        $pdo->prepare("UPDATE offers SET status = 'withdrawn' WHERE id = ?")->execute([(int)$offer['id']]);
        $offer['status'] = 'withdrawn';
        $msg = 'Nabídka byla okamžitě stažena z webu zain.cz.';
    }
}

$pageTitle = 'Stáhnout nabídku z webu | zain.cz';
require __DIR__ . '/includes/header.php';
?>
<main class="container section" style="max-width:600px;">
  <div class="panel">
    <?php if (!$offer): ?>
      <h1>Neplatný odkaz</h1>
      <p>Nabídka nebyla nalezena.</p>
    <?php else: ?>
      <div class="kicker">Jednokliková správa nabídky</div>
      <h1 style="margin:6px 0 8px;font-size:24px;font-weight:800;"><?= e($offer['private_name']) ?></h1>
      <p style="color:var(--muted);font-size:14px;">
        <?= e($offer['public_title']) ?> · <?= e(format_date_range_cz($offer['date_from'], $offer['date_to'])) ?>
      </p>

      <?php if ($msg): ?><div class="notice notice-ok"><?= e($msg) ?></div><?php endif; ?>
      <?php if ($err): ?><div class="notice notice-err"><?= e($err) ?></div><?php endif; ?>

      <?php if ($offer['status'] === 'withdrawn'): ?>
        <div class="notice notice-ok">Nabídka je stažena a na webu se již nezobrazuje.</div>
      <?php elseif ($offer['status'] === 'sold'): ?>
        <div class="notice notice-warn">Tento termín již byl na zain.cz prodán.</div>
      <?php else: ?>
        <form method="post">
          <input type="hidden" name="csrf" value="<?= e(csrf_token()) ?>">
          <button type="submit" class="btn btn-accent" style="width:100%;">Okamžitě stáhnout termín z webu</button>
        </form>
      <?php endif; ?>
    <?php endif; ?>
  </div>
</main>
<?php require __DIR__ . '/includes/footer.php'; ?>
