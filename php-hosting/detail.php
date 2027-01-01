<?php
declare(strict_types=1);

require_once __DIR__ . '/mailer.php';

$pdo = zain_db();
$slug = trim((string)($_GET['slug'] ?? ''));

$stmt = $pdo->prepare("
    SELECT id, slug, public_title, property_type, region, city, mood_tags, amenities,
           date_from, date_to, nights, capacity, original_price, discount_price,
           description, images_json, is_featured, status, owner_email, owner_phone
    FROM offers
    WHERE slug = ? AND status IN ('active', 'checking', 'sold')
    LIMIT 1
");
$stmt->execute([$slug]);
$offer = $stmt->fetch();

if (!$offer) {
    http_response_code(404);
    $pageTitle = 'Nabídka nenalezena | zain.cz';
    require __DIR__ . '/includes/header.php';
    echo '<div class="container section"><div class="panel"><h1>Nabídka nebyla nalezena</h1><a class="btn btn-dark" href="index.php">Zpět na nabídky</a></div></div>';
    require __DIR__ . '/includes/footer.php';
    exit;
}

$images = json_decode((string)$offer['images_json'], true) ?: [];
$amenities = json_decode((string)$offer['amenities'], true) ?: [];
$deposit = calculate_deposit((int)$offer['discount_price']);
$remaining = max(0, (int)$offer['discount_price'] - $deposit);
$savings = max(0, (int)$offer['original_price'] - (int)$offer['discount_price']);

$okMsg = '';
$errMsg = '';
$createdGuestToken = '';

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    if (!verify_csrf($_POST['csrf'] ?? null)) {
        $errMsg = 'Neplatný bezpečnostní token. Zkuste odeslat formulář znovu.';
    } else {
        $mode = (string)($_POST['mode'] ?? '');
        $gName = trim((string)($_POST['guest_name'] ?? ''));
        $gEmail = trim((string)($_POST['guest_email'] ?? ''));
        $gPhone = trim((string)($_POST['guest_phone'] ?? ''));

        if ($gName === '' || !filter_var($gEmail, FILTER_VALIDATE_EMAIL) || strlen($gPhone) < 7) {
            $errMsg = 'Vyplňte prosím jméno, platný e-mail a telefon.';
        } elseif ($mode === 'reserve' && $offer['status'] === 'active') {
            if (empty($_POST['consent'])) {
                $errMsg = 'Potvrďte prosím souhlas s podmínkami rezervace.';
            } else {
                $note = mb_substr(trim((string)($_POST['note'] ?? '')), 0, 600);
                $ownerToken = random_token();
                $guestToken = random_token();
                $dl = calculate_owner_deadlines(new DateTimeImmutable('now'), $offer['date_from']);

                $pdo->beginTransaction();
                try {
                    $lockStmt = $pdo->prepare("SELECT status FROM offers WHERE id = ? FOR UPDATE");
                    $lockStmt->execute([(int)$offer['id']]);
                    $curr = $lockStmt->fetch();
                    if (!$curr || $curr['status'] !== 'active') {
                        $pdo->rollBack();
                        $errMsg = 'Termín se právě začal ověřovat pro jiného zájemce. Zapište se prosím jako náhradník.';
                        $offer['status'] = 'checking';
                    } else {
                        $ins = $pdo->prepare("
                            INSERT INTO reservations (
                                offer_id, guest_name, guest_email, guest_phone, note,
                                total_price, deposit_amount, remaining_amount,
                                owner_token, guest_token, status, owner_expires_at
                            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'waiting_owner', ?)
                        ");
                        $ins->execute([
                            (int)$offer['id'], $gName, $gEmail, $gPhone, $note,
                            (int)$offer['discount_price'], $deposit, $remaining,
                            $ownerToken, $guestToken, $dl['expires_at']->format('Y-m-d H:i:s'),
                        ]);
                        $pdo->prepare("UPDATE offers SET status = 'checking' WHERE id = ?")->execute([(int)$offer['id']]);
                        $pdo->commit();

                        zain_notify_owner_new_reservation($offer, [
                            'guest_name' => $gName,
                            'total_price' => (int)$offer['discount_price'],
                            'remaining_amount' => $remaining,
                            'owner_token' => $ownerToken,
                        ], (int)$dl['hours_allowed']);

                        $offer['status'] = 'checking';
                        $createdGuestToken = $guestToken;
                        $okMsg = 'Rezervace byla odeslána majiteli k ověření. Jakmile dostupnost potvrdí, pošleme vám e-mail s QR platbou.';
                    }
                } catch (Throwable $e) {
                    if ($pdo->inTransaction()) $pdo->rollBack();
                    $errMsg = 'Rezervaci se nepodařilo uložit.';
                }
            }
        } elseif ($mode === 'waitlist' && $offer['status'] === 'checking') {
            $pdo->prepare("INSERT INTO waitlist (offer_id, guest_name, guest_email, guest_phone) VALUES (?, ?, ?, ?)")
                ->execute([(int)$offer['id'], $gName, $gEmail, $gPhone]);
            $okMsg = 'Jste zapsáni jako náhradník. Pokud se termín uvolní, ihned vám dáme vědět.';
        }
    }
}

$pageTitle = $offer['public_title'] . ' | zain.cz';
require __DIR__ . '/includes/header.php';
?>
<main class="container section">
  <div style="margin-bottom:18px;">
    <a href="index.php" style="font-size:14px;font-weight:700;color:var(--muted);">← Zpět na volné termíny</a>
  </div>

  <div class="detail-grid">
    <div style="display:flex;flex-direction:column;gap:20px;">
      <div class="panel" style="padding:0;overflow:hidden;">
        <?php if (!empty($images)): ?>
          <img id="mainPhoto" src="<?= e($images[0]) ?>" alt="<?= e($offer['public_title']) ?>" style="width:100%;aspect-ratio:4/3;object-fit:cover;cursor:zoom-in;" onclick="openLightbox(this.src)">
          <?php if (count($images) > 1): ?>
            <div style="display:flex;gap:8px;padding:12px;overflow-x:auto;">
              <?php foreach ($images as $img): ?>
                <img src="<?= e($img) ?>" alt="Náhled" style="height:64px;width:92px;object-fit:cover;border-radius:8px;cursor:pointer;" onclick="document.getElementById('mainPhoto').src=this.src">
              <?php endforeach; ?>
            </div>
          <?php endif; ?>
        <?php endif; ?>
      </div>

      <div class="panel">
        <div class="card-meta"><?= e($offer['property_type']) ?> · <?= e($offer['region']) ?>, <?= e($offer['city']) ?> · Až <?= (int)$offer['capacity'] ?> osob</div>
        <h1 style="margin:8px 0 14px;font-size:28px;font-weight:800;line-height:1.2;"><?= e($offer['public_title']) ?></h1>
        <div class="notice notice-warn">
          Přesný název objektu, adresa a přímé kontakty majitele jsou do zaplacení skryté. Zobrazí se ihned po potvrzení a úhradě 12 % rezervačního poplatku.
        </div>
        <p style="white-space:pre-line;color:#3f3f46;"><?= e($offer['description']) ?></p>

        <?php if (!empty($amenities)): ?>
          <h3 style="margin-top:22px;">Vybavení</h3>
          <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:8px;font-size:14px;">
            <?php foreach ($amenities as $am): ?>
              <div>✓ <?= e($am) ?></div>
            <?php endforeach; ?>
          </div>
        <?php endif; ?>
      </div>
    </div>

    <div class="panel" style="position:sticky;top:92px;">
      <div style="font-weight:800;font-size:15px;padding-bottom:12px;border-bottom:1px solid var(--border);">
        Termín: <?= e(format_date_range_cz($offer['date_from'], $offer['date_to'])) ?> (<?= e(format_nights_cz((int)$offer['nights'])) ?>)
      </div>

      <div style="background:var(--bg);border-radius:12px;padding:16px;margin:16px 0;font-size:14px;">
        <div style="display:flex;justify-content:space-between;color:var(--muted);">
          <span>Běžná cena</span>
          <span style="text-decoration:line-through;"><?= e(format_czk((int)$offer['original_price'])) ?></span>
        </div>
        <div style="display:flex;justify-content:space-between;font-weight:800;font-size:20px;margin:6px 0;">
          <span>Akční cena</span>
          <span><?= e(format_czk((int)$offer['discount_price'])) ?></span>
        </div>
        <div style="display:flex;justify-content:space-between;color:var(--accent);font-weight:700;font-size:13px;">
          <span>Vaše úspora</span>
          <span><?= e(format_czk($savings)) ?></span>
        </div>
        <hr style="border:0;border-top:1px solid var(--border);margin:12px 0;">
        <div style="display:flex;justify-content:space-between;font-weight:700;font-size:13px;">
          <span>Rezervační poplatek 12 % (QR po potvrzení)</span>
          <span><?= e(format_czk($deposit)) ?></span>
        </div>
        <div style="display:flex;justify-content:space-between;color:var(--muted);font-size:13px;margin-top:4px;">
          <span>Doplatek 88 % přímo majiteli</span>
          <span><?= e(format_czk($remaining)) ?></span>
        </div>
      </div>

      <div class="notice notice-ok">
        <strong>Ochrana rezervace:</strong> Nic neplatíte předem. Platba QR kódem následuje až ve chvíli, kdy majitel potvrdí volný termín.
      </div>

      <?php if ($okMsg): ?>
        <div class="notice notice-ok">
          <?= e($okMsg) ?>
          <?php if ($createdGuestToken): ?>
            <div style="margin-top:10px;">
              <a class="btn btn-dark" style="width:100%;" href="platba.php?token=<?= urlencode($createdGuestToken) ?>">Sledovat stav rezervace</a>
            </div>
          <?php endif; ?>
        </div>
      <?php endif; ?>
      <?php if ($errMsg): ?><div class="notice notice-err"><?= e($errMsg) ?></div><?php endif; ?>

      <?php if ($offer['status'] === 'active' && !$createdGuestToken): ?>
        <form method="post" style="display:flex;flex-direction:column;gap:12px;">
          <input type="hidden" name="csrf" value="<?= e(csrf_token()) ?>">
          <input type="hidden" name="mode" value="reserve">
          <div class="field"><label>Jméno a příjmení *</label><input type="text" name="guest_name" required></div>
          <div class="field"><label>E-mail *</label><input type="email" name="guest_email" required></div>
          <div class="field"><label>Telefon *</label><input type="tel" name="guest_phone" required></div>
          <div class="field"><label>Poznámka pro majitele</label><textarea name="note" rows="2"></textarea></div>
          <label style="font-size:12px;display:flex;gap:8px;align-items:flex-start;">
            <input type="checkbox" name="consent" value="1" required>
            <span>Souhlasím s podmínkami rezervace na zain.cz a úhradou poplatku <?= e(format_czk($deposit)) ?> po potvrzení majitele.</span>
          </label>
          <button type="submit" class="btn btn-accent" style="width:100%;">Rezervovat bez placení předem</button>
        </form>
      <?php elseif ($offer['status'] === 'checking' && !$createdGuestToken): ?>
        <div class="notice notice-warn">
          <strong>Právě se ověřuje dostupnost:</strong> Zapište se jako náhradník a dáme vám vědět, pokud se termín znovu uvolní.
        </div>
        <form method="post" style="display:flex;flex-direction:column;gap:12px;">
          <input type="hidden" name="csrf" value="<?= e(csrf_token()) ?>">
          <input type="hidden" name="mode" value="waitlist">
          <div class="field"><label>Vaše jméno *</label><input type="text" name="guest_name" required></div>
          <div class="field"><label>Váš e-mail *</label><input type="email" name="guest_email" required></div>
          <div class="field"><label>Váš telefon *</label><input type="tel" name="guest_phone" required></div>
          <button type="submit" class="btn btn-dark" style="width:100%;">Zapsat se jako náhradník</button>
        </form>
      <?php elseif ($offer['status'] === 'sold'): ?>
        <div class="notice notice-warn">Tento termín již byl závazně rezervován.</div>
      <?php endif; ?>
    </div>
  </div>
</main>

<div id="lightbox" onclick="this.style.display='none'" style="display:none;position:fixed;inset:0;background:rgba(0,0,0,0.9);z-index:100;align-items:center;justify-content:center;padding:24px;cursor:zoom-out;">
  <img id="lightboxImg" src="" alt="Zvětšená fotografie" style="max-width:92vw;max-height:90vh;border-radius:12px;">
</div>
<script>
function openLightbox(src) {
  document.getElementById('lightboxImg').src = src;
  document.getElementById('lightbox').style.display = 'flex';
}
</script>
<?php require __DIR__ . '/includes/footer.php'; ?>
