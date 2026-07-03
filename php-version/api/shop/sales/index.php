<?php
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];
$user = authenticate();

if (!$user) {
    jsonError('Unauthorized', 401);
}

$db = getDB();

try {
    // ════════════════════════════════════════════════════════════════════
    // GET: List sales with filters and pagination
    // ════════════════════════════════════════════════════════════════════
    if ($method === 'GET') {
        $shopId = getQueryParam('shopId');
        $dateFrom = getQueryParam('dateFrom');
        $dateTo = getQueryParam('dateTo');
        $paymentMode = getQueryParam('paymentMode');
        $itemName = getQueryParam('itemName');
        $postedBy = getQueryParam('postedBy');

        $page = max(1, (int)(getQueryParam('page') ?: '1'));
        $limit = min(1000, (int)(getQueryParam('limit') ?: '500'));
        $offset = ($page - 1) * $limit;

        if (!$shopId) {
            jsonError('shopId is required');
        }

        if (!userHasShopAccess($user, $shopId)) {
            jsonError('Access denied to this shop', 403);
        }

        if (!hasPermission($user, 'view_all_sales') && $user['role'] !== 'owner') {
            jsonError('No permission to view sales', 403);
        }

        $where = ['s.shopId = ?'];
        $params = [$shopId];

        // If user doesn't have view_others_sales, filter to only their own sales
        if (!hasPermission($user, 'view_others_sales') && $user['role'] !== 'owner') {
            $where[] = 's.soldBy = ?';
            $params[] = $user['id'];
        }

        if ($dateFrom) {
            $where[] = 's.date >= ?';
            $params[] = $dateFrom;
        }
        if ($dateTo) {
            $where[] = 's.date <= ?';
            $params[] = $dateTo;
        }
        if ($paymentMode) {
            $where[] = 's.paymentMode = ?';
            $params[] = $paymentMode;
        }
        if ($itemName) {
            $where[] = 's.itemName LIKE ?';
            $params[] = "%{$itemName}%";
        }
        if ($postedBy) {
            $where[] = 's.soldBy = ?';
            $params[] = $postedBy;
        }

        $whereClause = implode(' AND ', $where);

        $sql = "SELECT s.*, (SELECT COUNT(*) FROM SaleEditHistory eh WHERE eh.saleId = s.id) AS editCount
                FROM Sale s
                WHERE {$whereClause}
                ORDER BY s.date DESC
                LIMIT ? OFFSET ?";

        $params[] = $limit;
        $params[] = $offset;
        $stmt = $db->prepare($sql);
        $stmt->execute($params);
        $sales = $stmt->fetchAll();

        $data = array_map(function ($s) {
            return [
                'id' => $s['id'],
                'shopId' => $s['shopId'],
                'stockId' => $s['stockId'],
                'itemName' => $s['itemName'],
                'quantity' => (float)$s['quantity'],
                'unitPrice' => (float)$s['unitPrice'],
                'totalPrice' => (float)$s['totalPrice'],
                'paymentMode' => $s['paymentMode'],
                'soldBy' => $s['soldBy'],
                'soldByName' => $s['soldByName'] ?? '',
                'receiptNo' => $s['receiptNo'] ?? '',
                'date' => formatDateFromDB($s['date']),
                'updatedAt' => formatDateFromDB($s['updatedAt']),
                'editCount' => (int)$s['editCount'],
            ];
        }, $sales);

        jsonSuccess($data);
    }

    // ════════════════════════════════════════════════════════════════════
    // POST: Create sale
    // ════════════════════════════════════════════════════════════════════
    if ($method === 'POST') {
        if (!hasPermission($user, 'create_sale') && $user['role'] !== 'owner') {
            jsonError('No permission to create sales', 403);
        }

        $input = getJsonInput();
        $shopId = $input['shopId'] ?? '';
        $stockId = $input['stockId'] ?? null;
        $itemName = $input['itemName'] ?? '';
        $quantity = $input['quantity'] ?? null;
        $unitPrice = $input['unitPrice'] ?? null;
        $totalPrice = $input['totalPrice'] ?? null;
        $paymentMode = $input['paymentMode'] ?? '';

        if (!$shopId || !$itemName || $quantity === null || $unitPrice === null || $totalPrice === null || !$paymentMode) {
            jsonError('Missing required fields');
        }

        if (!userHasShopAccess($user, $shopId)) {
            jsonError('Access denied to this shop', 403);
        }

        $receiptNo = generateReceiptNo();

        $db->beginTransaction();

        try {
            // If stockId provided, decrement stock quantity
            if ($stockId) {
                $stmt = $db->prepare("SELECT id, name, quantity FROM Stock WHERE id = ? FOR UPDATE");
                $stmt->execute([$stockId]);
                $stockItem = $stmt->fetch();

                if ($stockItem) {
                    if ($stockItem['quantity'] < $quantity) {
                        $db->rollBack();
                        jsonError('Insufficient stock quantity');
                    }
                    $stmt = $db->prepare("UPDATE Stock SET quantity = ? WHERE id = ?");
                    $stmt->execute([$stockItem['quantity'] - $quantity, $stockId]);

                    // Create stock history entry
                    $stmt = $db->prepare(
                        "INSERT INTO StockHistory (id, shopId, stockId, action, quantity, details, date)
                         VALUES (?, ?, ?, 'sale', ?, ?, NOW())"
                    );
                    $stmt->execute([
                        generateId(),
                        $shopId,
                        $stockId,
                        -$quantity,
                        "Sold {$quantity} units of {$stockItem['name']} - Receipt: {$receiptNo}",
                    ]);
                }
            }

            // Force soldBy to the authenticated user's ID
            $soldBy = $user['id'];
            $soldByName = $user['fullName'] ?? $user['username'] ?? '';

            $saleId = generateId();
            $stmt = $db->prepare(
                "INSERT INTO Sale (id, shopId, stockId, itemName, quantity, unitPrice, totalPrice, paymentMode, soldBy, soldByName, receiptNo, date, createdAt, updatedAt)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW(), NOW())"
            );
            $stmt->execute([
                $saleId, $shopId, $stockId ?: null, $itemName, $quantity, $unitPrice, $totalPrice,
                $paymentMode, $soldBy, $soldByName, $receiptNo,
            ]);

            // ─── Update account balance ───
            try {
                $account = getOrCreateAccountBalance($db, $shopId);
                $field = accountField($paymentMode);
                $currentBalance = (float)$account[$field];
                $newBalance = $currentBalance + (float)$totalPrice;

                updateAccountBalance($db, $shopId, $field, $newBalance);

                createAccountTransaction($db, [
                    'shopId' => $shopId,
                    'accountBalanceId' => $account['id'],
                    'type' => 'sale_income',
                    'fromAccount' => 'external',
                    'toAccount' => $paymentMode,
                    'amount' => (float)$totalPrice,
                    'description' => "Sale - Receipt {$receiptNo}: {$itemName} x{$quantity}",
                    'recordedBy' => $user['id'],
                    'recordedByName' => $user['fullName'] ?? $user['username'],
                ]);
            } catch (Throwable $accError) {
                error_log('Account balance update error (sale): ' . $accError->getMessage());
                // Don't fail the sale if account update fails
            }

            logActivity($db, $shopId, $user['id'], 'create_sale',
                "Sale created: {$itemName} x{$quantity} - {$receiptNo} ({$paymentMode})");

            $db->commit();

            jsonSuccess([
                'id' => $saleId,
                'shopId' => $shopId,
                'stockId' => $stockId ?: null,
                'itemName' => $itemName,
                'quantity' => (float)$quantity,
                'unitPrice' => (float)$unitPrice,
                'totalPrice' => (float)$totalPrice,
                'paymentMode' => $paymentMode,
                'soldBy' => $soldBy,
                'soldByName' => $soldByName,
                'receiptNo' => $receiptNo,
                'date' => (new DateTime('now', new DateTimeZone('UTC')))->format('c'),
            ], 201);
        } catch (Throwable $e) {
            if ($db->inTransaction()) $db->rollBack();
            throw $e;
        }
    }

    // ════════════════════════════════════════════════════════════════════
    // PUT: Edit sale (batch/route-level edit)
    // ════════════════════════════════════════════════════════════════════
    if ($method === 'PUT') {
        if (!hasPermission($user, 'edit_sale') && $user['role'] !== 'owner') {
            jsonError('No permission to edit sales', 403);
        }

        $input = getJsonInput();
        $id = $input['id'] ?? '';
        $shopId = $input['shopId'] ?? '';
        $quantity = $input['quantity'] ?? null;
        $unitPrice = $input['unitPrice'] ?? null;
        $totalPrice = $input['totalPrice'] ?? null;
        $paymentMode = $input['paymentMode'] ?? null;

        if (!$id || !$shopId) {
            jsonError('Missing required fields: id, shopId');
        }

        if (!userHasShopAccess($user, $shopId)) {
            jsonError('Access denied to this shop', 403);
        }

        $stmt = $db->prepare("SELECT * FROM Sale WHERE id = ? AND shopId = ?");
        $stmt->execute([$id, $shopId]);
        $existingSale = $stmt->fetch();

        if (!$existingSale) {
            jsonError('Sale not found', 404);
        }

        // If user doesn't have edit_others_sales, they can only edit their own sales
        if (!hasPermission($user, 'edit_others_sales') && $user['role'] !== 'owner') {
            if ($existingSale['soldBy'] !== $user['id']) {
                jsonError("No permission to edit other users' sales", 403);
            }
        }

        $updateFields = [];
        $updateParams = [];

        if ($quantity !== null) { $updateFields[] = 'quantity = ?'; $updateParams[] = $quantity; }
        if ($unitPrice !== null) { $updateFields[] = 'unitPrice = ?'; $updateParams[] = $unitPrice; }
        if ($totalPrice !== null) { $updateFields[] = 'totalPrice = ?'; $updateParams[] = $totalPrice; }
        if ($paymentMode !== null) { $updateFields[] = 'paymentMode = ?'; $updateParams[] = $paymentMode; }

        if (empty($updateFields)) {
            jsonError('No fields to update');
        }

        $updateFields[] = 'updatedAt = NOW()';

        // If quantity changed and there's a stock item, adjust stock
        if ($quantity !== null && $existingSale['stockId']) {
            $quantityDiff = $quantity - (float)$existingSale['quantity'];
            if ($quantityDiff !== 0) {
                $stmt = $db->prepare("SELECT id, quantity FROM Stock WHERE id = ? FOR UPDATE");
                $stmt->execute([$existingSale['stockId']]);
                $stockItem = $stmt->fetch();
                if ($stockItem) {
                    $newStockQty = (float)$stockItem['quantity'] - $quantityDiff;
                    if ($newStockQty < 0) {
                        jsonError('Insufficient stock for this change');
                    }
                    $stmt = $db->prepare("UPDATE Stock SET quantity = ? WHERE id = ?");
                    $stmt->execute([$newStockQty, $existingSale['stockId']]);

                    $action = $quantityDiff > 0 ? 'sale' : 'return';
                    $stmt = $db->prepare(
                        "INSERT INTO StockHistory (id, shopId, stockId, action, quantity, details, date)
                         VALUES (?, ?, ?, ?, ?, ?, NOW())"
                    );
                    $stmt->execute([
                        generateId(),
                        $shopId,
                        $existingSale['stockId'],
                        -$quantityDiff,
                        "Sale edit adjustment: {$existingSale['itemName']} - Receipt: {$existingSale['receiptNo']}",
                    ]);
                }
            }
        }

        // ─── Adjust account balance if totalPrice or paymentMode changed ───
        $newTotalPrice = $totalPrice !== null ? (float)$totalPrice : (float)$existingSale['totalPrice'];
        $newPaymentMode = $paymentMode ?? $existingSale['paymentMode'];
        $totalChanged = $newTotalPrice !== (float)$existingSale['totalPrice'];
        $modeChanged = $newPaymentMode !== $existingSale['paymentMode'];

        if ($totalChanged || $modeChanged) {
            try {
                $account = getOrCreateAccountBalance($db, $shopId);

                // Reverse the old amount from old account
                $oldField = accountField($existingSale['paymentMode']);
                $oldBalance = (float)$account[$oldField] - (float)$existingSale['totalPrice'];

                // Add the new amount to new account
                $newField = accountField($newPaymentMode);
                $newBalance = (float)$account[$newField] + $newTotalPrice;

                $stmt = $db->prepare("UPDATE AccountBalance SET {$oldField} = ?, {$newField} = ? WHERE shopId = ?");
                $stmt->execute([$oldBalance, $newBalance, $shopId]);

                createAccountTransaction($db, [
                    'shopId' => $shopId,
                    'accountBalanceId' => $account['id'],
                    'type' => 'sale_income',
                    'fromAccount' => 'external',
                    'toAccount' => $newPaymentMode,
                    'amount' => $newTotalPrice,
                    'description' => "Sale edited - Receipt {$existingSale['receiptNo']}: adjusted from {$existingSale['paymentMode']} " . formatCurrency((float)$existingSale['totalPrice']) . " to {$newPaymentMode} " . formatCurrency($newTotalPrice),
                    'recordedBy' => $user['id'],
                    'recordedByName' => $user['fullName'] ?? $user['username'],
                ]);
            } catch (Throwable $accError) {
                error_log('Account balance adjustment error (sale edit): ' . $accError->getMessage());
            }
        }

        $updateParams[] = $id;
        $sql = "UPDATE Sale SET " . implode(', ', $updateFields) . " WHERE id = ?";
        $stmt = $db->prepare($sql);
        $stmt->execute($updateParams);

        logActivity($db, $shopId, $user['id'], 'edit_sale',
            "Sale edited: {$existingSale['itemName']} x" . ($quantity ?? $existingSale['quantity']) . " - {$existingSale['receiptNo']}");

        // Fetch updated sale
        $stmt = $db->prepare("SELECT * FROM Sale WHERE id = ?");
        $stmt->execute([$id]);
        $updated = $stmt->fetch();

        jsonSuccess([
            'id' => $updated['id'],
            'shopId' => $updated['shopId'],
            'stockId' => $updated['stockId'],
            'itemName' => $updated['itemName'],
            'quantity' => (float)$updated['quantity'],
            'unitPrice' => (float)$updated['unitPrice'],
            'totalPrice' => (float)$updated['totalPrice'],
            'paymentMode' => $updated['paymentMode'],
            'soldBy' => $updated['soldBy'],
            'soldByName' => $updated['soldByName'],
            'receiptNo' => $updated['receiptNo'],
            'date' => formatDateFromDB($updated['date']),
            'updatedAt' => formatDateFromDB($updated['updatedAt']),
        ]);
    }

    // ════════════════════════════════════════════════════════════════════
    // DELETE: Delete sale
    // ════════════════════════════════════════════════════════════════════
    if ($method === 'DELETE') {
        if (!hasPermission($user, 'delete_sale') && $user['role'] !== 'owner') {
            jsonError('No permission to delete sales', 403);
        }

        $id = getQueryParam('id');
        $shopId = getQueryParam('shopId');

        if (!$id || !$shopId) {
            jsonError('Missing required fields: id, shopId');
        }

        if (!userHasShopAccess($user, $shopId)) {
            jsonError('Access denied to this shop', 403);
        }

        $stmt = $db->prepare("SELECT * FROM Sale WHERE id = ? AND shopId = ?");
        $stmt->execute([$id, $shopId]);
        $existingSale = $stmt->fetch();

        if (!$existingSale) {
            jsonError('Sale not found', 404);
        }

        // If user doesn't have edit_others_sales, they can only delete their own sales
        if (!hasPermission($user, 'edit_others_sales') && $user['role'] !== 'owner') {
            if ($existingSale['soldBy'] !== $user['id']) {
                jsonError("No permission to delete other users' sales", 403);
            }
        }

        $db->beginTransaction();

        try {
            // Restore stock quantity if sale had stock
            if ($existingSale['stockId']) {
                $stmt = $db->prepare("SELECT id, quantity FROM Stock WHERE id = ? FOR UPDATE");
                $stmt->execute([$existingSale['stockId']]);
                $stockItem = $stmt->fetch();
                if ($stockItem) {
                    $stmt = $db->prepare("UPDATE Stock SET quantity = ? WHERE id = ?");
                    $stmt->execute([(float)$stockItem['quantity'] + (float)$existingSale['quantity'], $existingSale['stockId']]);

                    $stmt = $db->prepare(
                        "INSERT INTO StockHistory (id, shopId, stockId, action, quantity, details, date)
                         VALUES (?, ?, ?, 'return', ?, ?, NOW())"
                    );
                    $stmt->execute([
                        generateId(),
                        $shopId,
                        $existingSale['stockId'],
                        (float)$existingSale['quantity'],
                        "Sale deleted, stock restored: {$existingSale['itemName']} - Receipt: {$existingSale['receiptNo']}",
                    ]);
                }
            }

            // ─── Reverse account balance ───
            try {
                $account = getOrCreateAccountBalance($db, $shopId);
                $field = accountField($existingSale['paymentMode']);
                $currentBalance = (float)$account[$field];
                $newBalance = max(0, $currentBalance - (float)$existingSale['totalPrice']);

                updateAccountBalance($db, $shopId, $field, $newBalance);

                createAccountTransaction($db, [
                    'shopId' => $shopId,
                    'accountBalanceId' => $account['id'],
                    'type' => 'sale_reversal',
                    'fromAccount' => $existingSale['paymentMode'],
                    'toAccount' => 'external',
                    'amount' => (float)$existingSale['totalPrice'],
                    'description' => "Sale deleted - Receipt {$existingSale['receiptNo']}: {$existingSale['itemName']} x{$existingSale['quantity']}",
                    'recordedBy' => $user['id'],
                    'recordedByName' => $user['fullName'] ?? $user['username'],
                ]);
            } catch (Throwable $accError) {
                error_log('Account balance reversal error (sale delete): ' . $accError->getMessage());
            }

            // ─── Snapshot for Recovery Bin ───
            try {
                $stmt = $db->prepare("SELECT * FROM SaleEditHistory WHERE saleId = ?");
                $stmt->execute([$id]);
                $editHistory = $stmt->fetchAll();

                $snapshotData = [
                    'id' => $existingSale['id'],
                    'shopId' => $existingSale['shopId'],
                    'stockId' => $existingSale['stockId'],
                    'itemName' => $existingSale['itemName'],
                    'quantity' => (float)$existingSale['quantity'],
                    'unitPrice' => (float)$existingSale['unitPrice'],
                    'totalPrice' => (float)$existingSale['totalPrice'],
                    'paymentMode' => $existingSale['paymentMode'],
                    'soldBy' => $existingSale['soldBy'],
                    'soldByName' => $existingSale['soldByName'],
                    'receiptNo' => $existingSale['receiptNo'],
                    'date' => formatDateFromDB($existingSale['date']),
                    'updatedAt' => formatDateFromDB($existingSale['updatedAt']),
                    'editHistory' => array_map(function ($h) {
                        return [
                            'id' => $h['id'],
                            'editedBy' => $h['editedBy'],
                            'editedByName' => $h['editedByName'],
                            'previousQty' => (float)$h['previousQty'],
                            'previousTotalPrice' => (float)$h['previousTotalPrice'],
                            'previousPaymentMode' => $h['previousPaymentMode'],
                            'newQty' => (float)$h['newQty'],
                            'newTotalPrice' => (float)$h['newTotalPrice'],
                            'newPaymentMode' => $h['newPaymentMode'],
                            'date' => formatDateFromDB($h['date']),
                        ];
                    }, $editHistory),
                ];

                snapshotForRecovery($db, $shopId, 'sale', $id, $snapshotData,
                    $user['id'], $user['fullName'] ?? $user['username']);
            } catch (Throwable $snapErr) {
                error_log('Failed to snapshot sale for recovery: ' . $snapErr->getMessage());
            }

            // Delete edit history first
            $stmt = $db->prepare("DELETE FROM SaleEditHistory WHERE saleId = ?");
            $stmt->execute([$id]);

            // Delete the sale
            $stmt = $db->prepare("DELETE FROM Sale WHERE id = ?");
            $stmt->execute([$id]);

            logActivity($db, $shopId, $user['id'], 'delete_sale',
                "Sale deleted: {$existingSale['itemName']} x{$existingSale['quantity']} - {$existingSale['receiptNo']}");

            $db->commit();

            jsonSuccess(['message' => 'Sale deleted']);
        } catch (Throwable $e) {
            if ($db->inTransaction()) $db->rollBack();
            throw $e;
        }
    }

} catch (Throwable $error) {
    error_log('Sales endpoint error: ' . $error->getMessage());
    jsonError('Internal server error', 500);
}