<?php
/**
 * GET  /api/shop/accounts-balances — Get or create account balances for a shop
 * POST /api/shop/accounts-balances — Transfer between accounts or manual adjustment
 */
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];

// ────────────────────────────────────────────────────────────────────────────
// GET — Fetch account balance (auto-create with 0s if missing)
// ────────────────────────────────────────────────────────────────────────────
if ($method === 'GET') {
    $user = authenticate();
    if (!$user) jsonError('Unauthorized', 401);

    $shopId = getQueryParam('shopId');
    if (!$shopId) jsonError('shopId required');

    if (!userHasShopAccess($user, $shopId)) jsonError('Forbidden', 403);

    try {
        $account = getOrCreateAccountBalance(getDB(), $shopId);
        jsonSuccess($account);
    } catch (Throwable $e) {
        error_log('Account balance GET error: ' . $e->getMessage());
        jsonError('Failed to fetch account balance', 500);
    }
    exit;
}

// ────────────────────────────────────────────────────────────────────────────
// POST — Transfer between accounts or manual adjustment (add/withdraw)
// ────────────────────────────────────────────────────────────────────────────
if ($method === 'POST') {
    $user = authenticate();
    if (!$user) jsonError('Unauthorized', 401);

    // Permission check
    if (!hasPermission($user, 'account_settings') && $user['role'] !== 'owner' && $user['role'] !== 'superadmin') {
        jsonError('Permission denied: account settings required', 403);
    }

    $input = getJsonInput();
    $shopId = $input['shopId'] ?? '';
    $type   = $input['type'] ?? '';
    $amount = (float) ($input['amount'] ?? 0);

    if (!$shopId || !$type || $amount <= 0) {
        jsonError('Missing required fields');
    }
    if (!is_numeric($input['amount'] ?? '') || !is_finite($amount)) {
        jsonError('Invalid amount');
    }

    if (!userHasShopAccess($user, $shopId)) jsonError('Forbidden', 403);

    try {
        $db = getDB();
        $account = getOrCreateAccountBalance($db, $shopId);
        $accountBalId = $account['id'];

        $fromAccount   = $input['fromAccount'] ?? '';
        $toAccount     = $input['toAccount'] ?? '';
        $description   = $input['description'] ?? '';

        if ($type === 'transfer') {
            if (!$fromAccount || !$toAccount || $fromAccount === $toAccount) {
                jsonError('Invalid transfer accounts');
            }

            $fromField = accountField($fromAccount);
            $toField   = accountField($toAccount);
            $fromBalance = (float) $account[$fromField];

            if ($fromBalance < $amount) {
                jsonError("Insufficient {$fromAccount} balance");
            }

            $toBalance = (float) $account[$toField];

            $stmt = $db->prepare(
                "UPDATE AccountBalance SET {$fromField} = ?, {$toField} = ?, updatedAt = NOW()
                 WHERE shopId = ?"
            );
            $stmt->execute([
                $fromBalance - $amount,
                $toBalance + $amount,
                $shopId,
            ]);

            $txDesc = $description ?: "Transfer KSh {$amount} from {$fromAccount} to {$toAccount}";
            createAccountTransaction($db, [
                'shopId'           => $shopId,
                'accountBalanceId' => $accountBalId,
                'type'             => 'transfer',
                'fromAccount'      => $fromAccount,
                'toAccount'        => $toAccount,
                'amount'           => $amount,
                'description'      => $txDesc,
                'recordedBy'       => $user['id'],
                'recordedByName'   => $user['fullName'] ?: $user['username'],
            ]);

        } elseif ($type === 'manual_adjustment' || $type === 'cash_added' || $type === 'cash_withdrawn') {
            $targetAccount = $input['account'] ?? '';
            $action        = $input['action'] ?? '';

            if (!$targetAccount || !$action) {
                jsonError('Account and action required');
            }

            $field = accountField($targetAccount);
            $currentBalance = (float) $account[$field];
            $newBalance = $action === 'add' ? $currentBalance + $amount : $currentBalance - $amount;
            $newBalance = max(0, $newBalance);

            updateAccountBalance($db, $shopId, $field, $newBalance);

            $txType = $type;
            $labelMap = [
                'cash_added'        => 'Cash Added',
                'cash_withdrawn'    => 'Cash Withdrawn',
                'manual_adjustment' => $action === 'add' ? 'Added' : 'Deducted',
            ];
            $actionLabel = $labelMap[$txType] ?? ($action === 'add' ? 'Added' : 'Deducted');

            $txDesc = $description ?: "{$actionLabel} {$amount} " . ($action === 'add' ? 'to' : 'from') . " {$targetAccount}";
            $txFrom = $action === 'add' ? 'external' : $targetAccount;
            $txTo   = $action === 'add' ? $targetAccount : 'external';

            createAccountTransaction($db, [
                'shopId'           => $shopId,
                'accountBalanceId' => $accountBalId,
                'type'             => $txType,
                'fromAccount'      => $txFrom,
                'toAccount'        => $txTo,
                'amount'           => $amount,
                'description'      => $txDesc,
                'recordedBy'       => $user['id'],
                'recordedByName'   => $user['fullName'] ?: $user['username'],
            ]);
        }

        // Fetch updated account
        $account = getOrCreateAccountBalance($db, $shopId);

        jsonSuccess($account);
    } catch (Throwable $e) {
        error_log('Account balance POST error: ' . $e->getMessage());
        jsonError('Failed to update account balance', 500);
    }
    exit;
}

jsonError('Method not allowed', 405);