<?php
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];
$user = authenticate();
if (!$user) jsonError('Unauthorized', 401);

if ($method !== 'POST') jsonError('Method not allowed', 405);

$db = getDB();
$body = getJsonInput();

$shopId = $body['shopId'] ?? '';
$stockPurchaseId = $body['stockPurchaseId'] ?? '';
$paymentType = $body['paymentType'] ?? '';
$amount = $body['amount'] ?? null;
$paymentMode = $body['paymentMode'] ?? 'cash';

// paymentType: "items" or "shipping"
if (!$shopId || !$stockPurchaseId || !$paymentType || $amount === null) {
    jsonError('Missing required fields: shopId, stockPurchaseId, paymentType, amount');
}
if (!in_array($paymentType, ['items', 'shipping'])) {
    jsonError('paymentType must be "items" or "shipping"');
}
if (!userHasShopAccess($user, $shopId)) jsonError('Access denied to this shop', 403);

// Fetch stock purchase
$stmt = $db->prepare("SELECT * FROM StockPurchase WHERE id = ?");
$stmt->execute([$stockPurchaseId]);
$purchase = $stmt->fetch();
if (!$purchase) jsonError('Stock purchase not found', 404);
if ($purchase['shopId'] !== $shopId) jsonError('Stock purchase does not belong to this shop', 403);

$paymentAmount = (float)$amount;
if ($paymentAmount <= 0) jsonError('Payment amount must be positive');

$mode = $paymentMode ?: 'cash';

if ($paymentType === 'items') {
    $itemsBalance = (float)$purchase['itemsBalance'];
    if ($paymentAmount > $itemsBalance) {
        jsonError("Payment amount exceeds items balance of {$itemsBalance}");
    }

    // Create payment record
    $paymentId = generateId();
    $db->prepare(
        "INSERT INTO StockPurchasePayment (id, shopId, stockPurchaseId, paymentType, amount, paymentMode, recordedBy, recordedByName)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
    )->execute([
        $paymentId, $shopId, $stockPurchaseId, 'items', $paymentAmount, $mode,
        $user['id'], $user['fullName'] ?: $user['username'],
    ]);

    // Update stock purchase items balance
    $newItemsPaid = (float)$purchase['itemsAmountPaid'] + $paymentAmount;
    $newItemsBalance = max(0, (float)$purchase['itemsTotalAmount'] - $newItemsPaid);
    $newItemsStatus = 'unpaid';
    if ($newItemsBalance <= 0) $newItemsStatus = 'paid';
    elseif ($newItemsPaid > 0) $newItemsStatus = 'partial';

    $db->prepare("UPDATE StockPurchase SET itemsAmountPaid = ?, itemsBalance = ?, itemsPaymentStatus = ? WHERE id = ?")
        ->execute([$newItemsPaid, $newItemsBalance, $newItemsStatus, $stockPurchaseId]);

    // Deduct from account — supplier payment DEDUCTS
    $account = getOrCreateAccountBalance($db, $shopId);
    $accField = accountField($mode);
    $currentBal = (float)$account[$accField];
    updateAccountBalance($db, $shopId, $accField, max(0, $currentBal - $paymentAmount));

    createAccountTransaction($db, [
        'shopId' => $shopId,
        'accountBalanceId' => $account['id'],
        'type' => 'supplier_payment',
        'fromAccount' => $mode,
        'toAccount' => 'external',
        'amount' => $paymentAmount,
        'description' => "Supplier items payment for {$purchase['supplierName']}",
        'referenceId' => $paymentId,
        'recordedBy' => $user['id'],
        'recordedByName' => $user['fullName'] ?: $user['username'],
    ]);

    logActivity($db, $shopId, $user['id'], 'record_stock_purchase_items_payment',
        "Stock purchase items payment: {$paymentAmount} to {$purchase['supplierName']} via {$mode}");

    jsonSuccess([
        'id' => $paymentId,
        'stockPurchaseId' => $stockPurchaseId,
        'paymentType' => 'items',
        'amount' => $paymentAmount,
        'paymentMode' => $mode,
        'date' => (new DateTime())->format('c'),
        'newBalance' => $newItemsBalance,
        'newStatus' => $newItemsStatus,
    ], 201);

} else {
    // Shipping payment
    $shippingBalance = (float)$purchase['shippingCostBalance'];
    if ($paymentAmount > $shippingBalance) {
        jsonError("Payment amount exceeds shipping balance of {$shippingBalance}");
    }

    $paymentId = generateId();
    $db->prepare(
        "INSERT INTO StockPurchasePayment (id, shopId, stockPurchaseId, paymentType, amount, paymentMode, recordedBy, recordedByName)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
    )->execute([
        $paymentId, $shopId, $stockPurchaseId, 'shipping', $paymentAmount, $mode,
        $user['id'], $user['fullName'] ?: $user['username'],
    ]);

    $newShippingPaid = (float)$purchase['shippingCostAmountPaid'] + $paymentAmount;
    $newShippingBalance = max(0, (float)$purchase['shippingCostAmount'] - $newShippingPaid);
    $newShippingStatus = 'unpaid';
    if ($newShippingBalance <= 0) $newShippingStatus = 'paid';
    elseif ($newShippingPaid > 0) $newShippingStatus = 'partial';

    $db->prepare("UPDATE StockPurchase SET shippingCostAmountPaid = ?, shippingCostBalance = ?, shippingPaymentStatus = ? WHERE id = ?")
        ->execute([$newShippingPaid, $newShippingBalance, $newShippingStatus, $stockPurchaseId]);

    // Deduct from account
    $account = getOrCreateAccountBalance($db, $shopId);
    $accField = accountField($mode);
    $currentBal = (float)$account[$accField];
    updateAccountBalance($db, $shopId, $accField, max(0, $currentBal - $paymentAmount));

    $descName = $purchase['shippingCostName'] ?: $purchase['supplierName'];
    createAccountTransaction($db, [
        'shopId' => $shopId,
        'accountBalanceId' => $account['id'],
        'type' => 'supplier_payment',
        'fromAccount' => $mode,
        'toAccount' => 'external',
        'amount' => $paymentAmount,
        'description' => "Supplier shipping payment for {$descName}",
        'referenceId' => $paymentId,
        'recordedBy' => $user['id'],
        'recordedByName' => $user['fullName'] ?: $user['username'],
    ]);

    logActivity($db, $shopId, $user['id'], 'record_stock_purchase_shipping_payment',
        "Stock purchase shipping payment: {$paymentAmount} for {$descName} via {$mode}");

    jsonSuccess([
        'id' => $paymentId,
        'stockPurchaseId' => $stockPurchaseId,
        'paymentType' => 'shipping',
        'amount' => $paymentAmount,
        'paymentMode' => $mode,
        'date' => (new DateTime())->format('c'),
        'newBalance' => $newShippingBalance,
        'newStatus' => $newShippingStatus,
    ], 201);
}