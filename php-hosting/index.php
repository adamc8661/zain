<?php
declare(strict_types=1);

require_once __DIR__ . '/functions.php';

$pdo = zain_db();
$alertMsg = '';
$alertErr = '';

if ($_SERVER['REQUEST_METHOD'] === 'POST' && ($_POST['form_type'] ?? '') === 'alert') {
    if (!verify_csrf($_POST['csrf'] ?? null)) {
        $alertErr = 'Neplatný bezpečnostní token formuláře. Zkuste to prosím znovu.';
    } else {
        $email = trim((string)($_POST['email'] ?? ''));
        $phone = trim((string)($_POST['phone'] ?? ''));
        $regionA = trim((string)($_POST['region'] ?? ''));
        $moodA = trim((string)($_POST['mood_tag'] ?? ''));
        $maxPrice = ($_POST['max_price'] ?? '') !== '' ? (int)$_POST['max_price'] : null;

        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            $alertErr = 'Zadejte prosím platný e-mail.';
        } else {
            $stmt = $pdo->prepare('INSERT INTO alerts (email, phone, region, mood_tag, max_price) VALUES (?, ?, ?, ?, ?)');
            $stmt->execute([$email, $phone, $regionA, $moodA, $maxPrice]);
            $alertMsg = 'Hlídač volných termínů je aktivní. Nové nabídky vám pošleme mezi prvními.';
        }
    }
}

$region = trim((string)($_GET['region'] ?? ''));
$dateFrom = trim((string)($_GET['date_from'] ?? ''));
$capacity = (int)($_GET['capacity'] ?? 0);
$mood = trim((string)($_GET['mood'] ?? ''));
$whole = !empty($_GET['whole']);
$wellness = !empty($_GET['wellness']);
$pets = !empty($_GET['pets']);
$adults = !empty($_GET['adults']);

