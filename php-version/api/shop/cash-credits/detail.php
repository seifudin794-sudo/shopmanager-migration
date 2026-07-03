<?php
require_once __DIR__ . '/../../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];
$user = authenticate();
if (!$user) jsonError('Unauthorized', 401);

$db = getDB();

// Extract ID from path
$id = getQueryParam('id');

// ═══════════════════════════════════════════════════
// PUT - Update cash credit
// ═══════════════════════════════════════════════════
if ($method === 'PUT') {
    if (!hasPermission($user, 'edit_cash_credit') && $user['role'] !== 'owner') {
        jsonError('No permission to edit cash credit', 403);
    }

    if (!$id) jsonError('id is required');

    $body = getJsonInput();
    $creditorName = $body['creditorName'] ?? null;
    $creditorPhone = $body['creditorPhone'] ?? null;
    $amount = $body['amount'] ?? null;
    $deadline = $body['deadline'] ?? null;
    $deductFromSales = $body['deductFromSales'] ?? null;
    $cashDisbursements = $body['cashDisbursements'] ?? null;
    $authorizedBy = $body['authorizedBy'] ?? null;
    $authorizedByName = $body['authorizedByName'] ?? null;
    $reason = $body['reason'] ?? null;
    $status = $body['status'] ?? null;

    $stmt = $db->prepare("SELECT * FROM CashCredit WHERE id = ?");
    $stmt->execute([$id]);
    $existing = $stmt->fetch();
    if (!$existing) jsonError('Cash credit not found', 404);

    if (!userHasShopAccess($user, $existing['shopId'])) jsonError('Access denied', 403);

    // Track changes
    $previousValues = [];
    $newValues = [];
    $changes = [];

    $strFields = [
        'creditorName' => [$creditorName, $existing['creditorName']],
        'creditorPhone' => [$creditorPhone, $existing['creditorPhone']],
        'authorizedBy' => [$authorizedBy, $existing['authorizedBy']],
        'authorizedByName' => [$authorizedByName, $existing['authorizedByName']],
        'reason' => [$reason, $existing['reason']],
    ];
    foreach (['creditorName', 'creditorPhone', 'authorizedBy', 'authorizedByName', 'reason'] as $f) {
        if ($strFields[$f][0] !== null && (string)$strFields[$f][0] !== (string)$strFields[$f][1]) {
            $previousValues[$f] = $strFields[$f][1];
            $newValues[$f] = $strFields[$f][0];
            $changes[] = $f;
        }
    }

    // Numeric
    if ($amount !== null && (float)$amount !== (float)$existing['amount']) {
        $previousValues['amount'] = (float)$existing['amount'];
        $newValues['amount'] = (float)$amount;
        $changes[] = 'amount';
    }

    // Deadline
    if ($deadline !== null) {
        $existingDeadline = $existing['deadline'] ? (new DateTime($existing['deadline']))->format('c') : null;
        $newDeadline = $deadline ? (new DateTime($deadline))->format('c') : null;
        if ($existingDeadline !== $newDeadline) {
            $previousValues['deadline'] = $existingDeadline;
            $newValues['deadline'] = $newDeadline;
            $changes[] = 'deadline';
        }
    }

    // deductFromSales
    if ($deductFromSales !== null && (bool)$deductFromSales !== (bool)$existing['deductFromSales']) {
        $previousValues['deductFromSales'] = (bool)$existing['deductFromSales'];
        $newValues['deductFromSales'] = (bool)$deductFromSales;
        $changes[] = 'deductFromSales';
    }

    // Cash disbursements
    if ($cashDisbursements !== null) {
        $existingDisbursements = $existing['cashDisbursements'] ?: '[]';
        $newDisbursements = is_string($cashDisbursements) ? $cashDisbursements : json_encode($cashDisbursements);
        if ($existingDisbursements !== $newDisbursements) {
            $previousValues['cashDisbursements'] = $existingDisbursements;
            $newValues['cashDisbursements'] = $newDisbursements;
            $changes[] = 'cashDisbursements';
        }
    }

    // Status
    if ($status !== null && $status !== $existing['status']) {
        $previousValues['status'] = $existing['status'];
        $newValues['status'] = $status;
        $changes[] = 'status';
    }

    // Build update
    $sets = [];
    $updateParams = [];

    if ($creditorName !== null) { $sets[] = "creditorName = ?"; $updateParams[] = $creditorName; }
    if ($creditorPhone !== null) { $sets[] = "creditorPhone = ?"; $updateParams[] = $creditorPhone; }
    if ($deadline !== null) { $sets[] = "deadline = ?"; $updateParams[] = $deadline ?: null; }
    if ($deductFromSales !== null) { $sets[] = "deductFromSales = ?"; $updateParams[] = $deductFromSales ? 1 : 0; }
    if ($status !== null) { $sets[] = "status = ?"; $updateParams[] = $status; }
    if ($authorizedBy !== null) { $sets[] = "authorizedBy = ?"; $updateParams[] = $authorizedBy; }
    if ($authorizedByName !== null) { $sets[] = "authorizedByName = ?"; $updateParams[] = $authorizedByName; }
    if ($reason !== null) { $sets[] = "reason = ?"; $updateParams[] = $reason; }
    if ($cashDisbursements !== null) { $sets[] = "cashDisbursements = ?"; $updateParams[] = is_string($cashDisbursements) ? $cashDisbursements : json_encode($cashDisbursements); }

    // Recalculate if amount changed
    if ($amount !== null) {
        $sets[] = "amount = ?";
        $updateParams[] = (float)$amount;
        $paidAmount = (float)$existing['amount'] - (float)$existing['balance'];
        $newBalance = (float)$amount - $paidAmount;
        $newStatus = $newBalance <= 0 ? 'paid' : ($paidAmount > 0 ? 'partial' : 'unpaid');
        $sets[] = "balance = ?";
        $updateParams[] = $newBalance;
        $sets[] = "status = ?";
        $updateParams[] = $newStatus;
    }

    if (count($sets) > 0) {
        $sets[] = "updatedAt = NOW()";
        $sql = "UPDATE CashCredit SET " . implode(', ', $sets) . " WHERE id = ?";
        $updateParams[] = $id;
        $db->prepare($sql)->execute($updateParams);
    }

    // Create edit history if changes
    if (count($changes) > 0) {
        $histId = generateId();
        $db->prepare(
            "INSERT INTO CashCreditEditHistory (id, cashCreditId, editedBy, editedByName, previousValues, newValues, changes)
             VALUES (?, ?, ?, ?, ?, ?, ?)"
        )->execute([
            $histId, $id, $user['id'], $user['fullName'] ?: $user['username'],
            json_encode($previousValues), json_encode($newValues), json_encode($changes),
        ]);
    }

    logActivity($db, $existing['shopId'], $user['id'], 'edit_cash_credit',
        "Updated cash credit: {$existing['creditorName']}");

    // Fetch updated record
    $stmt = $db->prepare("SELECT * FROM CashCredit WHERE id = ?");
    $stmt->execute([$id]);
    $c = $stmt->fetch();

    jsonSuccess([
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
    ]);
}

