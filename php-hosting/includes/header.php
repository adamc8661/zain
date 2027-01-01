<?php
declare(strict_types=1);
$pageTitle = $pageTitle ?? 'zain.cz | Last minute úniky z města';
?>
<!doctype html>
<html lang="cs">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title><?= e($pageTitle) ?></title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Open+Sans:wght@400;600;700;800&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="assets/css/style.css">
</head>
<body>
<header class="site-header no-print">
  <div class="container header-inner">
    <a href="index.php">
      <div class="brand-title">zain<span>.cz</span></div>
      <div class="brand-sub">Last minute úniky z města</div>
    </a>
    <nav class="nav-links">
      <a href="index.php">Volné termíny</a>
      <a href="index.php#hlidac">Hlídač</a>
      <a href="index.php#jak-to-funguje">Průběh rezervace</a>
      <a href="pridat-termin.php" class="btn btn-dark">Přidat termín zdarma</a>
    </nav>
  </div>
</header>
