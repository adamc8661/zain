<?php
declare(strict_types=1);

require_once __DIR__ . '/functions.php';

header('Content-Type: application/json; charset=utf-8');
$token = trim((string)($_GET['token'] ?? ''));
if ($token === '') {
    http_response_code(400);
    echo json_encode(['error' => 'Missing token']);
    exit;
}

$pdo = zain_db();
$stmt = $pdo->prepare('SELECT status, paid_at, variable_symbol, payment_expires_at FROM reservations WHERE guest_token = ? LIMIT 1');
$stmt->execute([$token]);
$row = $stmt->fetch();

if (!$row) {
    http_response_code(404);
    echo json_encode(['error' => 'Not found']);
    exit;
}

echo json_encode([
    'status' => $row['status'],
    'paid_at' => $row['paid_at'],
    'variable_symbol' => $row['variable_symbol'],
    'payment_expires_at' => $row['payment_expires_at'],
]);
