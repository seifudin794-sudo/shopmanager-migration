<?php
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];
$user = authenticate();
if (!$user) jsonError('Unauthorized', 401);

if ($method !== 'POST') jsonError('Method not allowed', 405);

$db = getDB();
$body = getJsonInput();

$shopId = $body['shopId'] ?? '';
$supplierId = $body['supplierId'] ?? '';
$amount = $body['amount'] ?? null;
$paymentMode = $body['paymentMode'] ?? 'cash';
$deductFromSales = $body['deductFromSales'] ?? false;

if (!$shopId || !$supplierId || $amount === null) jsonError('Missing required fields');
if (!userHasShopAccess($user, $shopId)) jsonError('Access denied to this shop', 403);

// Fetch supplier
$stmt = $db->prepare("SELECT * FROM Supplier WHERE id = ?");
$stmt->execute([$supplierId]);
$supplier = $stmt->fetch();
if (!$supplier) jsonError('Supplier not found', 404);
if ($supplier['shopId'] !== $shopId) jsonError('Supplier does not belong to this shop', 403);

$paymentAmount = (float)$amount;
if ($paymentAmount <= 0) jsonError('Payment amount must be positive');
if ($paymentAmount > (float)$supplier['balance']) jsonError('Payment amount exceeds balance');

$mode = $paymentMode ?: 'cash';
$shouldDeduct = $deductFromSales ? 1 : 0;

// Create payment record
$paymentId = generateId();
$db->prepare(
    "INSERT INTO SupplierPayment (id, shopId, supplierId, amount, paymentMode, deductFromSales, recordedBy, recordedByName)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
)->execute([
    $paymentId, $shopId, $supplierId, $paymentAmount, $mode, $shouldDeduct,
    $user['id'], $user['fullName'] ?: $user['username'],
]);

// Update supplier balance and amount paid
$newBalance = max(0, (float)$supplier['balance'] - $paymentAmount);
$newAmountPaid = (float)$supplier['amountPaid'] + $paymentAmount;
$db->prepare("UPDATE Supplier SET balance = ?, amountPaid = ? WHERE id = ?")
    ->execute([$newBalance, $newAmountPaid, $supplierId]);

// Update account balance — payment to supplier DEDUCTS from the respective account
$account = getOrCreateAccountBalance($db, $shopId);
$accField = accountField($mode);
$currentBal = (float)$account[$accField];
updateAccountBalance($db, $shopId, $accField, max(0, $currentBal - $paymentAmount));

// Create account transaction record
createAccountTransaction($db, [
    'shopId' => $shopId,
    'accountBalanceId' => $account['id'],
    'type' => 'supplier_payment',
    'fromAccount' => $mode,
    'toAccount' => 'external',
    'amount' => $paymentAmount,
    'description' => "Supplier payment to {$supplier['supplierName']} for {$supplier['itemName']}",
    'referenceId' => $paymentId,
    'recordedBy' => $user['id'],
    'recordedByName' => $user['fullName'] ?: $user['username'],
]);

logActivity($db, $shopId, $user['id'], 'record_supplier_payment',
    "Supplier payment: {$paymentAmount} to {$supplier['supplierName']} for {$supplier['itemName']} via {$mode}");

jsonSuccess([
    'id' => $paymentId,
    'supplierId' => $supplierId,
    'amount' => $paymentAmount,
    'paymentMode' => $mode,
    'deductFromSales' => (bool)$shouldDeduct,
    'date' => (new DateTime())->format('c'),
    'newBalance' => $newBalance,
], 201);