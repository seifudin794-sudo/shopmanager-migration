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

    $shopId = getQueryParam('shopId');
    $stockPurchaseId = getQueryParam('stockPurchaseId');

    if (!$shopId || !$stockPurchaseId) {
        jsonError('Missing required fields: shopId, stockPurchaseId');
    }

    if (!userHasShopAccess($user, $shopId)) {
        jsonError('Access denied to this shop', 403);
    }

    if (!hasPermission($user, 'add_product') && !hasPermission($user, 'receive_stock') && $user['role'] !== 'owner' && $user['role'] !== 'superadmin') {
        jsonError('No permission to view stock purchase history', 403);
    }

    // Verify the stock purchase belongs to this shop
    $stmt = $db->prepare("SELECT id FROM StockPurchase WHERE id = ? AND shopId = ?");
    $stmt->execute([$stockPurchaseId, $shopId]);
    if (!$stmt->fetch()) {
        jsonError('Stock purchase not found', 404);
    }

    $stmt = $db->prepare("SELECT * FROM StockPurchaseEditHistory WHERE stockPurchaseId = ? ORDER BY date DESC");
    $stmt->execute([$stockPurchaseId]);
    $editHistory = $stmt->fetchAll();

    $data = array_map(function ($e) {
        return [
            'id' => $e['id'],
            'shopId' => $e['shopId'],
            'stockPurchaseId' => $e['stockPurchaseId'],
            'editedBy' => $e['editedBy'],
            'editedByName' => $e['editedByName'],
            'previousValues' => $e['previousValues'],
            'newValues' => $e['newValues'],
            'changes' => $e['changes'],
            'date' => formatDateFromDB($e['date']),
        ];
    }, $editHistory);

    jsonSuccess($data);

} catch (Throwable $error) {
    error_log('Stock purchase history endpoint error: ' . $error->getMessage());
    jsonError('Failed to fetch edit history', 500);
}