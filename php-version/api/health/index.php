<?php
/**
 * GET /api/health — Simple database connectivity check.
 */
require_once __DIR__ . '/../../config/helpers.php';

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    jsonError('Method not allowed', 405);
}

try {
    $db = getDB();
    $stmt = $db->query("SELECT COUNT(*) AS cnt FROM User");
    $userCount = (int) $stmt->fetchColumn();

    // Return raw JSON to match TS shape: { status, database, userCount, provider }
    echo json_encode([
        'status'    => 'ok',
        'database'  => 'connected',
        'userCount' => $userCount,
        'provider'  => 'mysql',
    ]);
    exit;
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode([
        'status'   => 'error',
        'database' => 'disconnected',
        'error'    => $e->getMessage(),
    ]);
    exit;
}