// ═══════════════════════════════════════════════════
// DELETE - Delete cash credit
// ═══════════════════════════════════════════════════
if ($method === 'DELETE') {
    if (!hasPermission($user, 'delete_cash_credit') && $user['role'] !== 'owner') {
        jsonError('No permission to delete cash credit', 403);
    }

    if (!$id) jsonError('id is required');

    $stmt = $db->prepare("SELECT * FROM CashCredit WHERE id = ?");
    $stmt->execute([$id]);
    $existing = $stmt->fetch();
    if (!$existing) jsonError('Cash credit not found', 404);

    if (!userHasShopAccess($user, $existing['shopId'])) jsonError('Access denied', 403);

    // Restore deducted amounts from cash disbursements
    try {
        $parsedDisbursements = json_decode($existing['cashDisbursements'] ?: '[]', true) ?: [];
        foreach ($parsedDisbursements as $disbursement) {
            $actualPaidFrom = ($disbursement['paidFrom'] ?? '') === 'daily_sales'
                ? ($disbursement['dailySalesAccount'] ?? 'cash')
                : ($disbursement['paidFrom'] ?? '');

            if ($actualPaidFrom && $actualPaidFrom !== 'daily_sales') {
                $account = getOrCreateAccountBalance($db, $existing['shopId']);
                $accField = accountField($actualPaidFrom);
                if ($accField) {
                    $currentBal = (float)$account[$accField];
                    updateAccountBalance($db, $existing['shopId'], $accField, $currentBal + (float)$disbursement['amount']);
                    createAccountTransaction($db, [
                        'shopId' => $existing['shopId'],
                        'accountBalanceId' => $account['id'],
                        'type' => 'manual_adjustment',
                        'fromAccount' => '',
                        'toAccount' => $actualPaidFrom,
                        'amount' => (float)$disbursement['amount'],
                        'description' => "Cash credit deleted - refund disbursement: {$existing['creditorName']}",
                        'recordedBy' => $user['id'],
                        'recordedByName' => $user['fullName'] ?: $user['username'],
                    ]);
                }
            }
        }
    } catch (Throwable $err) {
        error_log('Failed to restore disbursement amounts: ' . $err->getMessage());
    }

    // Snapshot for Recovery Bin
    try {
        $eStmt = $db->prepare("SELECT * FROM CashCreditEditHistory WHERE cashCreditId = ?");
        $eStmt->execute([$id]);
        $editHistory = $eStmt->fetchAll();

        $pStmt = $db->prepare("SELECT * FROM CashPayment WHERE cashCreditId = ?");
        $pStmt->execute([$id]);
        $payments = $pStmt->fetchAll();

        $snapshotData = [
            'id' => $existing['id'],
            'shopId' => $existing['shopId'],
            'creditorName' => $existing['creditorName'],
            'creditorPhone' => $existing['creditorPhone'],
            'amount' => (float)$existing['amount'],
            'cashDisbursements' => $existing['cashDisbursements'],
            'authorizedBy' => $existing['authorizedBy'],
            'authorizedByName' => $existing['authorizedByName'],
            'reason' => $existing['reason'],
            'deadline' => $existing['deadline'] ? (new DateTime($existing['deadline']))->format('c') : null,
            'deductFromSales' => (bool)$existing['deductFromSales'],
            'receiptNo' => $existing['receiptNo'],
            'status' => $existing['status'],
            'balance' => (float)$existing['balance'],
            'recordedBy' => $existing['recordedBy'],
            'recordedByName' => $existing['recordedByName'],
            'date' => (new DateTime($existing['date']))->format('c'),
            'updatedAt' => (new DateTime($existing['updatedAt']))->format('c'),
            'editHistory' => array_map(function ($h) {
                return [
                    'id' => $h['id'], 'cashCreditId' => $h['cashCreditId'],
                    'editedBy' => $h['editedBy'], 'editedByName' => $h['editedByName'],
                    'previousValues' => $h['previousValues'], 'newValues' => $h['newValues'],
                    'changes' => $h['changes'], 'date' => (new DateTime($h['date']))->format('c'),
                ];
            }, $editHistory),
            'payments' => array_map(function ($p) {
                return [
                    'id' => $p['id'], 'shopId' => $p['shopId'],
                    'cashCreditId' => $p['cashCreditId'], 'amount' => (float)$p['amount'],
                    'paymentMode' => $p['paymentMode'], 'recordedBy' => $p['recordedBy'],
                    'recordedByName' => $p['recordedByName'], 'date' => (new DateTime($p['date']))->format('c'),
                ];
            }, $payments),
        ];

        snapshotForRecovery($db, $existing['shopId'], 'cash_credit', $id, $snapshotData, $user['id'], $user['fullName'] ?: $user['username']);
    } catch (Throwable $err) {
        error_log('Failed to snapshot cash credit for recovery: ' . $err->getMessage());
    }

    // Delete related records
    $db->prepare("DELETE FROM CashCreditEditHistory WHERE cashCreditId = ?")->execute([$id]);
    $db->prepare("DELETE FROM CashPayment WHERE cashCreditId = ?")->execute([$id]);
    $db->prepare("DELETE FROM CashCredit WHERE id = ?")->execute([$id]);

    logActivity($db, $existing['shopId'], $user['id'], 'delete_cash_credit',
        "Deleted cash credit: {$existing['creditorName']}");

    jsonSuccess(['message' => 'Cash credit deleted']);
}

jsonError('Method not allowed', 405);