<?php
/**
 * GET /api/ — Root API endpoint
 * Returns setup status and redirect info.
 */
require_once __DIR__ . '/../config/helpers.php';

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    jsonError('Method not allowed', 405);
}

try {
    $db = getDB();
    $stmt = $db->query("SELECT COUNT(*) as cnt FROM User");
    $row = $stmt->fetch();
    $userCount = (int)($row['cnt'] ?? 0);

    echo json_encode([
        'needsSetup' => $userCount === 0,
        'redirect' => $userCount === 0 ? '/setup' : null,
    ]);
} catch (Throwable $e) {
    echo json_encode(['needsSetup' => true]);
}