$rows = $pdo->query("
    SELECT id, slug, public_title, property_type, region, city, mood_tags, amenities,
           date_from, date_to, nights, capacity, original_price, discount_price,
           images_json, is_featured, status
    FROM offers
    WHERE status IN ('active', 'checking') AND date_from >= CURDATE()
    ORDER BY is_featured DESC, date_from ASC, id DESC
")->fetchAll();

$offers = [];
foreach ($rows as $r) {
    $moodsArr = json_decode((string)$r['mood_tags'], true) ?: [];
    $amArr = json_decode((string)$r['amenities'], true) ?: [];
    $imgs = json_decode((string)$r['images_json'], true) ?: [];

    if ($region !== '' && $r['region'] !== $region) continue;
    if ($dateFrom !== '' && $r['date_from'] < $dateFrom) continue;
    if ($capacity > 0 && (int)$r['capacity'] < $capacity) continue;
    if ($mood !== '' && !in_array($mood, $moodsArr, true)) continue;
    if ($whole && !in_array('Celý objekt', $amArr, true)) continue;
    if ($wellness && !array_intersect(['Vířivka', 'Sauna', 'Bazén nebo koupací sud'], $amArr)) continue;
    if ($pets && !in_array('Mazlíčci povoleni', $amArr, true)) continue;
    if ($adults && !in_array('Jen pro dospělé', $amArr, true)) continue;

    $r['images'] = $imgs;
    $r['savings'] = max(0, (int)$r['original_price'] - (int)$r['discount_price']);
    $offers[] = $r;
}

$pageTitle = 'zain.cz | Last minute úniky z města';
require __DIR__ . '/includes/header.php';
?>
<section class="hero">
  <div class="container">
    <div class="kicker">Česko a Slovensko · Sleva minimálně 20 %</div>
    <h1>Last minute chalupy, roubenky a glamping bez placení předem</h1>
    <p>Vyberte si konkrétní volný termín. Majitel nejprve jedním kliknutím potvrdí dostupnost a teprve poté uhradíte 12 % rezervační poplatek QR kódem.</p>

    <form method="get" action="index.php" class="filter-box">
      <div class="filter-grid">
        <div class="field">
          <label for="f-region">Region</label>
          <select id="f-region" name="region">
            <option value="">Všechny regiony ČR a SR</option>
            <?php foreach (zain_regions() as $reg): ?>
              <option value="<?= e($reg) ?>" <?= $region === $reg ? 'selected' : '' ?>><?= e($reg) ?></option>
            <?php endforeach; ?>
          </select>
        </div>
        <div class="field">
          <label for="f-date">Nástup nejdříve od</label>
          <input id="f-date" type="date" name="date_from" value="<?= e($dateFrom) ?>">
        </div>
        <div class="field">
          <label for="f-cap">Počet osob</label>
          <select id="f-cap" name="capacity">
            <option value="">Libovolná kapacita</option>
            <?php foreach ([2, 4, 6, 8] as $c): ?>
              <option value="<?= $c ?>" <?= $capacity === $c ? 'selected' : '' ?>>Pro <?= $c ?> a více osob</option>
            <?php endforeach; ?>
          </select>
        </div>
        <div class="field" style="display:flex;align-items:flex-end;">
          <button type="submit" class="btn btn-accent" style="width:100%;">Filtrovat termíny</button>
        </div>
      </div>

      <div class="check-row">
        <label class="check-chip"><input type="checkbox" name="whole" value="1" <?= $whole ? 'checked' : '' ?>> Celý objekt</label>
        <label class="check-chip"><input type="checkbox" name="wellness" value="1" <?= $wellness ? 'checked' : '' ?>> Vířivka nebo sauna</label>
        <label class="check-chip"><input type="checkbox" name="pets" value="1" <?= $pets ? 'checked' : '' ?>> Mazlíčci povoleni</label>
        <label class="check-chip"><input type="checkbox" name="adults" value="1" <?= $adults ? 'checked' : '' ?>> Jen pro dospělé</label>
        <?php if ($region || $dateFrom || $capacity || $mood || $whole || $wellness || $pets || $adults): ?>
          <a href="index.php" style="margin-left:auto;font-size:12px;font-weight:700;color:var(--accent);">Zrušit filtry</a>
        <?php endif; ?>
      </div>
    </form>

    <div class="mood-row">
      <a href="index.php" class="mood-pill <?= $mood === '' ? 'active' : '' ?>">Všechny typy pobytů</a>
      <?php foreach (zain_mood_tags() as $tag): ?>
        <a href="index.php?mood=<?= urlencode($tag) ?>" class="mood-pill <?= $mood === $tag ? 'active' : '' ?>"><?= e($tag) ?></a>
      <?php endforeach; ?>
    </div>
  </div>
</section>

<section class="section">
  <div class="container">
    <div style="display:flex;justify-content:space-between;align-items:flex-end;gap:16px;margin-bottom:24px;flex-wrap:wrap;">
      <div>
        <h2 style="margin:0;font-size:26px;font-weight:800;">Aktuální volné last minute termíny</h2>
        <p style="margin:4px 0 0;font-size:14px;color:var(--muted);">Přesnou adresu a kontakty majitele zatím neukazujeme. Zpřístupníme je hned po spárování QR platby.</p>
      </div>
      <div style="font-size:14px;font-weight:700;">Nalezeno: <?= count($offers) ?></div>
    </div>

    <?php if (empty($offers)): ?>
      <div class="panel" style="text-align:center;padding:40px;">
        <h3>Pro zvolený filtr teď žádný volný termín nemáme</h3>
        <p style="color:var(--muted);">Nastavte si níže Hlídač volných termínů nebo zobrazte všechny nabídky.</p>
        <a href="index.php" class="btn btn-dark">Zobrazit všechny nabídky</a>
      </div>
    <?php else: ?>
      <div class="grid-offers">
        <?php foreach ($offers as $o): ?>
          <a class="card" href="detail.php?slug=<?= urlencode($o['slug']) ?>">
            <div class="card-media">
              <?php if (!empty($o['images'][0])): ?>
                <img src="<?= e($o['images'][0]) ?>" alt="<?= e($o['public_title']) ?>" loading="lazy">
              <?php endif; ?>
              <div class="badge-stack">
                <span class="badge-save">Úspora <?= e(format_czk((int)$o['savings'])) ?></span>
                <?php if ((int)$o['is_featured'] === 1): ?>
                  <span class="badge-top">Doporučené</span>
                <?php endif; ?>
              </div>
              <?php if ($o['status'] === 'checking'): ?>
                <div class="badge-checking">Právě se ověřuje dostupnost</div>
              <?php endif; ?>
            </div>
            <div class="card-body">
              <div class="card-meta"><?= e($o['property_type']) ?> · <?= e($o['region']) ?>, <?= e($o['city']) ?></div>
              <h3 class="card-title"><?= e($o['public_title']) ?></h3>
              <div class="card-dates">
                <?= e(format_date_range_cz($o['date_from'], $o['date_to'])) ?> (<?= e(format_nights_cz((int)$o['nights'])) ?>) · Až <?= (int)$o['capacity'] ?> osob
              </div>
              <div class="card-footer">
                <div>
                  <div class="price-orig"><?= e(format_czk((int)$o['original_price'])) ?></div>
                  <div class="price-now"><?= e(format_czk((int)$o['discount_price'])) ?></div>
                </div>
                <span class="btn <?= $o['status'] === 'checking' ? 'btn-muted' : 'btn-dark' ?>" style="padding:8px 13px;font-size:12px;">
                  <?= $o['status'] === 'checking' ? 'Zapsat náhradníka' : 'Detail a rezervace' ?>
                </span>
              </div>
            </div>
          </a>
        <?php endforeach; ?>
      </div>
    <?php endif; ?>
  </div>
</section>

<section id="jak-to-funguje" class="section" style="background:#fff;border-top:1px solid var(--border);border-bottom:1px solid var(--border);">
  <div class="container">
    <h2 style="margin:0 0 24px;font-size:26px;font-weight:800;">Průběh rezervace</h2>
    <div class="filter-grid">
      <div class="panel"><strong>01. Vyberete termín</strong><p style="font-size:13px;color:var(--muted);">Odešlete rezervaci bez placení předem. Termín se uzamkne k ověření.</p></div>
      <div class="panel"><strong>02. Majitel potvrdí volno</strong><p style="font-size:13px;color:var(--muted);">Jedním kliknutím v e-mailu nebo SMS potvrdí, že je objekt stále volný.</p></div>
      <div class="panel"><strong>03. Zaplatíte 12 % QR kódem</strong><p style="font-size:13px;color:var(--muted);">Po souhlasu majitele uhradíte rezervační poplatek okamžitým QR převodem.</p></div>
      <div class="panel"><strong>04. Získáte plné kontakty</strong><p style="font-size:13px;color:var(--muted);">Po spárování zpřístupníme přesnou adresu, kontakty a elektronický doklad.</p></div>
    </div>
  </div>
</section>

<section id="hlidac" class="section">
  <div class="container">
    <div class="dark-banner">
      <h2 style="margin:0 0 8px;font-size:26px;font-weight:800;">Hlídač volných termínů</h2>
      <p style="margin:0 0 22px;color:#d4d4d8;font-size:14px;">Zadejte své preference a dáme vám vědět hned, jak přibude nový last minute pobyt.</p>

      <?php if ($alertMsg): ?><div class="notice notice-ok"><?= e($alertMsg) ?></div><?php endif; ?>
      <?php if ($alertErr): ?><div class="notice notice-err"><?= e($alertErr) ?></div><?php endif; ?>

      <form method="post" action="index.php#hlidac" class="filter-grid">
        <input type="hidden" name="csrf" value="<?= e(csrf_token()) ?>">
        <input type="hidden" name="form_type" value="alert">
        <div class="field">
          <label style="color:#d4d4d8;">E-mail *</label>
          <input type="email" name="email" required placeholder="jmeno@email.cz">
        </div>
        <div class="field">
          <label style="color:#d4d4d8;">Telefon</label>
          <input type="tel" name="phone" placeholder="+420 777 123 456">
        </div>
        <div class="field">
          <label style="color:#d4d4d8;">Region</label>
          <select name="region">
            <option value="">Jakýkoliv region</option>
            <?php foreach (zain_regions() as $reg): ?>
              <option value="<?= e($reg) ?>"><?= e($reg) ?></option>
            <?php endforeach; ?>
          </select>
        </div>
        <div class="field">
          <label style="color:#d4d4d8;">Typ pobytu</label>
          <select name="mood_tag">
            <option value="">Libovolný</option>
            <?php foreach (zain_mood_tags() as $tag): ?>
              <option value="<?= e($tag) ?>"><?= e($tag) ?></option>
            <?php endforeach; ?>
          </select>
        </div>
        <div class="field" style="display:flex;align-items:flex-end;">
          <button type="submit" class="btn btn-accent" style="width:100%;">Zapnout hlídač</button>
        </div>
      </form>
    </div>
  </div>
</section>

<?php require __DIR__ . '/includes/footer.php'; ?>
