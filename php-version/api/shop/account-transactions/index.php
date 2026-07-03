<?php
/**
 * GET /api/shop/account-transactions — List account transactions for a shop
 *     ?shopId=xxx&fromDate=xxx&toDate=xxx&page=1&limit=500
 */
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];

if ($method !== 'GET') jsonError('Method not allowed', 405);

$user = authenticate();
if (!$user) jsonError('Unauthorized', 401);

$shopId = getQueryParam('shopId');
if (!$shopId) jsonError('shopId required');

try {
    $db = getDB();

    $fromDate = getQueryParam('fromDate');
    $toDate   = getQueryParam('toDate');
    $page     = max(1, (int)(getQueryParam('page') ?? '1'));
    $limit    = min(1000, (int)(getQueryParam('limit') ?? '500'));
    $offset   = ($page - 1) * $limit;

    $sql = "SELECT * FROM AccountTransaction WHERE shopId = ?";
    $params = [$shopId];

    if ($fromDate || $toDate) {
        if ($fromDate) {
            $sql .= " AND date >= ?";
            $params[] = $fromDate;
        }
        if ($toDate) {
            $sql .= " AND date <= ?";
            $params[] = $toDate . ' 23:59:59';
        }
    }

    $sql .= " ORDER BY date DESC LIMIT ? OFFSET ?";
    $params[] = $limit;
    $params[] = $offset;

    $stmt = $db->prepare($sql);
    $stmt->execute($params);
    $transactions = $stmt->fetchAll();

    // Format dates
    foreach ($transactions as &$tx) {
        $tx['date'] = formatDateFromDB($tx['date']);
    }
    unset($tx);

    jsonSuccess($transactions);
} catch (Throwable $e) {
    error_log('Account transactions GET error: ' . $e->getMessage());
    jsonError('Failed to fetch transactions', 500);
}