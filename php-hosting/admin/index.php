<?php
declare(strict_types=1);

require_once dirname(__DIR__) . '/mailer.php';

if (empty($_SESSION['zain_admin_id'])) {
    header('Location: login.php');
    exit;
}

if (isset($_GET['logout'])) {
    session_destroy();
    header('Location: login.php');
    exit;
}

$pdo = zain_db();
$flash = '';

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    if (!verify_csrf($_POST['csrf'] ?? null)) {
        $flash = 'Neplatný bezpečnostní token.';
    } else {
        $act = (string)($_POST['act'] ?? '');
        $id = (int)($_POST['id'] ?? 0);

        if ($act === 'approve_offer') {
            $pdo->prepare("UPDATE offers SET status = 'active' WHERE id = ?")->execute([$id]);
            $flash = 'Nabídka byla schválena a zveřejněna.';
        } elseif ($act === 'reject_offer') {
            $pdo->prepare("UPDATE offers SET status = 'rejected' WHERE id = ?")->execute([$id]);
            $flash = 'Nabídka byla zamítnuta.';
        } elseif ($act === 'toggle_top') {
            $pdo->prepare("UPDATE offers SET is_featured = IF(is_featured = 1, 0, 1) WHERE id = ?")->execute([$id]);
            $flash = 'TOP zvýraznění bylo přepnuto.';
        } elseif ($act === 'delete_offer') {
            $pdo->prepare('DELETE FROM offers WHERE id = ?')->execute([$id]);
            $flash = 'Nabídka byla odstraněna.';
        } elseif ($act === 'edit_offer') {
            $pdo->prepare('UPDATE offers SET public_title = ?, private_name = ?, original_price = ?, discount_price = ?, description = ? WHERE id = ?')
                ->execute([
                    trim((string)$_POST['public_title']),
                    trim((string)$_POST['private_name']),
                    (int)$_POST['original_price'],
                    (int)$_POST['discount_price'],
                    trim((string)$_POST['description']),
                    $id,
                ]);
            $flash = 'Změny nabídky byly uloženy.';
        } elseif ($act === 'mark_paid') {
            $ok = mark_reservation_paid($pdo, $id);
            $flash = $ok ? 'Platba byla ručně potvrzena a kontakty odeslány oběma stranám.' : 'Rezervace už byla zaplacena.';
        } elseif ($act === 'cancel_res') {
            $st = $pdo->prepare('SELECT r.*, o.public_title, o.slug FROM reservations r JOIN offers o ON o.id = r.offer_id WHERE r.id = ?');
            $st->execute([$id]);
            $resRow = $st->fetch();
            if ($resRow) {
                $pdo->beginTransaction();
                $pdo->prepare("UPDATE reservations SET status = 'cancelled' WHERE id = ?")->execute([$id]);
                $pdo->prepare("UPDATE offers SET status = 'active' WHERE id = ?")->execute([(int)$resRow['offer_id']]);
                $pdo->commit();

                $wStmt = $pdo->prepare('SELECT * FROM waitlist WHERE offer_id = ? AND notified = 0 ORDER BY id ASC');
                $wStmt->execute([(int)$resRow['offer_id']]);
                $notified = 0;
                foreach ($wStmt->fetchAll() as $w) {
                    zain_notify_waitlist_available($w, $resRow['public_title'], $resRow['slug']);
                    $pdo->prepare('UPDATE waitlist SET notified = 1 WHERE id = ?')->execute([(int)$w['id']]);
                    $notified++;
                }
                $flash = "Rezervace zrušena a termín uvolněn. Informováno náhradníků: {$notified}.";
            }
        }
    }
}

$tab = (string)($_GET['tab'] ?? 'active');
$section = (string)($_GET['section'] ?? 'offers');

