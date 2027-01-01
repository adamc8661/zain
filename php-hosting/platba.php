<?php
declare(strict_types=1);

require_once __DIR__ . '/functions.php';

$pdo = zain_db();
$token = trim((string)($_GET['token'] ?? ''));

$stmt = $pdo->prepare("
    SELECT r.*, o.public_title, o.private_name, o.private_address, o.region, o.city,
           o.date_from, o.date_to, o.nights, o.owner_name, o.owner_email, o.owner_phone, o.owner_url
    FROM reservations r
    JOIN offers o ON o.id = r.offer_id
    WHERE r.guest_token = ?
    LIMIT 1
");
$stmt->execute([$token]);
$row = $stmt->fetch();

$bank = zain_config()['bank'];
$spd = ($row && !empty($row['variable_symbol']))
    ? build_spd_payload($bank['iban'], (int)$row['deposit_amount'], (string)$row['variable_symbol'], 'ZAIN.CZ REZERVACE ' . $row['variable_symbol'])
    : '';

$pageTitle = 'Platba rezervace | zain.cz';
require __DIR__ . '/includes/header.php';
?>
<main class="container section" style="max-width:780px;">
  <div class="panel">
    <?php if (!$row): ?>
      <h1>Platební odkaz nebyl nalezen</h1>
      <a class="btn btn-dark" href="index.php">Zpět na zain.cz</a>
    <?php else: ?>
      <div class="kicker">Rezervace č. <?= (int)$row['id'] ?></div>
      <h1 style="margin:6px 0 8px;font-size:24px;font-weight:800;">
        <?= e($row['status'] === 'paid' ? $row['private_name'] : $row['public_title']) ?>
      </h1>
      <p style="margin:0 0 20px;color:var(--muted);font-size:14px;">
        <?= e($row['region']) ?>, <?= e($row['city']) ?> · <?= e(format_date_range_cz($row['date_from'], $row['date_to'])) ?> (<?= e(format_nights_cz((int)$row['nights'])) ?>)
      </p>

      <?php if ($row['status'] === 'waiting_owner'): ?>
        <div class="notice notice-warn">
          <strong>Čekáme na potvrzení dostupnosti od majitele.</strong> Zatím nic neplatíte. Stránka se sama obnoví, jakmile majitel termín potvrdí.
        </div>
      <?php elseif ($row['status'] === 'waiting_payment'): ?>
        <div class="dark-banner" style="padding:22px;margin-bottom:20px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:14px;">
          <div>
            <div style="font-size:12px;font-weight:700;color:#f59e0b;">MAJITEL POTVRDIL VOLNÝ TERMÍN</div>
            <div style="font-size:20px;font-weight:800;margin-top:4px;">Uhraďte rezervační poplatek <?= e(format_czk((int)$row['deposit_amount'])) ?></div>
            <div style="font-size:12px;color:#d4d4d8;margin-top:4px;">Splatnost do <?= e((new DateTimeImmutable($row['payment_expires_at']))->format('j. n. Y H:i')) ?></div>
          </div>
          <div style="background:rgba(255,255,255,0.1);padding:12px 18px;border-radius:12px;text-align:center;">
            <div style="font-size:11px;color:#d4d4d8;">Zbývající čas</div>
            <div id="countdown" style="font-size:24px;font-weight:800;font-variant-numeric:tabular-nums;">--:--:--</div>
          </div>
        </div>

        <div class="detail-grid" style="grid-template-columns:260px 1fr;align-items:center;">
          <div style="background:var(--bg);padding:16px;border-radius:14px;text-align:center;border:1px solid var(--border);">
            <canvas id="qrCanvas" width="220" height="220" style="margin:0 auto;background:#fff;border-radius:10px;"></canvas>
            <div style="font-size:12px;color:var(--muted);margin-top:10px;">Naskenujte v mobilním bankovnictví</div>
          </div>

          <div style="display:flex;flex-direction:column;gap:10px;font-size:14px;">
            <?php
            $fields = [
                'Číslo účtu' => $bank['account_cz'],
                'IBAN' => $bank['iban'],
                'Částka (12 % poplatek)' => (string)$row['deposit_amount'],
                'Variabilní symbol' => (string)$row['variable_symbol'],
                'Zpráva pro příjemce' => 'ZAIN.CZ REZERVACE ' . $row['variable_symbol'],
            ];
            foreach ($fields as $label => $val): ?>
              <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;background:var(--bg);padding:10px 14px;border-radius:10px;border:1px solid var(--border);">
                <div>
                  <div style="font-size:11px;color:var(--muted);font-weight:700;"><?= e($label) ?></div>
                  <div style="font-weight:800;"><?= e($val) ?></div>
                </div>
                <button type="button" class="btn btn-muted" style="padding:6px 10px;font-size:12px;" onclick="copyVal(this, <?= e(json_encode($val)) ?>)">Kopírovat</button>
              </div>
            <?php endforeach; ?>
          </div>
        </div>

        <p style="font-size:13px;color:var(--muted);margin-top:18px;">
          Zbývajících <strong><?= e(format_czk((int)$row['remaining_amount'])) ?></strong> (88 %) doplatíte přímo majiteli po odemčení kontaktů. Stav platby kontrolujeme automaticky každých 15 sekund.
        </p>

        <script src="assets/js/qrcode.min.js"></script>
        <script>
        (function() {
          var spd = <?= json_encode($spd) ?>;
          if (window.QRCode && spd) {
            QRCode.toCanvas(document.getElementById('qrCanvas'), spd, { width: 220, margin: 2 });
          }
          var expiresMs = new Date(<?= json_encode((new DateTimeImmutable($row['payment_expires_at']))->format(DATE_ATOM)) ?>).getTime();
          function tick() {
            var diff = Math.max(0, Math.floor((expiresMs - Date.now()) / 1000));
            var h = String(Math.floor(diff / 3600)).padStart(2, '0');
            var m = String(Math.floor((diff % 3600) / 60)).padStart(2, '0');
            var s = String(diff % 60).padStart(2, '0');
            document.getElementById('countdown').textContent = diff > 0 ? (h + ':' + m + ':' + s) : 'Vypršelo';
          }
          tick();
          setInterval(tick, 1000);
        })();
        function copyVal(btn, text) {
          navigator.clipboard.writeText(text).then(function() {
            var old = btn.textContent;
            btn.textContent = 'Zkopírováno';
            setTimeout(function() { btn.textContent = old; }, 1600);
          });
        }
        </script>
      <?php elseif ($row['status'] === 'paid'): ?>
        <div class="notice notice-ok">
          <strong>Platba byla spárována, termín je závazně váš.</strong> Níže máte plné kontakty majitele a odkaz na elektronický doklad.
        </div>
        <div style="background:var(--bg);border-radius:14px;padding:20px;border:1px solid var(--border);line-height:1.8;font-size:14px;">
          <div><strong>Objekt:</strong> <?= e($row['private_name']) ?></div>
          <div><strong>Přesná adresa:</strong> <?= e($row['private_address']) ?></div>
          <div><strong>Majitel:</strong> <?= e($row['owner_name']) ?></div>
          <div><strong>Telefon:</strong> <a style="color:var(--accent);font-weight:700;" href="tel:<?= e(preg_replace('/\s+/', '', $row['owner_phone'])) ?>"><?= e($row['owner_phone']) ?></a></div>
          <div><strong>E-mail:</strong> <?= e($row['owner_email']) ?></div>
          <?php if (!empty($row['owner_url'])): ?>
            <div><strong>Web objektu:</strong> <a style="color:var(--accent);" target="_blank" rel="noopener noreferrer" href="<?= e($row['owner_url']) ?>"><?= e($row['owner_url']) ?></a></div>
          <?php endif; ?>
          <div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--border);">
            <strong>Doplatek 88 % přímo majiteli:</strong> <?= e(format_czk((int)$row['remaining_amount'])) ?>
          </div>
        </div>
        <div style="margin-top:18px;">
          <a class="btn btn-dark" href="doklad.php?token=<?= urlencode($token) ?>">Otevřít elektronický doklad k tisku (PDF)</a>
        </div>
      <?php else: ?>
        <div class="notice notice-warn">Tato rezervace již není aktivní (stav: <?= e($row['status']) ?>).</div>
        <a class="btn btn-dark" href="index.php">Vybrat jiný termín</a>
      <?php endif; ?>

      <?php if (in_array($row['status'], ['waiting_owner', 'waiting_payment'], true)): ?>
        <script>
        setInterval(function() {
          fetch('api_payment_status.php?token=' + encodeURIComponent(<?= json_encode($token) ?>))
            .then(function(r) { return r.json(); })
            .then(function(d) {
              if (d.status && d.status !== <?= json_encode($row['status']) ?>) {
                window.location.reload();
              }
            }).catch(function() {});
        }, 15000);
        </script>
      <?php endif; ?>
    <?php endif; ?>
  </div>
</main>
<?php require __DIR__ . '/includes/footer.php'; ?>
