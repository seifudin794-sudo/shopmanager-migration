<?php
require_once __DIR__ . '/../../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];
$user = authenticate();
if (!$user) jsonError('Unauthorized', 401);

$db = getDB();

// Extract ID from path: /api/shop/credit/detail.php?id=xxx
$id = getQueryParam('id');
$shopId = getQueryParam('shopId');

// ═══════════════════════════════════════════════════
// GET - Fetch single credit sale
// ═══════════════════════════════════════════════════
if ($method === 'GET') {
    if (!$id) jsonError('id is required');

    $stmt = $db->prepare("SELECT * FROM CreditSale WHERE id = ?");
    $stmt->execute([$id]);
    $c = $stmt->fetch();
    if (!$c) jsonError('Credit sale not found', 404);

    if (!userHasShopAccess($user, $c['shopId'])) jsonError('Access denied', 403);

    // Fetch payments
    $pStmt = $db->prepare("SELECT id, amount, paymentMode, recordedByName, date FROM CreditPayment WHERE creditSaleId = ? ORDER BY date DESC");
    $pStmt->execute([$id]);
    $payments = $pStmt->fetchAll();

    // Fetch edit history
    $eStmt = $db->prepare("SELECT id, editedBy, editedByName, previousValues, newValues, changes, date FROM CreditSaleEditHistory WHERE creditSaleId = ? ORDER BY date DESC");
    $eStmt->execute([$id]);
    $editHistory = $eStmt->fetchAll();

    jsonSuccess([
        'id' => $c['id'],
        'shopId' => $c['shopId'],
        'creditorName' => $c['creditorName'],
        'creditorPhone' => $c['creditorPhone'],
        'itemSource' => $c['itemSource'],
        'stockId' => $c['stockId'],
        'itemName' => $c['itemName'],
        'quantity' => (float)$c['quantity'],
        'total' => (float)$c['total'],
        'eachUnit' => (float)$c['eachUnit'],
        'extraCharges' => $c['extraCharges'] || '[]',
        'deposit' => (float)($c['deposit'] ?? 0),
        'depositPaymentMode' => $c['depositPaymentMode'] ?? 'cash',
        'deadline' => $c['deadline'] ? formatDateFromDB($c['deadline']) : null,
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
    ]);
}

