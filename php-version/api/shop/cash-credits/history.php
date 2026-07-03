<?php
require_once __DIR__ . '/../../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];
$user = authenticate();
if (!$user) jsonError('Unauthorized', 401);

if ($method !== 'GET') jsonError('Method not allowed', 405);

$db = getDB();

$cashCreditId = getQueryParam('cashCreditId');
$shopId = getQueryParam('shopId');

if (!$cashCreditId || !$shopId) jsonError('Missing required fields: cashCreditId, shopId');

if (!userHasShopAccess($user, $shopId)) jsonError('Access denied to this shop', 403);

if (!hasPermission($user, 'view_cash_credit_balances') && $user['role'] !== 'owner') {
    jsonError('No permission to view cash credit edit history', 403);
}

// Verify cash credit belongs to shop
$stmt = $db->prepare("SELECT id FROM CashCredit WHERE id = ? AND shopId = ? LIMIT 1");
$stmt->execute([$cashCreditId, $shopId]);
if (!$stmt->fetch()) jsonError('Cash credit not found', 404);

// Fetch edit history
$stmt = $db->prepare("SELECT * FROM CashCreditEditHistory WHERE cashCreditId = ? ORDER BY date DESC");
$stmt->execute([$cashCreditId]);
$editHistory = $stmt->fetchAll();

jsonSuccess(array_map(function ($e) {
    return [
        'id' => $e['id'],
        'cashCreditId' => $e['cashCreditId'],
        'editedBy' => $e['editedBy'],
        'editedByName' => $e['editedByName'],
        'previousValues' => $e['previousValues'],
        'newValues' => $e['newValues'],
        'changes' => $e['changes'],
        'date' => formatDateFromDB($e['date']),
    ];
}, $editHistory));