<?php
require_once __DIR__ . '/../../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];
$user = authenticate();
if (!$user) jsonError('Unauthorized', 401);

if ($method !== 'GET') jsonError('Method not allowed', 405);

$db = getDB();

$creditSaleId = getQueryParam('creditSaleId');
$shopId = getQueryParam('shopId');

if (!$creditSaleId || !$shopId) jsonError('Missing required fields: creditSaleId, shopId');

if (!userHasShopAccess($user, $shopId)) jsonError('Access denied to this shop', 403);

if (!hasPermission($user, 'view_item_credit_balances') && $user['role'] !== 'owner') {
    jsonError('No permission to view credit sale edit history', 403);
}

// Verify credit sale belongs to shop
$stmt = $db->prepare("SELECT id FROM CreditSale WHERE id = ? AND shopId = ? LIMIT 1");
$stmt->execute([$creditSaleId, $shopId]);
if (!$stmt->fetch()) jsonError('Credit sale not found', 404);

// Fetch edit history
$stmt = $db->prepare("SELECT * FROM CreditSaleEditHistory WHERE creditSaleId = ? ORDER BY date DESC");
$stmt->execute([$creditSaleId]);
$editHistory = $stmt->fetchAll();

jsonSuccess(array_map(function ($e) {
    return [
        'id' => $e['id'],
        'creditSaleId' => $e['creditSaleId'],
        'editedBy' => $e['editedBy'],
        'editedByName' => $e['editedByName'],
        'previousValues' => $e['previousValues'],
        'newValues' => $e['newValues'],
        'changes' => $e['changes'],
        'date' => formatDateFromDB($e['date']),
    ];
}, $editHistory));