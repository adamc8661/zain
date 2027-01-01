<?php
declare(strict_types=1);

require_once __DIR__ . '/mailer.php';

$pdo = zain_db();
$err = '';
$okWithdrawUrl = '';

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    if (!verify_csrf($_POST['csrf'] ?? null)) {
        $err = 'Neplatný bezpečnostní token formuláře.';
    } else {
        $publicTitle = trim((string)($_POST['public_title'] ?? ''));
        $privateName = trim((string)($_POST['private_name'] ?? ''));
        $privateAddr = trim((string)($_POST['private_address'] ?? ''));
        $propType = trim((string)($_POST['property_type'] ?? ''));
        $region = trim((string)($_POST['region'] ?? ''));
        $city = trim((string)($_POST['city'] ?? ''));
        $dateFrom = trim((string)($_POST['date_from'] ?? ''));
        $dateTo = trim((string)($_POST['date_to'] ?? ''));
        $capacity = (int)($_POST['capacity'] ?? 0);
        $origPrice = (int)($_POST['original_price'] ?? 0);
        $discPrice = (int)($_POST['discount_price'] ?? 0);
        $desc = trim((string)($_POST['description'] ?? ''));
        $ownerName = trim((string)($_POST['owner_name'] ?? ''));
        $ownerEmail = trim((string)($_POST['owner_email'] ?? ''));
        $ownerPhone = trim((string)($_POST['owner_phone'] ?? ''));
        $ownerUrl = trim((string)($_POST['owner_url'] ?? ''));
        $moods = array_values((array)($_POST['mood_tags'] ?? []));
        $amenities = array_values((array)($_POST['amenities'] ?? []));

        $nights = 0;
        if ($dateFrom && $dateTo) {
            $d1 = new DateTimeImmutable($dateFrom);
            $d2 = new DateTimeImmutable($dateTo);
            $nights = (int)$d1->diff($d2)->format('%r%a');
        }

        if ($ownerUrl !== '' && !preg_match('#^https?://#i', $ownerUrl)) {
            $ownerUrl = '';
        }

        $discountPct = calculate_discount_percent($origPrice, $discPrice);
        if ($publicTitle === '' || $privateName === '' || $privateAddr === '' || $city === '' || $desc === '' || !filter_var($ownerEmail, FILTER_VALIDATE_EMAIL)) {
            $err = 'Vyplňte prosím všechna povinná pole včetně platného e-mailu.';
        } elseif ($nights < 1 || $nights > 30) {
            $err = 'Zadejte platný rozsah termínu (1 až 30 nocí).';
        } elseif ($discountPct < (int)zain_config()['pricing']['min_discount_percent']) {
            $err = 'Last minute sleva musí být alespoň 20 % oproti běžné ceně.';
        } else {
            $uploaded = !empty($_FILES['images']) ? process_uploaded_images($_FILES['images'], 6) : [];
            $slug = slugify_czech($publicTitle);
            $manageToken = random_token();

            $stmt = $pdo->prepare("
                INSERT INTO offers (
                    slug, public_title, private_name, private_address, property_type,
                    region, city, mood_tags, amenities, date_from, date_to, nights, capacity,
                    original_price, discount_price, description, owner_name, owner_email,
                    owner_phone, owner_url, manage_token, images_json, is_featured, status
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'pending')
            ");
            $stmt->execute([
                $slug, $publicTitle, $privateName, $privateAddr, $propType,
                $region, $city, json_encode($moods, JSON_UNESCAPED_UNICODE), json_encode($amenities, JSON_UNESCAPED_UNICODE),
                $dateFrom, $dateTo, $nights, $capacity, $origPrice, $discPrice, $desc,
                $ownerName, $ownerEmail, $ownerPhone, $ownerUrl, $manageToken,
                json_encode($uploaded, JSON_UNESCAPED_UNICODE),
            ]);

            zain_notify_owner_offer_submitted($ownerEmail, $publicTitle, $manageToken);
            $okWithdrawUrl = 'stahnout-nabidku.php?token=' . urlencode($manageToken);
        }
    }
}

