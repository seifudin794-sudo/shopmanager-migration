<?php
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];
$user = authenticate();
if (!$user) jsonError('Unauthorized', 401);

$db = getDB();

// ═══════════════════════════════════════════════════
// GET - List cash credits
// ═══════════════════════════════════════════════════
if ($method === 'GET') {
    $shopId = getQueryParam('shopId');
    $dateFrom = getQueryParam('dateFrom');
    $dateTo = getQueryParam('dateTo');
    $status = getQueryParam('status');
    $recordedBy = getQueryParam('recordedBy');

    if (!$shopId) jsonError('shopId is required');
    if (!userHasShopAccess($user, $shopId)) jsonError('Access denied to this shop', 403);
    if (!hasPermission($user, 'view_cash_credit_balances') && $user['role'] !== 'owner') {
        jsonError('No permission to view cash credit records', 403);
    }

    $page = max(1, (int)getQueryParam('page', '1'));
    $limit = min(1000, (int)getQueryParam('limit', '500'));
    $offset = ($page - 1) * $limit;

    $where = "WHERE cc.shopId = :shopId";
    $params = ['shopId' => $shopId];

    if ($dateFrom) {
        $where .= " AND cc.date >= :dateFrom";
        $params['dateFrom'] = $dateFrom;
    }
    if ($dateTo) {
        $where .= " AND cc.date <= :dateTo";
        $params['dateTo'] = $dateTo . ' 23:59:59';
    }
    if ($status) {
        $where .= " AND cc.status = :status";
        $params['status'] = $status;
    }
    if ($recordedBy) {
        $where .= " AND cc.recordedBy = :recordedBy";
        $params['recordedBy'] = $recordedBy;
    }

    $sql = "SELECT cc.* FROM CashCredit cc {$where} ORDER BY cc.date DESC LIMIT {$limit} OFFSET {$offset}";
    $stmt = $db->prepare($sql);
    $stmt->execute($params);
    $cashCredits = $stmt->fetchAll();

    $data = [];
    foreach ($cashCredits as $c) {
        // Payments
        $pStmt = $db->prepare("SELECT id, amount, paymentMode, recordedByName, date FROM CashPayment WHERE cashCreditId = ? ORDER BY date DESC");
        $pStmt->execute([$c['id']]);
        $payments = $pStmt->fetchAll();

        // Edit history
        $eStmt = $db->prepare("SELECT id, editedBy, editedByName, previousValues, newValues, changes, date FROM CashCreditEditHistory WHERE cashCreditId = ? ORDER BY date DESC");
        $eStmt->execute([$c['id']]);
        $editHistory = $eStmt->fetchAll();

        $data[] = [
            'id' => $c['id'],
            'shopId' => $c['shopId'],
            'creditorName' => $c['creditorName'],
            'creditorPhone' => $c['creditorPhone'],
            'amount' => (float)$c['amount'],
            'cashDisbursements' => $c['cashDisbursements'] || '[]',
            'authorizedBy' => $c['authorizedBy'],
            'authorizedByName' => $c['authorizedByName'],
            'reason' => $c['reason'],
            'deadline' => $c['deadline'] ? formatDateFromDB($c['deadline']) : null,
            'deductFromSales' => (bool)$c['deductFromSales'],
            'receiptNo' => $c['receiptNo'],
            'status' => $c['status'],
            'balance' => (float)$c['balance'],
            'recordedBy' => $c['recordedBy'],
            'recordedByName' => $c['recordedByName'],
            'date' => formatDateFromDB($c['date']),
            'updatedAt' => formatDateFromDB($c['updatedAt']),
            'payments' => array_map(function ($p) {
                return [
                    'id' => $p['id'],
                    'amount' => (float)$p['amount'],
                    'paymentMode' => $p['paymentMode'],
                    'recordedByName' => $p['recordedByName'],
                    'date' => formatDateFromDB($p['date']),
                ];
            }, $payments),
            'editHistory' => array_map(function ($e) {
                return [
                    'id' => $e['id'],
                    'editedBy' => $e['editedBy'],
                    'editedByName' => $e['editedByName'],
                    'previousValues' => $e['previousValues'],
                    'newValues' => $e['newValues'],
                    'changes' => $e['changes'],
                    'date' => formatDateFromDB($e['date']),
                ];
            }, $editHistory),
        ];
    }

    jsonSuccess($data);
}

