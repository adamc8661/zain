<?php
declare(strict_types=1);

require_once dirname(__DIR__) . '/functions.php';

if (empty($_SESSION['zain_admin_id'])) {
    header('Location: login.php');
    exit;
}

$pdo = zain_db();
$rows = $pdo->query('SELECT id, email, phone, region, mood_tag, max_price, created_at FROM alerts ORDER BY created_at DESC')->fetchAll();

header('Content-Type: text/csv; charset=utf-8');
header('Content-Disposition: attachment; filename="zain-hlidac-zajemci.csv"');

$out = fopen('php://output', 'w');
fwrite($out, "\xEF\xBB\xBF");
fputcsv($out, ['ID', 'Email', 'Telefon', 'Region', 'Kategorie', 'Max_cena_Kc', 'Vytvoreno'], ';');
foreach ($rows as $r) {
    fputcsv($out, [$r['id'], $r['email'], $r['phone'], $r['region'], $r['mood_tag'], $r['max_price'], $r['created_at']], ';');
}
fclose($out);