$pageTitle = 'Přidat volný termín zdarma | zain.cz';
require __DIR__ . '/includes/header.php';
?>
<main class="container section" style="max-width:860px;">
  <h1 style="margin:0 0 8px;font-size:30px;font-weight:800;">Přidat volný last minute termín zdarma</h1>
  <p style="color:var(--muted);margin-bottom:24px;">Bez registrace. Po schválení nabídku ihned zveřejníme na zain.cz a pošleme vám odkaz pro její případné okamžité stažení.</p>

  <?php if ($okWithdrawUrl): ?>
    <div class="panel">
      <div class="notice notice-ok">
        <strong>Nabídka byla přijata ke schválení.</strong> Odkaz pro jednoklikové stažení z webu jsme vám odeslali e-mailem.
      </div>
      <p>Váš tajný odkaz pro stažení termínu, pokud jej prodáte jinde:</p>
      <p><a style="color:var(--accent);font-weight:700;" href="<?= e($okWithdrawUrl) ?>"><?= e(zain_config()['app_url'] . '/' . $okWithdrawUrl) ?></a></p>
      <a class="btn btn-dark" href="index.php">Zpět na zain.cz</a>
    </div>
  <?php else: ?>
    <?php if ($err): ?><div class="notice notice-err"><?= e($err) ?></div><?php endif; ?>

    <form method="post" enctype="multipart/form-data" class="panel" style="display:flex;flex-direction:column;gap:16px;">
      <input type="hidden" name="csrf" value="<?= e(csrf_token()) ?>">

      <div class="field"><label>Veřejný popisný název (neprozrazuje přesné jméno objektu) *</label><input type="text" name="public_title" required></div>
      <div class="filter-grid">
        <div class="field"><label>Skutečný název objektu (skryto do zaplacení) *</label><input type="text" name="private_name" required></div>
        <div class="field"><label>Přesná adresa objektu (skryto do zaplacení) *</label><input type="text" name="private_address" required></div>
      </div>

      <div class="filter-grid">
        <div class="field">
          <label>Typ objektu *</label>
          <select name="property_type">
            <?php foreach (zain_property_types() as $t): ?><option value="<?= e($t) ?>"><?= e($t) ?></option><?php endforeach; ?>
          </select>
        </div>
        <div class="field">
          <label>Region *</label>
          <select name="region">
            <?php foreach (zain_regions() as $r): ?><option value="<?= e($r) ?>"><?= e($r) ?></option><?php endforeach; ?>
          </select>
        </div>
        <div class="field"><label>Obec (veřejná) *</label><input type="text" name="city" required></div>
      </div>

      <div class="filter-grid">
        <div class="field"><label>Datum od *</label><input type="date" name="date_from" required></div>
        <div class="field"><label>Datum do *</label><input type="date" name="date_to" required></div>
        <div class="field"><label>Kapacita osob *</label><input type="number" name="capacity" min="1" max="40" value="4" required></div>
      </div>

      <div class="filter-grid">
        <div class="field"><label>Běžná cena (Kč) *</label><input id="origPrice" type="number" name="original_price" min="1000" value="12000" required oninput="recalcOffer()"></div>
        <div class="field"><label>Akční cena (Kč, sleva min. 20 %) *</label><input id="discPrice" type="number" name="discount_price" min="500" value="8900" required oninput="recalcOffer()"></div>
      </div>

      <div id="calcBox" class="notice notice-ok" style="margin:0;"></div>

      <div class="field"><label>Popis pobytu *</label><textarea name="description" rows="4" required></textarea></div>

      <div>
        <div style="font-size:12px;font-weight:700;color:var(--muted);margin-bottom:6px;">Emoční štítky</div>
        <div class="check-row" style="margin:0;padding:0;border:0;">
          <?php foreach (zain_mood_tags() as $tag): ?>
            <label class="check-chip"><input type="checkbox" name="mood_tags[]" value="<?= e($tag) ?>"> <?= e($tag) ?></label>
          <?php endforeach; ?>
        </div>
      </div>

      <div>
        <div style="font-size:12px;font-weight:700;color:var(--muted);margin-bottom:6px;">Vybavení</div>
        <div class="check-row" style="margin:0;padding:0;border:0;">
          <?php foreach (zain_amenities() as $am): ?>
            <label class="check-chip"><input type="checkbox" name="amenities[]" value="<?= e($am) ?>"> <?= e($am) ?></label>
          <?php endforeach; ?>
        </div>
      </div>

      <div class="field"><label>Fotografie objektu (až 6 fotek, automaticky převedeno do WebP/JPG)</label><input type="file" name="images[]" accept="image/jpeg,image/png,image/webp" multiple></div>

      <div class="filter-grid">
        <div class="field"><label>Jméno majitele *</label><input type="text" name="owner_name" required></div>
        <div class="field"><label>E-mail majitele *</label><input type="email" name="owner_email" required></div>
        <div class="field"><label>Telefon majitele *</label><input type="tel" name="owner_phone" required></div>
        <div class="field"><label>Web objektu (skryto do zaplacení)</label><input type="url" name="owner_url" placeholder="https://..."></div>
      </div>

      <button type="submit" class="btn btn-accent">Odeslat nabídku ke schválení</button>
    </form>
  <?php endif; ?>
</main>
<script>
function recalcOffer() {
  var orig = parseInt(document.getElementById('origPrice').value || '0', 10);
  var disc = parseInt(document.getElementById('discPrice').value || '0', 10);
  var pct = orig > 0 ? Math.round(((orig - disc) / orig) * 100) : 0;
  var deposit = Math.max(500, Math.round(disc * 0.12));
  var rest = Math.max(0, disc - deposit);
  var box = document.getElementById('calcBox');
  box.className = pct >= 20 ? 'notice notice-ok' : 'notice notice-err';
  box.textContent = 'Sleva: ' + pct + ' % (úspora ' + Math.max(0, orig - disc).toLocaleString('cs-CZ') + ' Kč) · Rezervační poplatek 12 %: ' + deposit.toLocaleString('cs-CZ') + ' Kč · Doplatek pro vás: ' + rest.toLocaleString('cs-CZ') + ' Kč' + (pct < 20 ? ' (Minimální sleva je 20 %)' : '');
}
recalcOffer();
</script>
<?php require __DIR__ . '/includes/footer.php'; ?>