// ═══════════════════════════════════════════════════
// POST - Create cash credit
// ═══════════════════════════════════════════════════
if ($method === 'POST') {
    if (!hasPermission($user, 'create_cash_credit') && $user['role'] !== 'owner') {
        jsonError('No permission to create cash credit', 403);
    }

    $body = getJsonInput();
    requireParams($body, ['shopId', 'creditorName', 'amount']);

    $shopId = $body['shopId'];
    $creditorName = $body['creditorName'];
    $creditorPhone = $body['creditorPhone'] ?? '';
    $amount = (float)$body['amount'];
    $deadline = $body['deadline'] ?? null;
    $deductFromSales = $body['deductFromSales'] ?? false;
    $cashDisbursements = $body['cashDisbursements'] ?? [];
    $authorizedBy = $body['authorizedBy'] ?? '';
    $authorizedByName = $body['authorizedByName'] ?? '';
    $reason = $body['reason'] ?? '';

    if (!userHasShopAccess($user, $shopId)) jsonError('Access denied to this shop', 403);

    // Generate receipt number
    $ts = strtoupper(base_convert((string)time(), 10, 36));
    $rand = strtoupper(substr(bin2hex(random_bytes(2)), 0, 3));
    $receiptNo = "CC-{$ts}-{$rand}";

    // Parse cash disbursements
    $parsedDisbursements = is_array($cashDisbursements) ? $cashDisbursements : [];
    $disbursementsJson = json_encode($parsedDisbursements);

    // Deduct from accounts for each disbursement
    foreach ($parsedDisbursements as $disbursement) {
        $actualPaidFrom = ($disbursement['paidFrom'] ?? '') === 'daily_sales'
            ? ($disbursement['dailySalesAccount'] ?? 'cash')
            : ($disbursement['paidFrom'] ?? '');

        if ($actualPaidFrom && $actualPaidFrom !== 'daily_sales') {
            try {
                $account = getOrCreateAccountBalance($db, $shopId);
                $accField = accountField($actualPaidFrom);
                if ($accField) {
                    $currentBal = (float)$account[$accField];
                    if ($currentBal >= (float)$disbursement['amount']) {
                        updateAccountBalance($db, $shopId, $accField, $currentBal - (float)$disbursement['amount']);
                        createAccountTransaction($db, [
                            'shopId' => $shopId,
                            'accountBalanceId' => $account['id'],
                            'type' => 'expense_payment',
                            'fromAccount' => $actualPaidFrom,
                            'toAccount' => '',
                            'amount' => (float)$disbursement['amount'],
                            'description' => "Cash credit disbursement: {$creditorName}",
                            'recordedBy' => $user['id'],
                            'recordedByName' => $user['fullName'] ?: $user['username'],
                        ]);
                    }
                }
            } catch (Throwable $err) {
                error_log('Failed to deduct disbursement from account: ' . $err->getMessage());
            }
        }
    }

    $id = generateId();
    $stmt = $db->prepare(
        "INSERT INTO CashCredit (id, shopId, creditorName, creditorPhone, amount, cashDisbursements, authorizedBy, authorizedByName, reason, deadline, deductFromSales, receiptNo, balance, status, recordedBy, recordedByName)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    );
    $stmt->execute([
        $id, $shopId, $creditorName, $creditorPhone, $amount, $disbursementsJson,
        $authorizedBy, $authorizedByName, $reason, $deadline ?: null,
        $deductFromSales ? 1 : 0, $receiptNo, $amount, 'unpaid',
        $user['id'], $user['fullName'] ?: $user['username'],
    ]);

    logActivity($db, $shopId, $user['id'], 'create_cash_credit',
        "Cash credit created: {$amount} for {$creditorName} - Receipt: {$receiptNo}");

    jsonSuccess([
        'id' => $id,
        'shopId' => $shopId,
        'creditorName' => $creditorName,
        'creditorPhone' => $creditorPhone,
        'amount' => $amount,
        'cashDisbursements' => $disbursementsJson,
        'authorizedBy' => $authorizedBy,
        'authorizedByName' => $authorizedByName,
        'reason' => $reason,
        'deadline' => $deadline ? (new DateTime($deadline))->format('c') : null,
        'deductFromSales' => $deductFromSales,
        'receiptNo' => $receiptNo,
        'status' => 'unpaid',
        'balance' => $amount,
        'recordedBy' => $user['id'],
        'recordedByName' => $user['fullName'] ?: $user['username'],
        'date' => (new DateTime())->format('c'),
    ], 201);
}

jsonError('Method not allowed', 405);