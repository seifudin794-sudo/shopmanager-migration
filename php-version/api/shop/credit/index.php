<?php
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];
$user = authenticate();
if (!$user) jsonError('Unauthorized', 401);

$db = getDB();

// ═══════════════════════════════════════════════════
// GET - List credit sales
// ═══════════════════════════════════════════════════
if ($method === 'GET') {
    $shopId = getQueryParam('shopId');
    $dateFrom = getQueryParam('dateFrom');
    $dateTo = getQueryParam('dateTo');
    $status = getQueryParam('status');
    $recordedBy = getQueryParam('recordedBy');

    if (!$shopId) jsonError('shopId is required');

    if (!userHasShopAccess($user, $shopId)) jsonError('Access denied to this shop', 403);

    $page = max(1, (int)getQueryParam('page', '1'));
    $limit = min(1000, (int)getQueryParam('limit', '500'));
    $offset = ($page - 1) * $limit;

    $where = "WHERE cs.shopId = :shopId";
    $params = ['shopId' => $shopId];

    if ($dateFrom) {
        $where .= " AND cs.date >= :dateFrom";
        $params['dateFrom'] = $dateFrom;
    }
    if ($dateTo) {
        $where .= " AND cs.date <= :dateTo";
        $params['dateTo'] = $dateTo . ' 23:59:59';
    }
    if ($status) {
        $where .= " AND cs.status = :status";
        $params['status'] = $status;
    }
    if ($recordedBy) {
        $where .= " AND cs.recordedBy = :recordedBy";
        $params['recordedBy'] = $recordedBy;
    }

    $sql = "SELECT cs.* FROM CreditSale cs {$where} ORDER BY cs.date DESC LIMIT {$limit} OFFSET {$offset}";
    $stmt = $db->prepare($sql);
    $stmt->execute($params);
    $creditSales = $stmt->fetchAll();

    $data = [];
    foreach ($creditSales as $c) {
        // Fetch payments for this credit sale
        $pStmt = $db->prepare("SELECT id, amount, paymentMode, recordedByName, date FROM CreditPayment WHERE creditSaleId = ? ORDER BY date DESC");
        $pStmt->execute([$c['id']]);
        $payments = $pStmt->fetchAll();

        // Fetch edit history
        $eStmt = $db->prepare("SELECT id, editedBy, editedByName, previousValues, newValues, changes, date FROM CreditSaleEditHistory WHERE creditSaleId = ? ORDER BY date DESC");
        $eStmt->execute([$c['id']]);
        $editHistory = $eStmt->fetchAll();

        $data[] = [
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
        ];
    }

    jsonSuccess($data);
}

