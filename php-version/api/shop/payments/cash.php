<?php
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];
$user = authenticate();
if (!$user) jsonError('Unauthorized', 401);

if ($method !== 'POST') jsonError('Method not allowed', 405);

$db = getDB();
$body = getJsonInput();

$shopId = $body['shopId'] ?? '';
$cashCreditId = $body['cashCreditId'] ?? '';
$amount = $body['amount'] ?? null;
$paymentMode = $body['paymentMode'] ?? 'cash';

if (!$shopId || !$cashCreditId || $amount === null) jsonError('Missing required fields');
if (!userHasShopAccess($user, $shopId)) jsonError('Access denied to this shop', 403);

// Fetch cash credit
$stmt = $db->prepare("SELECT * FROM CashCredit WHERE id = ?");
$stmt->execute([$cashCreditId]);
$cashCredit = $stmt->fetch();
if (!$cashCredit) jsonError('Cash credit not found', 404);
if ($cashCredit['shopId'] !== $shopId) jsonError('Cash credit does not belong to this shop', 403);

$paymentAmount = (float)$amount;
if ($paymentAmount <= 0) jsonError('Payment amount must be positive');
if ($paymentAmount > (float)$cashCredit['balance']) jsonError('Payment amount exceeds balance');

$mode = $paymentMode ?: 'cash';

// Create payment record
$paymentId = generateId();
$db->prepare(
    "INSERT INTO CashPayment (id, shopId, cashCreditId, amount, paymentMode, recordedBy, recordedByName)
     VALUES (?, ?, ?, ?, ?, ?, ?)"
)->execute([
    $paymentId, $shopId, $cashCreditId, $paymentAmount, $mode,
    $user['id'], $user['fullName'] ?: $user['username'],
]);

// Update cash credit balance and status
$newBalance = max(0, (float)$cashCredit['balance'] - $paymentAmount);
$newStatus = $cashCredit['status'];
if ($newBalance <= 0) {
    $newStatus = 'paid';
} elseif ($newBalance < (float)$cashCredit['amount']) {
    $newStatus = 'partial';
}

$db->prepare("UPDATE CashCredit SET balance = ?, status = ? WHERE id = ?")
    ->execute([$newBalance, $newStatus, $cashCreditId]);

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
    'description' => "Cash credit payment from {$cashCredit['creditorName']}",
    'referenceId' => $paymentId,
    'recordedBy' => $user['id'],
    'recordedByName' => $user['fullName'] ?: $user['username'],
]);

logActivity($db, $shopId, $user['id'], 'record_cash_payment',
    "Cash credit payment: {$paymentAmount} from {$cashCredit['creditorName']} via {$mode}");

jsonSuccess([
    'id' => $paymentId,
    'cashCreditId' => $cashCreditId,
    'amount' => $paymentAmount,
    'paymentMode' => $mode,
    'date' => (new DateTime())->format('c'),
    'newBalance' => $newBalance,
    'newStatus' => $newStatus,
], 201);