// ═══════════════════════════════════════════════════
// PUT - Update credit sale
// ═══════════════════════════════════════════════════
if ($method === 'PUT') {
    if (!hasPermission($user, 'edit_item_credit') && $user['role'] !== 'owner') {
        jsonError('No permission to edit item credit', 403);
    }

    if (!$id) jsonError('id is required');

    $body = getJsonInput();
    $creditorName = $body['creditorName'] ?? null;
    $creditorPhone = $body['creditorPhone'] ?? null;
    $itemSource = $body['itemSource'] ?? null;
    $stockId = $body['stockId'] ?? null;
    $itemName = $body['itemName'] ?? null;
    $quantity = $body['quantity'] ?? null;
    $total = $body['total'] ?? null;
    $eachUnit = $body['eachUnit'] ?? null;
    $deadline = $body['deadline'] ?? null;
    $status = $body['status'] ?? null;
    $extraCharges = $body['extraCharges'] ?? null;
    $depositPaymentMode = $body['depositPaymentMode'] ?? null;

    $stmt = $db->prepare("SELECT * FROM CreditSale WHERE id = ?");
    $stmt->execute([$id]);
    $existing = $stmt->fetch();
    if (!$existing) jsonError('Credit sale not found', 404);

    if (!userHasShopAccess($user, $existing['shopId'])) jsonError('Access denied', 403);

    // Track changes for edit history
    $previousValues = [];
    $newValues = [];
    $changes = [];

    $fields = [
        'creditorName' => [$creditorName, $existing['creditorName']],
        'creditorPhone' => [$creditorPhone, $existing['creditorPhone']],
        'itemSource' => [$itemSource, $existing['itemSource']],
        'stockId' => [$stockId, $existing['stockId']],
        'itemName' => [$itemName, $existing['itemName']],
        'depositPaymentMode' => [$depositPaymentMode, $existing['depositPaymentMode'] ?? 'cash'],
    ];

    foreach (['creditorName', 'creditorPhone', 'itemSource', 'stockId', 'itemName', 'depositPaymentMode'] as $f) {
        if ($fields[$f][0] !== null && (string)$fields[$f][0] !== (string)$fields[$f][1]) {
            $previousValues[$f] = $fields[$f][1];
            $newValues[$f] = $fields[$f][0];
            $changes[] = $f;
        }
    }

    // Numeric fields
    $numFields = [
        'quantity' => [$quantity, $existing['quantity']],
        'total' => [$total, $existing['total']],
        'eachUnit' => [$eachUnit, $existing['eachUnit']],
    ];
    foreach (['quantity', 'total', 'eachUnit'] as $f) {
        if ($numFields[$f][0] !== null && (float)$numFields[$f][0] !== (float)$numFields[$f][1]) {
            $previousValues[$f] = (float)$numFields[$f][1];
            $newValues[$f] = (float)$numFields[$f][0];
            $changes[] = $f;
        }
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

    // Status
    if ($status !== null && $status !== $existing['status']) {
        $previousValues['status'] = $existing['status'];
        $newValues['status'] = $status;
        $changes[] = 'status';
    }

    // Extra charges
    if ($extraCharges !== null) {
        $existingExtra = $existing['extraCharges'] ?: '[]';
        $newExtra = is_string($extraCharges) ? $extraCharges : json_encode($extraCharges);
        if ($existingExtra !== $newExtra) {
            $previousValues['extraCharges'] = $existingExtra;
            $newValues['extraCharges'] = $newExtra;
            $changes[] = 'extraCharges';
        }
    }

    // If quantity changed and stockId exists, adjust stock
    if ($quantity !== null && !empty($existing['stockId'])) {
        $qtyDiff = (float)$existing['quantity'] - (float)$quantity;
        if ($qtyDiff != 0) {
            $sStmt = $db->prepare("SELECT id, quantity FROM Stock WHERE id = ? AND shopId = ? LIMIT 1");
            $sStmt->execute([$existing['stockId'], $existing['shopId']]);
            $stockItem = $sStmt->fetch();
            if ($stockItem) {
                $newQty = max(0, (float)$stockItem['quantity'] + $qtyDiff);
                $db->prepare("UPDATE Stock SET quantity = ? WHERE id = ?")->execute([$newQty, $existing['stockId']]);
            }
        }
    }

    // Build update
    $sets = [];
    $updateParams = [];

    if ($creditorName !== null) { $sets[] = "creditorName = ?"; $updateParams[] = $creditorName; }
    if ($creditorPhone !== null) { $sets[] = "creditorPhone = ?"; $updateParams[] = $creditorPhone; }
    if ($itemSource !== null) { $sets[] = "itemSource = ?"; $updateParams[] = $itemSource; }
    if ($stockId !== null) { $sets[] = "stockId = ?"; $updateParams[] = $stockId; }
    if ($itemName !== null) { $sets[] = "itemName = ?"; $updateParams[] = $itemName; }
    if ($quantity !== null) { $sets[] = "quantity = ?"; $updateParams[] = (float)$quantity; }
    if ($total !== null) { $sets[] = "total = ?"; $updateParams[] = (float)$total; }
    if ($eachUnit !== null) { $sets[] = "eachUnit = ?"; $updateParams[] = (float)$eachUnit; }
    if ($deadline !== null) { $sets[] = "deadline = ?"; $updateParams[] = $deadline ?: null; }
    if ($status !== null) { $sets[] = "status = ?"; $updateParams[] = $status; }
    if ($extraCharges !== null) { $sets[] = "extraCharges = ?"; $updateParams[] = is_string($extraCharges) ? $extraCharges : json_encode($extraCharges); }
    if ($depositPaymentMode !== null) { $sets[] = "depositPaymentMode = ?"; $updateParams[] = $depositPaymentMode; }

    // Recalculate balance if total changed
    if ($total !== null) {
        $paidAmount = (float)$existing['total'] - (float)$existing['balance'];
        $newBalance = (float)$total - $paidAmount;
        $newStatus = $newBalance <= 0 ? 'paid' : ($paidAmount > 0 ? 'partial' : 'unpaid');
        $sets[] = "balance = ?";
        $updateParams[] = $newBalance;
        $sets[] = "status = ?";
        $updateParams[] = $newStatus;
    }

    if (count($sets) > 0) {
        $sets[] = "updatedAt = NOW()";
        $sql = "UPDATE CreditSale SET " . implode(', ', $sets) . " WHERE id = ?";
        $updateParams[] = $id;
        $db->prepare($sql)->execute($updateParams);
    }

    // Create edit history if changes
    if (count($changes) > 0) {
        $histId = generateId();
        $db->prepare(
            "INSERT INTO CreditSaleEditHistory (id, creditSaleId, editedBy, editedByName, previousValues, newValues, changes)
             VALUES (?, ?, ?, ?, ?, ?, ?)"
        )->execute([
            $histId, $id, $user['id'], $user['fullName'] ?: $user['username'],
            json_encode($previousValues), json_encode($newValues), json_encode($changes),
        ]);
    }

    logActivity($db, $existing['shopId'], $user['id'], 'edit_credit_record',
        "Updated credit sale: {$existing['itemName']} for {$existing['creditorName']}");

    // Fetch updated record
    $stmt = $db->prepare("SELECT * FROM CreditSale WHERE id = ?");
    $stmt->execute([$id]);
    $c = $stmt->fetch();

    jsonSuccess([
        'id' => $c['id'],
        'creditorName' => $c['creditorName'],
        'creditorPhone' => $c['creditorPhone'],
        'itemSource' => $c['itemSource'],
        'stockId' => $c['stockId'],
        'itemName' => $c['itemName'],
        'quantity' => (float)$c['quantity'],
        'total' => (float)$c['total'],
        'eachUnit' => (float)$c['eachUnit'],
        'extraCharges' => $c['extraCharges'] || '[]',
        'deadline' => $c['deadline'] ? formatDateFromDB($c['deadline']) : null,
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
// DELETE - Delete credit sale
// ═══════════════════════════════════════════════════
if ($method === 'DELETE') {
    if (!hasPermission($user, 'delete_item_credit') && $user['role'] !== 'owner') {
        jsonError('No permission to delete item credit', 403);
    }

    if (!$id) jsonError('id is required');

    $stmt = $db->prepare("SELECT * FROM CreditSale WHERE id = ?");
    $stmt->execute([$id]);
    $existing = $stmt->fetch();
    if (!$existing) jsonError('Credit sale not found', 404);

    if (!userHasShopAccess($user, $existing['shopId'])) jsonError('Access denied', 403);

    // Restore stock
    if (!empty($existing['stockId'])) {
        $sStmt = $db->prepare("SELECT id, quantity FROM Stock WHERE id = ? AND shopId = ? LIMIT 1");
        $sStmt->execute([$existing['stockId'], $existing['shopId']]);
        $stockItem = $sStmt->fetch();
        if ($stockItem) {
            $newQty = (float)$stockItem['quantity'] + (float)$existing['quantity'];
            $db->prepare("UPDATE Stock SET quantity = ? WHERE id = ?")->execute([$newQty, $existing['stockId']]);
        }
    }

    // Restore deducted amounts for cash-type extra charges
    try {
        $parsedExtra = json_decode($existing['extraCharges'] ?: '[]', true) ?: [];
        foreach ($parsedExtra as $ec) {
            if (($ec['chargeType'] ?? '') === 'cash' && !empty($ec['deductFrom']) && $ec['deductFrom'] !== 'daily_sales') {
                $account = getOrCreateAccountBalance($db, $existing['shopId']);
                $accField = accountField($ec['deductFrom']);
                if ($accField) {
                    $currentBal = (float)$account[$accField];
                    updateAccountBalance($db, $existing['shopId'], $accField, $currentBal + (float)$ec['amount']);
                    createAccountTransaction($db, [
                        'shopId' => $existing['shopId'],
                        'accountBalanceId' => $account['id'],
                        'type' => 'manual_adjustment',
                        'fromAccount' => '',
                        'toAccount' => $ec['deductFrom'],
                        'amount' => (float)$ec['amount'],
                        'description' => "Credit deleted - refund: " . ($ec['description'] ?? ''),
                        'recordedBy' => $user['id'],
                        'recordedByName' => $user['fullName'] ?: $user['username'],
                    ]);
                }
            }
        }
    } catch (Throwable $err) {
        error_log('Failed to restore extra charge amounts: ' . $err->getMessage());
    }

    // Snapshot for Recovery Bin
    try {
        $eStmt = $db->prepare("SELECT * FROM CreditSaleEditHistory WHERE creditSaleId = ?");
        $eStmt->execute([$id]);
        $editHistory = $eStmt->fetchAll();

        $pStmt = $db->prepare("SELECT * FROM CreditPayment WHERE creditSaleId = ?");
        $pStmt->execute([$id]);
        $payments = $pStmt->fetchAll();

        $snapshotData = [
            'id' => $existing['id'],
            'shopId' => $existing['shopId'],
            'creditorName' => $existing['creditorName'],
            'creditorPhone' => $existing['creditorPhone'],
            'itemSource' => $existing['itemSource'],
            'stockId' => $existing['stockId'],
            'itemName' => $existing['itemName'],
            'quantity' => (float)$existing['quantity'],
            'total' => (float)$existing['total'],
            'eachUnit' => (float)$existing['eachUnit'],
            'extraCharges' => $existing['extraCharges'],
            'deadline' => $existing['deadline'] ? (new DateTime($existing['deadline']))->format('c') : null,
            'receiptNo' => $existing['receiptNo'],
            'status' => $existing['status'],
            'balance' => (float)$existing['balance'],
            'deposit' => (float)($existing['deposit'] ?? 0),
            'recordedBy' => $existing['recordedBy'],
            'recordedByName' => $existing['recordedByName'],
            'date' => (new DateTime($existing['date']))->format('c'),
            'updatedAt' => (new DateTime($existing['updatedAt']))->format('c'),
            'editHistory' => array_map(function ($h) {
                return [
                    'id' => $h['id'], 'creditSaleId' => $h['creditSaleId'],
                    'editedBy' => $h['editedBy'], 'editedByName' => $h['editedByName'],
                    'previousValues' => $h['previousValues'], 'newValues' => $h['newValues'],
                    'changes' => $h['changes'], 'date' => (new DateTime($h['date']))->format('c'),
                ];
            }, $editHistory),
            'payments' => array_map(function ($p) {
                return [
                    'id' => $p['id'], 'shopId' => $p['shopId'],
                    'creditSaleId' => $p['creditSaleId'], 'amount' => (float)$p['amount'],
                    'paymentMode' => $p['paymentMode'], 'recordedBy' => $p['recordedBy'],
                    'recordedByName' => $p['recordedByName'], 'date' => (new DateTime($p['date']))->format('c'),
                ];
            }, $payments),
        ];

        snapshotForRecovery($db, $existing['shopId'], 'credit_sale', $id, $snapshotData, $user['id'], $user['fullName'] ?: $user['username']);
    } catch (Throwable $err) {
        error_log('Failed to snapshot credit sale for recovery: ' . $err->getMessage());
    }

    // Delete related records
    $db->prepare("DELETE FROM CreditSaleEditHistory WHERE creditSaleId = ?")->execute([$id]);
    $db->prepare("DELETE FROM CreditPayment WHERE creditSaleId = ?")->execute([$id]);
    $db->prepare("DELETE FROM CreditSale WHERE id = ?")->execute([$id]);

    logActivity($db, $existing['shopId'], $user['id'], 'delete_credit_record',
        "Deleted credit sale: {$existing['itemName']} for {$existing['creditorName']}");

    jsonSuccess(['message' => 'Credit sale deleted']);
}

jsonError('Method not allowed', 405);