$offers = $pdo->query('SELECT * FROM offers ORDER BY created_at DESC, id DESC')->fetchAll();
$reservations = $pdo->query("
    SELECT r.*, o.public_title, o.region, o.date_from, o.date_to,
           (SELECT COUNT(*) FROM waitlist w WHERE w.offer_id = r.offer_id AND w.notified = 0) AS waitlist_cnt
    FROM reservations r
    JOIN offers o ON o.id = r.offer_id
    ORDER BY r.created_at DESC
")->fetchAll();
$alerts = $pdo->query('SELECT * FROM alerts ORDER BY created_at DESC')->fetchAll();

$appUrl = zain_config()['app_url'];
?>
<!doctype html>
<html lang="cs">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Administrace | zain.cz</title>
  <link href="https://fonts.googleapis.com/css2?family=Open+Sans:wght@400;600;700;800&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="../assets/css/style.css">
</head>
<body>
<header class="site-header">
  <div class="container header-inner">
    <div>
      <div class="brand-title">zain<span>.cz</span></div>
      <div class="brand-sub">Administrace · <?= e((string)$_SESSION['zain_admin_user']) ?></div>
    </div>
    <nav class="nav-links">
      <a href="?section=offers">Nabídky (<?= count($offers) ?>)</a>
      <a href="?section=reservations">Rezervace (<?= count($reservations) ?>)</a>
      <a href="?section=alerts">Hlídač (<?= count($alerts) ?>)</a>
      <a href="../index.php" target="_blank">Web</a>
      <a href="?logout=1" class="btn btn-muted">Odhlásit</a>
    </nav>
  </div>
</header>

<main class="container section">
  <?php if ($flash): ?><div class="notice notice-ok"><?= e($flash) ?></div><?php endif; ?>

  <?php if ($section === 'offers'): ?>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:20px;">
      <?php foreach ([
          'pending' => 'Čeká na schválení',
          'active' => 'Aktivní',
          'checking' => 'V ověřování',
          'sold' => 'Prodáno',
          'expired' => 'Expirované a stažené',
      ] as $k => $lbl): ?>
        <a href="?section=offers&tab=<?= e($k) ?>" class="btn <?= $tab === $k ? 'btn-accent' : 'btn-muted' ?>"><?= e($lbl) ?></a>
      <?php endforeach; ?>
    </div>

    <?php foreach ($offers as $o):
      $match = $tab === 'expired'
          ? in_array($o['status'], ['expired', 'rejected', 'withdrawn'], true)
          : $o['status'] === $tab;
      if (!$match) continue;
      $imgs = json_decode((string)$o['images_json'], true) ?: [];
      $firstImg = !empty($imgs[0]) ? '../' . $imgs[0] : '';
      $fbPayload = [
          'slug' => $o['slug'],
          'title' => $o['public_title'],
          'type' => $o['property_type'],
          'region' => $o['region'],
          'city' => $o['city'],
          'dates' => format_date_range_cz($o['date_from'], $o['date_to']),
          'nights' => format_nights_cz((int)$o['nights']),
          'capacity' => (int)$o['capacity'],
          'orig' => (int)$o['original_price'],
          'disc' => (int)$o['discount_price'],
          'savings' => max(0, (int)$o['original_price'] - (int)$o['discount_price']),
          'img' => $firstImg,
          'url' => $appUrl . '/detail.php?slug=' . urlencode($o['slug']),
      ];
    ?>
      <div class="panel" style="margin-bottom:16px;">
        <div style="display:flex;justify-content:space-between;gap:18px;flex-wrap:wrap;">
          <div style="flex:1;min-width:260px;">
            <div class="card-meta"><?= e($o['property_type']) ?> · <?= e($o['region']) ?>, <?= e($o['city']) ?> · <?= e(format_date_range_cz($o['date_from'], $o['date_to'])) ?> <?= (int)$o['is_featured'] ? '· TOP' : '' ?></div>
            <h3 style="margin:6px 0;"><?= e($o['public_title']) ?></h3>
            <div style="font-size:13px;color:var(--muted);">
              Skutečný název: <strong><?= e($o['private_name']) ?></strong>, <?= e($o['private_address']) ?><br>
              Majitel: <?= e($o['owner_name']) ?>, <?= e($o['owner_phone']) ?>, <?= e($o['owner_email']) ?><br>
              Cena: <s><?= e(format_czk((int)$o['original_price'])) ?></s> <strong><?= e(format_czk((int)$o['discount_price'])) ?></strong>
            </div>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:flex-start;">
            <?php if ($o['status'] === 'pending'): ?>
              <form method="post"><input type="hidden" name="csrf" value="<?= e(csrf_token()) ?>"><input type="hidden" name="id" value="<?= (int)$o['id'] ?>"><button class="btn btn-success" name="act" value="approve_offer">Schválit</button></form>
              <form method="post"><input type="hidden" name="csrf" value="<?= e(csrf_token()) ?>"><input type="hidden" name="id" value="<?= (int)$o['id'] ?>"><button class="btn btn-muted" name="act" value="reject_offer">Zamítnout</button></form>
            <?php endif; ?>
            <button type="button" class="btn btn-accent" onclick='openFbGenerator(<?= json_encode($fbPayload, JSON_HEX_APOS | JSON_HEX_QUOT) ?>)'>Připravit pro FB skupinu</button>
            <form method="post"><input type="hidden" name="csrf" value="<?= e(csrf_token()) ?>"><input type="hidden" name="id" value="<?= (int)$o['id'] ?>"><button class="btn btn-muted" name="act" value="toggle_top">Přepnout TOP</button></form>
            <form method="post" onsubmit="return confirm('Opravdu smazat nabídku?')"><input type="hidden" name="csrf" value="<?= e(csrf_token()) ?>"><input type="hidden" name="id" value="<?= (int)$o['id'] ?>"><button class="btn btn-muted" name="act" value="delete_offer">Smazat</button></form>
          </div>
        </div>
      </div>
    <?php endforeach; ?>

  <?php elseif ($section === 'reservations'): ?>
    <?php foreach ($reservations as $r): ?>
      <div class="panel" style="margin-bottom:14px;">
        <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:12px;">
          <div>
            <strong>Rezervace #<?= (int)$r['id'] ?></strong> · Stav: <strong><?= e($r['status']) ?></strong>
            <?php if ($r['variable_symbol']): ?> · VS: <strong><?= e($r['variable_symbol']) ?></strong><?php endif; ?>
            <?php if ((int)$r['waitlist_cnt'] > 0): ?> · Náhradníků: <strong><?= (int)$r['waitlist_cnt'] ?></strong><?php endif; ?>
            <div style="margin-top:4px;font-weight:700;"><?= e($r['public_title']) ?> (<?= e($r['region']) ?>, <?= e(format_date_range_cz($r['date_from'], $r['date_to'])) ?>)</div>
            <div style="font-size:13px;color:var(--muted);margin-top:4px;">
              Host: <?= e($r['guest_name']) ?>, <?= e($r['guest_email']) ?>, <?= e($r['guest_phone']) ?> · Poplatek: <strong><?= e(format_czk((int)$r['deposit_amount'])) ?></strong>
              <?php if ($r['owner_expires_at'] && $r['status'] === 'waiting_owner'): ?> · Limit majitele: <?= e($r['owner_expires_at']) ?><?php endif; ?>
              <?php if ($r['payment_expires_at'] && $r['status'] === 'waiting_payment'): ?> · Limit platby: <?= e($r['payment_expires_at']) ?><?php endif; ?>
            </div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-start;">
            <?php if (in_array($r['status'], ['waiting_owner', 'waiting_payment'], true)): ?>
              <form method="post"><input type="hidden" name="csrf" value="<?= e(csrf_token()) ?>"><input type="hidden" name="id" value="<?= (int)$r['id'] ?>"><button class="btn btn-success" name="act" value="mark_paid">Ručně potvrdit platbu</button></form>
              <form method="post"><input type="hidden" name="csrf" value="<?= e(csrf_token()) ?>"><input type="hidden" name="id" value="<?= (int)$r['id'] ?>"><button class="btn btn-muted" name="act" value="cancel_res">Zrušit a uvolnit termín</button></form>
            <?php endif; ?>
            <?php if ($r['status'] === 'paid'): ?>
              <a class="btn btn-dark" target="_blank" href="../doklad.php?token=<?= urlencode($r['guest_token']) ?>">Doklad PDF</a>
            <?php endif; ?>
          </div>
        </div>
      </div>
    <?php endforeach; ?>

  <?php elseif ($section === 'alerts'): ?>
    <div class="panel">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
        <h2 style="margin:0;">Zájemci z Hlídače termínů</h2>
        <a href="export_alerts.php" class="btn btn-dark">Exportovat do CSV</a>
      </div>
      <table style="width:100%;border-collapse:collapse;font-size:14px;">
        <tr style="border-bottom:1px solid var(--border);text-align:left;">
          <th style="padding:8px;">E-mail</th><th style="padding:8px;">Telefon</th><th style="padding:8px;">Region</th><th style="padding:8px;">Kategorie</th><th style="padding:8px;">Max. cena</th>
        </tr>
        <?php foreach ($alerts as $a): ?>
          <tr style="border-bottom:1px solid #f4f4f5;">
            <td style="padding:8px;font-weight:700;"><?= e($a['email']) ?></td>
            <td style="padding:8px;"><?= e($a['phone']) ?></td>
            <td style="padding:8px;"><?= e($a['region'] ?: 'Všechny') ?></td>
            <td style="padding:8px;"><?= e($a['mood_tag'] ?: 'Libovolná') ?></td>
            <td style="padding:8px;"><?= $a['max_price'] ? e(format_czk((int)$a['max_price'])) : 'bez limitu' ?></td>
          </tr>
        <?php endforeach; ?>
      </table>
    </div>
  <?php endif; ?>
</main>

<!-- FB 1080x1350 Canvas Modal -->
<div id="fbModal" style="display:none;position:fixed;inset:0;background:rgba(0,0,0,0.65);z-index:100;align-items:center;justify-content:center;padding:20px;">
  <div class="panel" style="max-width:960px;width:100%;max-height:92vh;overflow-y:auto;">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
      <h2 style="margin:0;">Podklady pro FB skupinu Ubytování CZ/SK</h2>
      <button type="button" class="btn btn-muted" onclick="document.getElementById('fbModal').style.display='none'">Zavřít</button>
    </div>
    <div class="detail-grid" style="grid-template-columns:320px 1fr;">
      <div>
        <canvas id="fbCanvas" width="1080" height="1350" style="width:100%;border-radius:12px;border:1px solid var(--border);"></canvas>
        <button type="button" class="btn btn-dark" style="width:100%;margin-top:12px;" onclick="downloadFbCard()">Stáhnout 1080×1350 PNG</button>
      </div>
      <div style="display:flex;flex-direction:column;gap:14px;">
        <div class="field">
          <label>1. Text příspěvku (bez externího odkazu)</label>
          <textarea id="fbPostText" rows="10" readonly></textarea>
        </div>
        <div class="field">
          <label>2. Text prvního komentáře (s odkazem)</label>
          <textarea id="fbCommentText" rows="3" readonly></textarea>
        </div>
      </div>
    </div>
  </div>
</div>

<script>
var activeFbSlug = 'nabidka';
function openFbGenerator(d) {
  activeFbSlug = d.slug;
  document.getElementById('fbModal').style.display = 'flex';
  document.getElementById('fbPostText').value =
    'LAST MINUTE ÚNIK: ' + d.title + '\n\n' +
    'Lokalita: ' + d.region + ', ' + d.city + '\n' +
    'Volný termín: ' + d.dates + ' (' + d.nights + '), až pro ' + d.capacity + ' osob\n' +
    'Běžná cena: ' + d.orig.toLocaleString('cs-CZ') + ' Kč\n' +
    'Akční cena nyní: ' + d.disc.toLocaleString('cs-CZ') + ' Kč (úspora ' + d.savings.toLocaleString('cs-CZ') + ' Kč)\n\n' +
    'Rezervace probíhá bez placení předem. Odkaz na fotky a rezervaci najdete v prvním komentáři.';
  document.getElementById('fbCommentText').value =
    'Fotogalerie, popis a bezpečná rezervace termínu bez placení předem zde: ' + d.url;

  var c = document.getElementById('fbCanvas');
  var ctx = c.getContext('2d');
  var draw = function(img) {
    ctx.fillStyle = '#141518';
    ctx.fillRect(0, 0, 1080, 1350);
    if (img) {
      var sc = Math.max(1080 / img.width, 820 / img.height);
      var dw = img.width * sc, dh = img.height * sc;
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, 1080, 820); ctx.clip();
      ctx.drawImage(img, (1080 - dw) / 2, (820 - dh) / 2, dw, dh);
      ctx.restore();
      var g = ctx.createLinearGradient(0, 420, 0, 840);
      g.addColorStop(0, 'rgba(20,21,24,0)'); g.addColorStop(1, '#141518');
      ctx.fillStyle = g; ctx.fillRect(0, 420, 1080, 420);
    }
    ctx.fillStyle = '#00B86B'; ctx.fillRect(64, 60, 420, 68);
    ctx.fillStyle = '#fff'; ctx.font = '800 32px Open Sans, sans-serif';
    ctx.fillText('ÚSPORA ' + d.savings.toLocaleString('cs-CZ') + ' KČ', 90, 105);
    ctx.fillStyle = '#F59E0B'; ctx.font = '700 28px Open Sans, sans-serif';
    ctx.fillText((d.type + ' · ' + d.region + ', ' + d.city).toUpperCase(), 64, 800);
    ctx.fillStyle = '#fff'; ctx.font = '800 48px Open Sans, sans-serif';
    ctx.fillText(d.title.slice(0, 44), 64, 875);
    ctx.fillStyle = '#d4d4d8'; ctx.font = '700 30px Open Sans, sans-serif';
    ctx.fillText('Termín: ' + d.dates + ' (' + d.nights + ') · Až ' + d.capacity + ' osob', 64, 960);
    ctx.fillStyle = '#a1a1aa'; ctx.font = '600 30px Open Sans, sans-serif';
    ctx.fillText('Běžně ' + d.orig.toLocaleString('cs-CZ') + ' Kč', 64, 1070);
    ctx.fillStyle = '#fff'; ctx.font = '800 72px Open Sans, sans-serif';
    ctx.fillText(d.disc.toLocaleString('cs-CZ') + ' Kč', 64, 1155);
    ctx.fillStyle = '#71717a'; ctx.font = '600 24px Open Sans, sans-serif';
    ctx.fillText('zain.cz | Odkaz v 1. komentáři | Bez placení předem', 64, 1290);
  };
  if (d.img) {
    var im = new Image(); im.onload = function() { draw(im); }; im.onerror = function() { draw(null); }; im.src = d.img;
  } else { draw(null); }
}
function downloadFbCard() {
  var a = document.createElement('a');
  a.download = 'zain-fb-' + activeFbSlug + '.png';
  a.href = document.getElementById('fbCanvas').toDataURL('image/png');
  a.click();
}
</script>
</body>
</html>
