<?php
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];
$user = authenticate();
if (!$user) jsonError('Unauthorized', 401);

if ($method !== 'POST') jsonError('Method not allowed', 405);

$db = getDB();
$body = getJsonInput();

$shopId = $body['shopId'] ?? '';
$creditSaleId = $body['creditSaleId'] ?? '';
$amount = $body['amount'] ?? null;
$paymentMode = $body['paymentMode'] ?? 'cash';

if (!$shopId || !$creditSaleId || $amount === null) jsonError('Missing required fields');
if (!userHasShopAccess($user, $shopId)) jsonError('Access denied to this shop', 403);

// Fetch credit sale
$stmt = $db->prepare("SELECT * FROM CreditSale WHERE id = ?");
$stmt->execute([$creditSaleId]);
$creditSale = $stmt->fetch();
if (!$creditSale) jsonError('Credit sale not found', 404);
if ($creditSale['shopId'] !== $shopId) jsonError('Credit sale does not belong to this shop', 403);

$paymentAmount = (float)$amount;
if ($paymentAmount <= 0) jsonError('Payment amount must be positive');
if ($paymentAmount > (float)$creditSale['balance']) jsonError('Payment amount exceeds balance');

$mode = $paymentMode ?: 'cash';

// Create payment record
$paymentId = generateId();
$db->prepare(
    "INSERT INTO CreditPayment (id, shopId, creditSaleId, amount, paymentMode, recordedBy, recordedByName)
     VALUES (?, ?, ?, ?, ?, ?, ?)"
)->execute([
    $paymentId, $shopId, $creditSaleId, $paymentAmount, $mode,
    $user['id'], $user['fullName'] ?: $user['username'],
]);

// Update credit sale balance and status
$newBalance = max(0, (float)$creditSale['balance'] - $paymentAmount);
$newStatus = $creditSale['status'];
if ($newBalance <= 0) {
    $newStatus = 'paid';
} elseif ($newBalance < (float)$creditSale['total']) {
    $newStatus = 'partial';
}

$db->prepare("UPDATE CreditSale SET balance = ?, status = ? WHERE id = ?")
    ->execute([$newBalance, $newStatus, $creditSaleId]);

// Update account balance — payment received ADDS to the respective account
$account = getOrCreateAccountBalance($db, $shopId);
$accField = accountField($mode);
$currentBal = (float)$account[$accField];
updateAccountBalance($db, $shopId, $accField, $currentBal + $paymentAmount);

// Create account transaction record
createAccountTransaction($db, [
    'shopId' => $shopId,
    'accountBalanceId' => $account['id'],
    'type' => 'credit_payment',
    'fromAccount' => 'external',
    'toAccount' => $mode,
    'amount' => $paymentAmount,
    'description' => "Item credit payment from {$creditSale['creditorName']} for {$creditSale['itemName']}",
    'referenceId' => $paymentId,
    'recordedBy' => $user['id'],
    'recordedByName' => $user['fullName'] ?: $user['username'],
]);

logActivity($db, $shopId, $user['id'], 'record_credit_payment',
    "Credit payment: {$paymentAmount} from {$creditSale['creditorName']} for {$creditSale['itemName']} via {$mode}");

jsonSuccess([
    'id' => $paymentId,
    'creditSaleId' => $creditSaleId,
    'amount' => $paymentAmount,
    'paymentMode' => $mode,
    'date' => (new DateTime())->format('c'),
    'newBalance' => $newBalance,
    'newStatus' => $newStatus,
], 201);