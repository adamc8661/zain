<?php
declare(strict_types=1);

require_once dirname(__DIR__) . '/functions.php';

$pdo = zain_db();
$adminCount = (int)$pdo->query('SELECT COUNT(*) FROM admins')->fetchColumn();
$needsSetup = $adminCount === 0;
$err = '';

if (!empty($_SESSION['zain_admin_id'])) {
    header('Location: index.php');
    exit;
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    if (!verify_csrf($_POST['csrf'] ?? null)) {
        $err = 'Neplatný bezpečnostní token.';
    } else {
        $user = trim((string)($_POST['username'] ?? ''));
        $pass = (string)($_POST['password'] ?? '');

        if ($needsSetup) {
            if (strlen($user) < 3 || strlen($pass) < 8) {
                $err = 'Jméno musí mít alespoň 3 znaky a heslo minimálně 8 znaků.';
            } else {
                $hash = password_hash($pass, PASSWORD_DEFAULT);
                $pdo->prepare('INSERT INTO admins (username, password_hash) VALUES (?, ?)')->execute([$user, $hash]);
                session_regenerate_id(true);
                $_SESSION['zain_admin_id'] = (int)$pdo->lastInsertId();
                $_SESSION['zain_admin_user'] = $user;
                header('Location: index.php');
                exit;
            }
        } else {
            $stmt = $pdo->prepare('SELECT id, username, password_hash FROM admins WHERE username = ? LIMIT 1');
            $stmt->execute([$user]);
            $row = $stmt->fetch();
            if ($row && password_verify($pass, $row['password_hash'])) {
                session_regenerate_id(true);
                $_SESSION['zain_admin_id'] = (int)$row['id'];
                $_SESSION['zain_admin_user'] = $row['username'];
                header('Location: index.php');
                exit;
            }
            $err = 'Neplatné uživatelské jméno nebo heslo.';
        }
    }
}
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
<main class="container section" style="max-width:460px;">
  <div class="panel">
    <div class="kicker">Administrace zain.cz</div>
    <h1 style="margin:6px 0 8px;font-size:24px;font-weight:800;">
      <?= $needsSetup ? 'První nastavení administrátora' : 'Přihlášení do administrace' ?>
    </h1>
    <p style="font-size:13px;color:var(--muted);margin-bottom:20px;">
      <?= $needsSetup ? 'Vytvořte první správcovský účet. Heslo se uloží jako bezpečný hash (password_hash).' : 'Zadejte přihlašovací údaje pro správu nabídek, rezervací a Hlídače.' ?>
    </p>
    <?php if ($err): ?><div class="notice notice-err"><?= e($err) ?></div><?php endif; ?>
    <form method="post" style="display:flex;flex-direction:column;gap:14px;">
      <input type="hidden" name="csrf" value="<?= e(csrf_token()) ?>">
      <div class="field"><label>Uživatelské jméno</label><input type="text" name="username" value="admin" required></div>
      <div class="field"><label>Heslo</label><input type="password" name="password" required minlength="<?= $needsSetup ? '8' : '1' ?>"></div>
      <button type="submit" class="btn btn-dark" style="width:100%;"><?= $needsSetup ? 'Vytvořit účet' : 'Přihlásit se' ?></button>
    </form>
  </div>
</main>
</body>
</html>
