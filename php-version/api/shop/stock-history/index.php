<?php
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];
$user = authenticate();

if (!$user) {
    jsonError('Unauthorized', 401);
}

$db = getDB();

try {
    if ($method !== 'GET') {
        jsonError('Method not allowed', 405);
    }

    $stockId = getQueryParam('stockId');
    $shopId = getQueryParam('shopId');
    $dateFrom = getQueryParam('dateFrom');
    $dateTo = getQueryParam('dateTo');

    if (!$shopId && !$stockId) {
        jsonError('shopId or stockId is required');
    }

    // Verify access
    if ($shopId) {
        if (!userHasShopAccess($user, $shopId)) {
            jsonError('Access denied to this shop', 403);
        }
    }

    $where = [];
    $params = [];

    if ($stockId) {
        // Verify stock belongs to user's shop
        $stmt = $db->prepare("SELECT shopId FROM Stock WHERE id = ?");
        $stmt->execute([$stockId]);
        $stockItem = $stmt->fetch();

        if (!$stockItem) {
            jsonError('Stock item not found', 404);
        }

        if (!userHasShopAccess($user, $stockItem['shopId'])) {
            jsonError('Access denied', 403);
        }

        $where[] = 'stockId = ?';
        $params[] = $stockId;
    }

    if ($shopId) {
        $where[] = 'shopId = ?';
        $params[] = $shopId;
    }

    // Pagination
    $page = max(1, (int)(getQueryParam('page') ?: '1'));
    $limit = min(1000, (int)(getQueryParam('limit') ?: '500'));
    $offset = ($page - 1) * $limit;

    if ($dateFrom) {
        $where[] = 'date >= ?';
        $params[] = $dateFrom;
    }
    if ($dateTo) {
        $where[] = 'date <= ?';
        $params[] = $dateTo;
    }

    $whereClause = implode(' AND ', $where);
    $params[] = $limit;
    $params[] = $offset;

    $sql = "SELECT * FROM StockHistory WHERE {$whereClause} ORDER BY date DESC LIMIT ? OFFSET ?";
    $stmt = $db->prepare($sql);
    $stmt->execute($params);
    $history = $stmt->fetchAll();

    $data = array_map(function ($h) {
        return [
            'id' => $h['id'],
            'shopId' => $h['shopId'],
            'stockId' => $h['stockId'],
            'action' => $h['action'],
            'quantity' => (float)$h['quantity'],
            'previousValues' => $h['previousValues'] ?? '',
            'details' => $h['details'],
            'editedBy' => $h['editedBy'] ?? '',
            'editedByName' => $h['editedByName'] ?? '',
            'date' => formatDateFromDB($h['date']),
        ];
    }, $history);

    jsonSuccess($data);

} catch (Throwable $error) {
    error_log('Stock history endpoint error: ' . $error->getMessage());
    jsonError('Internal server error', 500);
}