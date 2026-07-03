<?php
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];
$user = authenticate();

if (!$user) {
    jsonError('Unauthorized', 401);
}

$id = getQueryParam('id');

if (!$id) {
    jsonError('id is required');
}

$db = getDB();

try {
    // ════════════════════════════════════════════════════════════════════
    // GET: Single sale (or edit history if ?action=history)
    // ════════════════════════════════════════════════════════════════════
    if ($method === 'GET') {
        $action = getQueryParam('action');

        // Get edit history for a sale
        if ($action === 'history') {
            $stmt = $db->prepare("SELECT * FROM Sale WHERE id = ?");
            $stmt->execute([$id]);
            $sale = $stmt->fetch();

            if (!$sale) {
                jsonError('Sale not found', 404);
            }

            if (!userHasShopAccess($user, $sale['shopId'])) {
                jsonError('Access denied', 403);
            }

            $stmt = $db->prepare("SELECT * FROM SaleEditHistory WHERE saleId = ? ORDER BY date DESC");
            $stmt->execute([$id]);
            $history = $stmt->fetchAll();

            $data = array_map(function ($h) {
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
            }, $history);

            jsonSuccess($data);
        }

        // Get single sale with edit count
        $stmt = $db->prepare(
            "SELECT s.*, (SELECT COUNT(*) FROM SaleEditHistory eh WHERE eh.saleId = s.id) AS editCount
             FROM Sale s WHERE s.id = ?"
        );
        $stmt->execute([$id]);
        $sale = $stmt->fetch();

        if (!$sale) {
            jsonError('Sale not found', 404);
        }

        if (!userHasShopAccess($user, $sale['shopId'])) {
            jsonError('Access denied', 403);
        }

        jsonSuccess([
            'id' => $sale['id'],
            'shopId' => $sale['shopId'],
            'stockId' => $sale['stockId'],
            'itemName' => $sale['itemName'],
            'quantity' => (float)$sale['quantity'],
            'unitPrice' => (float)$sale['unitPrice'],
            'totalPrice' => (float)$sale['totalPrice'],
            'paymentMode' => $sale['paymentMode'],
            'soldBy' => $sale['soldBy'],
            'soldByName' => $sale['soldByName'] ?? '',
            'receiptNo' => $sale['receiptNo'] ?? '',
            'date' => formatDateFromDB($sale['date']),
            'updatedAt' => formatDateFromDB($sale['updatedAt']),
            'editCount' => (int)$sale['editCount'],
        ]);
    }

    // ════════════════════════════════════════════════════════════════════
    // PUT: Edit a specific sale by ID
    // ════════════════════════════════════════════════════════════════════
    if ($method === 'PUT') {
        if (!hasPermission($user, 'edit_sale') && $user['role'] !== 'owner') {
            jsonError('No permission to edit sales', 403);
        }

        $input = getJsonInput();
        $quantity = $input['quantity'] ?? null;
        $totalPrice = $input['totalPrice'] ?? null;
        $paymentMode = $input['paymentMode'] ?? null;
        $itemName = $input['itemName'] ?? null;

        $stmt = $db->prepare("SELECT * FROM Sale WHERE id = ?");
        $stmt->execute([$id]);
        $existingSale = $stmt->fetch();

        if (!$existingSale) {
            jsonError('Sale not found', 404);
        }

        if (!userHasShopAccess($user, $existingSale['shopId'])) {
            jsonError('Access denied', 403);
        }

        // If user doesn't have edit_others_sales, they can only edit their own sales
        if (!hasPermission($user, 'edit_others_sales') && $user['role'] !== 'owner') {
            if ($existingSale['soldBy'] !== $user['id']) {
                jsonError("No permission to edit other users' sales", 403);
            }
        }

        $db->beginTransaction();

        try {
            $updateFields = [];
            $updateParams = [];

            if ($quantity !== null) { $updateFields[] = 'quantity = ?'; $updateParams[] = $quantity; }
            if ($totalPrice !== null) { $updateFields[] = 'totalPrice = ?'; $updateParams[] = $totalPrice; }
            if ($paymentMode !== null) { $updateFields[] = 'paymentMode = ?'; $updateParams[] = $paymentMode; }
            if ($itemName !== null) { $updateFields[] = 'itemName = ?'; $updateParams[] = $itemName; }

            // Recalculate unitPrice
            if ($quantity !== null && $totalPrice !== null && $quantity > 0) {
                $unitPrice = $totalPrice / $quantity;
                $updateFields[] = 'unitPrice = ?';
                $updateParams[] = $unitPrice;
            }

            $updateFields[] = 'updatedAt = NOW()';

            // ─── Adjust account balance if totalPrice or paymentMode changed ───
            $newTotalPrice = $totalPrice !== null ? (float)$totalPrice : (float)$existingSale['totalPrice'];
            $newPaymentMode = $paymentMode ?? $existingSale['paymentMode'];
            $totalChanged = $newTotalPrice !== (float)$existingSale['totalPrice'];
            $modeChanged = $newPaymentMode !== $existingSale['paymentMode'];

            if ($totalChanged || $modeChanged) {
                try {
                    $shopId = $existingSale['shopId'];
                    $account = getOrCreateAccountBalance($db, $shopId);

                    // Reverse the old amount from old account
                    $oldField = accountField($existingSale['paymentMode']);
                    $oldBalance = (float)$account[$oldField] - (float)$existingSale['totalPrice'];

                    // Add the new amount to new account
                    $newField = accountField($newPaymentMode);
                    $newBalance = (float)$account[$newField] + $newTotalPrice;

                    $stmt2 = $db->prepare("UPDATE AccountBalance SET {$oldField} = ?, {$newField} = ? WHERE shopId = ?");
                    $stmt2->execute([$oldBalance, $newBalance, $shopId]);

                    createAccountTransaction($db, [
                        'shopId' => $shopId,
                        'accountBalanceId' => $account['id'],
                        'type' => 'sale_income',
                        'fromAccount' => 'external',
                        'toAccount' => $newPaymentMode,
                        'amount' => $newTotalPrice,
                        'description' => "Sale edited - Receipt {$existingSale['receiptNo']}: adjusted account",
                        'recordedBy' => $user['id'],
                        'recordedByName' => $user['fullName'] ?? $user['username'],
                    ]);
                } catch (Throwable $accError) {
                    error_log('Account balance adjustment error (sale edit [id]): ' . $accError->getMessage());
                }
            }

            $updateParams[] = $id;
            $sql = "UPDATE Sale SET " . implode(', ', $updateFields) . " WHERE id = ?";
            $stmt = $db->prepare($sql);
            $stmt->execute($updateParams);

            // Record edit history
            $stmt = $db->prepare(
                "INSERT INTO SaleEditHistory (id, saleId, editedBy, editedByName, previousQty, previousTotalPrice, previousPaymentMode, newQty, newTotalPrice, newPaymentMode, date)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())"
            );
            $stmt->execute([
                generateId(),
                $id,
                $user['id'],
                $user['fullName'] ?? $user['username'],
                $existingSale['quantity'],
                $existingSale['totalPrice'],
                $existingSale['paymentMode'],
                $quantity ?? $existingSale['quantity'],
                $totalPrice ?? $existingSale['totalPrice'],
                $paymentMode ?? $existingSale['paymentMode'],
            ]);

            logActivity($db, $existingSale['shopId'], $user['id'], 'edit_sale',
                "Sale updated: {$existingSale['receiptNo']}");

            $db->commit();

            // Fetch updated sale
            $stmt = $db->prepare("SELECT * FROM Sale WHERE id = ?");
            $stmt->execute([$id]);
            $sale = $stmt->fetch();

            jsonSuccess([
                'id' => $sale['id'],
                'itemName' => $sale['itemName'],
                'quantity' => (float)$sale['quantity'],
                'unitPrice' => (float)$sale['unitPrice'],
                'totalPrice' => (float)$sale['totalPrice'],
                'paymentMode' => $sale['paymentMode'],
                'receiptNo' => $sale['receiptNo'],
                'date' => formatDateFromDB($sale['date']),
                'updatedAt' => formatDateFromDB($sale['updatedAt']),
            ]);
        } catch (Throwable $e) {
            if ($db->inTransaction()) $db->rollBack();
            throw $e;
        }
    }

    // ════════════════════════════════════════════════════════════════════
    // DELETE: Delete a specific sale by ID
    // ════════════════════════════════════════════════════════════════════
    if ($method === 'DELETE') {
        if (!hasPermission($user, 'delete_sale') && $user['role'] !== 'owner') {
            jsonError('No permission to delete sales', 403);
        }

        $stmt = $db->prepare("SELECT * FROM Sale WHERE id = ?");
        $stmt->execute([$id]);
        $existingSale = $stmt->fetch();

        if (!$existingSale) {
            jsonError('Sale not found', 404);
        }

        if (!userHasShopAccess($user, $existingSale['shopId'])) {
            jsonError('Access denied', 403);
        }

        // If user doesn't have edit_others_sales, they can only delete their own sales
        if (!hasPermission($user, 'edit_others_sales') && $user['role'] !== 'owner') {
            if ($existingSale['soldBy'] !== $user['id']) {
                jsonError("No permission to delete other users' sales", 403);
            }
        }

        $db->beginTransaction();

        try {
            // Reverse stock quantity if stockId exists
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
                        $existingSale['shopId'],
                        $existingSale['stockId'],
                        (float)$existingSale['quantity'],
                        "Sale deleted, stock returned: {$existingSale['itemName']} x{$existingSale['quantity']} - Receipt: {$existingSale['receiptNo']}",
                    ]);
                }
            }

            // ─── Reverse account balance ───
            try {
                $shopId = $existingSale['shopId'];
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
                error_log('Account balance reversal error (sale delete [id]): ' . $accError->getMessage());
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
                    'saleEditHistory' => array_map(function ($h) {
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

                snapshotForRecovery($db, $existingSale['shopId'], 'sale', $id, $snapshotData,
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

            logActivity($db, $existingSale['shopId'], $user['id'], 'delete_sale',
                "Sale deleted: {$existingSale['receiptNo']} - {$existingSale['itemName']}");

            $db->commit();

            jsonSuccess(['message' => 'Sale deleted successfully']);
        } catch (Throwable $e) {
            if ($db->inTransaction()) $db->rollBack();
            throw $e;
        }
    }

} catch (Throwable $error) {
    error_log('Sale detail endpoint error: ' . $error->getMessage());
    jsonError('Internal server error', 500);
}