// ═══════════════════════════════════════════════════
// POST - Create credit sale(s)
// ═══════════════════════════════════════════════════
if ($method === 'POST') {
    if (!hasPermission($user, 'create_item_credit') && $user['role'] !== 'owner') {
        jsonError('No permission to create item credit', 403);
    }

    $body = getJsonInput();
    $shopId = $body['shopId'] ?? '';
    $creditorName = trim($body['creditorName'] ?? '');
    $creditorPhone = trim($body['creditorPhone'] ?? '');
    $deadline = $body['deadline'] ?? null;
    $extraCharges = $body['extraCharges'] ?? [];
    $deposit = (float)($body['deposit'] ?? 0);
    $depositPaymentMode = $body['depositPaymentMode'] ?? 'cash';
    $items = $body['items'] ?? null;

    if (!$shopId || !$creditorName) jsonError('Missing required fields: shopId, creditorName');
    if (!userHasShopAccess($user, $shopId)) jsonError('Access denied to this shop', 403);

    $receiptNo = generateCreditReceiptNo();

    // Parse extra charges
    $parsedExtra = is_array($extraCharges) ? $extraCharges : [];
    $extraChargesJson = json_encode($parsedExtra);
    $extraChargesTotal = array_sum(array_map(function ($ec) { return (float)($ec['amount'] ?? 0); }, $parsedExtra));

    // Deduct cash-type extra charges from accounts
    foreach ($parsedExtra as $ec) {
        if (($ec['chargeType'] ?? '') === 'cash' && !empty($ec['deductFrom']) && $ec['deductFrom'] !== 'daily_sales') {
            try {
                $account = getOrCreateAccountBalance($db, $shopId);
                $accField = accountField($ec['deductFrom']);
                if ($accField !== null) {
                    $currentBal = (float)$account[$accField];
                    if ($currentBal >= (float)$ec['amount']) {
                        updateAccountBalance($db, $shopId, $accField, $currentBal - (float)$ec['amount']);
                        createAccountTransaction($db, [
                            'shopId' => $shopId,
                            'accountBalanceId' => $account['id'],
                            'type' => 'expense_payment',
                            'fromAccount' => $ec['deductFrom'],
                            'toAccount' => '',
                            'amount' => (float)$ec['amount'],
                            'description' => "Credit extra charge: " . ($ec['description'] ?? ''),
                            'recordedBy' => $user['id'],
                            'recordedByName' => $user['fullName'] ?: $user['username'],
                        ]);
                    }
                }
            } catch (Throwable $err) {
                error_log('Failed to deduct extra charge from account: ' . $err->getMessage());
            }
        }
    }

    $createdRecords = [];

    // Batch mode
    if (is_array($items) && count($items) > 0) {
        $itemsTotal = array_sum(array_map(function ($item) { return (float)($item['total'] ?? 0); }, $items));
        $remainingDeposit = $deposit;

        foreach ($items as $item) {
            if (empty($item['itemName']) || empty($item['total']) || (float)$item['total'] <= 0) continue;

            // Deduct from stock
            if (!empty($item['stockId'])) {
                $sStmt = $db->prepare("SELECT id, quantity FROM Stock WHERE id = ? AND shopId = ? LIMIT 1");
                $sStmt->execute([$item['stockId'], $shopId]);
                $stockItem = $sStmt->fetch();
                if ($stockItem) {
                    $deductQty = (int)($item['quantity'] ?? 1);
                    $newQty = max(0, (int)$stockItem['quantity'] - $deductQty);
                    $db->prepare("UPDATE Stock SET quantity = ? WHERE id = ?")->execute([$newQty, $item['stockId']]);
                }
            }

            $itemTotal = (float)$item['total'];
            $itemDeposit = $itemsTotal > 0 ? min($remainingDeposit, round($deposit * ($itemTotal / $itemsTotal))) : 0;
            $remainingDeposit -= $itemDeposit;

            $adjustedBalance = max(0, $itemTotal - $itemDeposit);
            $adjustedStatus = $adjustedBalance <= 0 ? 'paid' : ($itemDeposit > 0 ? 'partial' : 'unpaid');
            $qty = (int)($item['quantity'] ?? 1);
            $eachUnit = !empty($item['eachUnit']) ? (float)$item['eachUnit'] : $itemTotal / $qty;

            $id = generateId();
            $stmt = $db->prepare(
                "INSERT INTO CreditSale (id, shopId, creditorName, creditorPhone, itemSource, stockId, itemName, quantity, total, eachUnit, extraCharges, deadline, receiptNo, deposit, depositPaymentMode, balance, status, recordedBy, recordedByName)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
            );
            $stmt->execute([
                $id, $shopId, $creditorName, $creditorPhone,
                $item['itemSource'] ?? 'stock', $item['stockId'] ?? '',
                $item['itemName'], $qty, $itemTotal, $eachUnit,
                $extraChargesJson, $deadline ?: null, $receiptNo,
                $itemDeposit, $depositPaymentMode, $adjustedBalance, $adjustedStatus,
                $user['id'], $user['fullName'] ?: $user['username'],
            ]);

            // Auto-create deposit payment on first item
            if ($itemDeposit > 0 && count($createdRecords) === 0) {
                $payId = generateId();
                $db->prepare(
                    "INSERT INTO CreditPayment (id, shopId, creditSaleId, amount, paymentMode, recordedBy, recordedByName)
                     VALUES (?, ?, ?, ?, ?, ?, ?)"
                )->execute([
                    $payId, $shopId, $id, $deposit, $depositPaymentMode,
                    $user['id'], $user['fullName'] ?: $user['username'],
                ]);
            }

            $createdRecords[] = ['id' => $id];
        }
    } else {
        // Single item mode
        $itemSource = $body['itemSource'] ?? 'stock';
        $itemName = $body['itemName'] ?? '';
        $quantity = (int)($body['quantity'] ?? 1);
        $total = (float)($body['total'] ?? 0);
        $eachUnit = !empty($body['eachUnit']) ? (float)$body['eachUnit'] : $total / max(1, $quantity);
        $stockId = $body['stockId'] ?? '';

        if (!$itemName || $total === 0.0 && $body['total'] !== 0) jsonError('Missing required fields');

        // Deduct from stock
        if (!empty($stockId)) {
            $sStmt = $db->prepare("SELECT id, quantity FROM Stock WHERE id = ? AND shopId = ? LIMIT 1");
            $sStmt->execute([$stockId, $shopId]);
            $stockItem = $sStmt->fetch();
            if ($stockItem) {
                $newQty = max(0, (int)$stockItem['quantity'] - $quantity);
                $db->prepare("UPDATE Stock SET quantity = ? WHERE id = ?")->execute([$newQty, $stockId]);
            }
        }

        $adjustedBalance = max(0, $total - $deposit);
        $adjustedStatus = $adjustedBalance <= 0 ? 'paid' : ($deposit > 0 ? 'partial' : 'unpaid');

        $id = generateId();
        $stmt = $db->prepare(
            "INSERT INTO CreditSale (id, shopId, creditorName, creditorPhone, itemSource, stockId, itemName, quantity, total, eachUnit, extraCharges, deadline, receiptNo, deposit, depositPaymentMode, balance, status, recordedBy, recordedByName)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
        );
        $stmt->execute([
            $id, $shopId, $creditorName, $creditorPhone,
            $itemSource, $stockId, $itemName, $quantity, $total, $eachUnit,
            $extraChargesJson, $deadline ?: null, $receiptNo,
            $deposit, $depositPaymentMode, $adjustedBalance, $adjustedStatus,
            $user['id'], $user['fullName'] ?: $user['username'],
        ]);

        // Auto-create deposit payment
        if ($deposit > 0) {
            $payId = generateId();
            $db->prepare(
                "INSERT INTO CreditPayment (id, shopId, creditSaleId, amount, paymentMode, recordedBy, recordedByName)
                 VALUES (?, ?, ?, ?, ?, ?, ?)"
            )->execute([
                $payId, $shopId, $id, $deposit, $depositPaymentMode,
                $user['id'], $user['fullName'] ?: $user['username'],
            ]);
        }

        $createdRecords[] = ['id' => $id];
    }

    logActivity($db, $shopId, $user['id'], 'create_item_credit',
        "Item credit created: " . count($createdRecords) . " item(s) for {$creditorName} - Receipt: {$receiptNo}" . (count($parsedExtra) > 0 ? " (Extra charges: " . count($parsedExtra) . ")" : ''));

    // Fetch created records for response
    $records = [];
    foreach ($createdRecords as $r) {
        $stmt = $db->prepare("SELECT * FROM CreditSale WHERE id = ?");
        $stmt->execute([$r['id']]);
        $c = $stmt->fetch();
        if ($c) {
            $records[] = [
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
                'deadline' => $c['deadline'] ? formatDateFromDB($c['deadline']) : null,
                'receiptNo' => $c['receiptNo'],
                'status' => $c['status'],
                'balance' => (float)$c['balance'],
                'recordedBy' => $c['recordedBy'],
                'recordedByName' => $c['recordedByName'],
                'date' => formatDateFromDB($c['date']),
            ];
        }
    }

    jsonSuccess([
        'receiptNo' => $receiptNo,
        'count' => count($createdRecords),
        'records' => $records,
    ], 201);
}

jsonError('Method not allowed', 405);