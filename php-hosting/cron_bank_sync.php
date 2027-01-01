<?php
declare(strict_types=1);

require_once __DIR__ . '/functions.php';

if (PHP_SAPI !== 'cli') {
    $secret = zain_config()['cron_secret'];
    if ($secret === '' || !hash_equals($secret, (string)($_GET['secret'] ?? ''))) {
        http_response_code(403);
        exit('Forbidden');
    }
}

$logFile = __DIR__ . '/logs/bank_sync.log';
if (!is_dir(dirname($logFile))) {
    mkdir(dirname($logFile), 0750, true);
}

function bank_log(string $logFile, string $message): void
{
    $line = '[' . date('Y-m-d H:i:s') . '] ' . $message . PHP_EOL;
    file_put_contents($logFile, $line, FILE_APPEND | LOCK_EX);
    echo $line;
}

$token = zain_config()['fio_api_token'];
if ($token === '') {
    bank_log($logFile, 'FIO_API_TOKEN není nastaven v config.php. Přeskakuji synchronizaci.');
    exit(0);
}

$url = 'https://fioapi.fio.cz/ib_api/rest/last/' . rawurlencode($token) . '/transactions.json';
$ch = curl_init($url);
curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_TIMEOUT => 15,
    CURLOPT_HTTPHEADER => ['Accept: application/json'],
]);
$raw = curl_exec($ch);
$httpCode = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
$curlErr = curl_error($ch);
curl_close($ch);

if ($raw === false || $httpCode !== 200) {
    bank_log($logFile, "Chyba Fio API: HTTP {$httpCode}, detail: {$curlErr}");
    exit(1);
}

$data = json_decode($raw, true);
$transactions = $data['accountStatement']['transactionList']['transaction'] ?? [];
$pdo = zain_db();

$waiting = $pdo->query("
    SELECT id, variable_symbol, deposit_amount
    FROM reservations
    WHERE status = 'waiting_payment' AND variable_symbol IS NOT NULL
")->fetchAll();

$matched = 0;
foreach ($transactions as $tx) {
    $amount = (float)($tx['column1']['value'] ?? 0);
    $vs = preg_replace('/\D+/', '', (string)($tx['column5']['value'] ?? '')) ?? '';
    $currency = strtoupper((string)($tx['column14']['value'] ?? 'CZK'));

    if ($amount <= 0 || $vs === '' || $currency !== 'CZK') {
        continue;
    }

    foreach ($waiting as $res) {
        if ($res['variable_symbol'] === $vs && abs((float)$res['deposit_amount'] - $amount) <= 0.01) {
            if (mark_reservation_paid($pdo, (int)$res['id'])) {
                $matched++;
                bank_log($logFile, "Spárována platba rezervace #{$res['id']} (VS {$vs}, částka {$amount} CZK).");
            }
        }
    }
}

bank_log($logFile, sprintf('Hotovo: zkontrolováno %d pohybů, spárováno %d plateb.', count($transactions), $matched));
