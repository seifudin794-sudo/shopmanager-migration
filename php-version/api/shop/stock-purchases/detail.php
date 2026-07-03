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

/**
 * Map payment mode string to DB column name.
 */
function spGetAccountField(string $account): ?string {
    return match ($account) {
        'mpesa' => 'mpesaBalance',
        'bank' => 'bankBalance',
        'cash' => 'cashBalance',
        default => null,
    };
}

/**
 * Determine payment status from total and paid amounts.
 */
function spGetPaymentStatus(float $total, float $paid): string {
    if ($paid <= 0) return 'unpaid';
    if ($paid >= $total) return 'paid';
    return 'partial';
}

/**
 * Deduct amount from account balance and record transaction.
 */
function spDeductFromAccount(PDO $db, string $shopId, string $account, float $amount, string $description, string $referenceId, string $userId, string $userName): void {
    $field = spGetAccountField($account);
    if (!$field || $amount <= 0) return;

    $stmt = $db->prepare("SELECT id, {$field} AS bal FROM AccountBalance WHERE shopId = ?");
    $stmt->execute([$shopId]);
    $acc = $stmt->fetch();

    if ($acc) {
        $newBal = (float)$acc['bal'] - $amount;
        $stmt = $db->prepare("UPDATE AccountBalance SET {$field} = ? WHERE shopId = ?");
        $stmt->execute([$newBal, $shopId]);

        createAccountTransaction($db, [
            'shopId' => $shopId,
            'accountBalanceId' => $acc['id'],
            'type' => 'stock_purchase',
            'fromAccount' => $account,
            'toAccount' => '',
            'amount' => $amount,
            'description' => $description,
            'referenceId' => $referenceId,
            'recordedBy' => $userId,
            'recordedByName' => $userName,
        ]);
    }
}

/**
 * Restore amount to account balance and record transaction.
 */
function spRestoreToAccount(PDO $db, string $shopId, string $account, float $amount, string $description, string $userId, string $userName): void {
    $field = spGetAccountField($account);
    if (!$field || $amount <= 0) return;

    $stmt = $db->prepare("SELECT id, {$field} AS bal FROM AccountBalance WHERE shopId = ?");
    $stmt->execute([$shopId]);
    $acc = $stmt->fetch();

    if ($acc) {
        $newBal = (float)$acc['bal'] + $amount;
        $stmt = $db->prepare("UPDATE AccountBalance SET {$field} = ? WHERE shopId = ?");
        $stmt->execute([$newBal, $shopId]);

        createAccountTransaction($db, [
            'shopId' => $shopId,
            'accountBalanceId' => $acc['id'],
            'type' => 'manual_adjustment',
            'fromAccount' => '',
            'toAccount' => $account,
            'amount' => $amount,
            'description' => $description,
            'recordedBy' => $userId,
            'recordedByName' => $userName,
        ]);
    }
}

try {
    // ════════════════════════════════════════════════════════════════════
    // GET: Single stock purchase
    // ════════════════════════════════════════════════════════════════════
    if ($method === 'GET') {
        $stmt = $db->prepare("SELECT * FROM StockPurchase WHERE id = ?");
        $stmt->execute([$id]);
        $p = $stmt->fetch();

        if (!$p) {
            jsonError('Stock purchase not found', 404);
        }

        if (!userHasShopAccess($user, $p['shopId'])) {
            jsonError('Access denied', 403);
        }

        $items = json_decode($p['items'] ?? '[]', true) ?: [];
        $itemsPayments = json_decode($p['itemsPayments'] ?? '[]', true) ?: [];

        // Get edit history
        $stmt = $db->prepare("SELECT * FROM StockPurchaseEditHistory WHERE stockPurchaseId = ? ORDER BY date DESC");
        $stmt->execute([$id]);
        $editHistory = $stmt->fetchAll();

        // Get payments
        $stmt = $db->prepare("SELECT * FROM StockPurchasePayment WHERE stockPurchaseId = ? ORDER BY date DESC");
        $stmt->execute([$id]);
        $payments = $stmt->fetchAll();

        jsonSuccess([
            'id' => $p['id'],
            'shopId' => $p['shopId'],
            'purchaseDate' => formatDateFromDB($p['purchaseDate']),
            'deadline' => $p['deadline'] ? formatDateFromDB($p['deadline']) : null,
            'supplierName' => $p['supplierName'],
            'items' => $items,
            'itemsTotalAmount' => (float)$p['itemsTotalAmount'],
            'itemsPayments' => $itemsPayments,
            'itemsAmountPaid' => (float)$p['itemsAmountPaid'],
            'itemsBalance' => (float)$p['itemsBalance'],
            'itemsPaymentStatus' => $p['itemsPaymentStatus'],
            'invoiceReceipt' => $p['invoiceReceipt'] ?? '',
            'shippingCostName' => $p['shippingCostName'] ?? '',
            'shippingCostAmount' => (float)$p['shippingCostAmount'],
            'shippingCostPaidFrom' => $p['shippingCostPaidFrom'] ?? '',
            'shippingCostAmountPaid' => (float)$p['shippingCostAmountPaid'],
            'shippingCostBalance' => (float)$p['shippingCostBalance'],
            'shippingPaymentStatus' => $p['shippingPaymentStatus'],
            'recordedBy' => $p['recordedBy'],
            'recordedByName' => $p['recordedByName'],
            'createdAt' => formatDateFromDB($p['createdAt']),
            'updatedAt' => formatDateFromDB($p['updatedAt']),
            'editHistory' => array_map(function ($e) {
                return [
                    'id' => $e['id'],
                    'stockPurchaseId' => $e['stockPurchaseId'],
                    'editedBy' => $e['editedBy'],
                    'editedByName' => $e['editedByName'],
                    'previousValues' => $e['previousValues'],
                    'newValues' => $e['newValues'],
                    'changes' => $e['changes'],
                    'date' => formatDateFromDB($e['date']),
                ];
            }, $editHistory),
            'payments' => array_map(function ($pay) {
                return [
                    'id' => $pay['id'],
                    'stockPurchaseId' => $pay['stockPurchaseId'],
                    'paymentType' => $pay['paymentType'],
                    'amount' => (float)$pay['amount'],
                    'paymentMode' => $pay['paymentMode'],
                    'recordedBy' => $pay['recordedBy'],
                    'recordedByName' => $pay['recordedByName'],
                    'date' => formatDateFromDB($pay['date']),
                ];
            }, $payments),
        ]);
    }

    // ════════════════════════════════════════════════════════════════════
    // PUT: Update a stock purchase
    // ════════════════════════════════════════════════════════════════════
    if ($method === 'PUT') {
        if (!hasPermission($user, 'edit_product') && !hasPermission($user, 'receive_stock') && $user['role'] !== 'owner' && $user['role'] !== 'superadmin') {
            jsonError('No permission to edit stock purchases', 403);
        }

        $input = getJsonInput();
        $purchaseDate = $input['purchaseDate'] ?? null;
        $deadline = $input['deadline'] ?? null;
        $supplierName = $input['supplierName'] ?? null;
        $items = $input['items'] ?? null;
        $itemsPayments = $input['itemsPayments'] ?? null;
        $invoiceReceipt = $input['invoiceReceipt'] ?? null;
        $shippingCostName = $input['shippingCostName'] ?? null;
        $shippingCostAmount = $input['shippingCostAmount'] ?? null;
        $shippingCostPaidFrom = $input['shippingCostPaidFrom'] ?? null;
        $shippingCostAmountPaid = $input['shippingCostAmountPaid'] ?? null;
        $recordedBy = $input['recordedBy'] ?? null;
        $recordedByName = $input['recordedByName'] ?? null;

        // ── Find existing purchase ──
        $stmt = $db->prepare("SELECT * FROM StockPurchase WHERE id = ?");
        $stmt->execute([$id]);
        $existing = $stmt->fetch();

        if (!$existing) {
            jsonError('Stock purchase not found', 404);
        }

        if (!userHasShopAccess($user, $existing['shopId'])) {
            jsonError('Access denied', 403);
        }

        $db->beginTransaction();

        try {
            // ── Save previous values for edit history ──
            $previousValues = [];
            $newValuesRecord = [];
            $changes = [];

            // Compare fields
            if ($supplierName !== null && $supplierName !== $existing['supplierName']) {
                $previousValues['supplierName'] = $existing['supplierName'];
                $newValuesRecord['supplierName'] = $supplierName;
                $changes[] = 'supplierName';
            }
            if ($purchaseDate !== null) {
                $existingDate = formatDateFromDB($existing['purchaseDate']);
                $newDate = (new DateTime($purchaseDate))->format('c');
                if ($existingDate !== $newDate) {
                    $previousValues['purchaseDate'] = $existingDate;
                    $newValuesRecord['purchaseDate'] = $newDate;
                    $changes[] = 'purchaseDate';
                }
            }
            if ($deadline !== null) {
                $existingDeadline = $existing['deadline'] ? formatDateFromDB($existing['deadline']) : null;
                $newDeadline = $deadline ? (new DateTime($deadline))->format('c') : null;
                if ($existingDeadline !== $newDeadline) {
                    $previousValues['deadline'] = $existingDeadline;
                    $newValuesRecord['deadline'] = $newDeadline;
                    $changes[] = 'deadline';
                }
            }
            if ($invoiceReceipt !== null && $invoiceReceipt !== $existing['invoiceReceipt']) {
                $previousValues['invoiceReceipt'] = $existing['invoiceReceipt'];
                $newValuesRecord['invoiceReceipt'] = $invoiceReceipt;
                $changes[] = 'invoiceReceipt';
            }
            if ($shippingCostName !== null && $shippingCostName !== $existing['shippingCostName']) {
                $previousValues['shippingCostName'] = $existing['shippingCostName'];
                $newValuesRecord['shippingCostName'] = $shippingCostName;
                $changes[] = 'shippingCostName';
            }
            if ($shippingCostPaidFrom !== null && $shippingCostPaidFrom !== $existing['shippingCostPaidFrom']) {
                $previousValues['shippingCostPaidFrom'] = $existing['shippingCostPaidFrom'];
                $newValuesRecord['shippingCostPaidFrom'] = $shippingCostPaidFrom;
                $changes[] = 'shippingCostPaidFrom';
            }

            // ── Parse items & payments ──
            $itemsList = $items
                ? (is_string($items) ? (json_decode($items, true) ?: []) : $items)
                : (json_decode($existing['items'] ?? '[]', true) ?: []);

            $itemsPaymentsList = $itemsPayments
                ? (is_string($itemsPayments) ? (json_decode($itemsPayments, true) ?: []) : $itemsPayments)
                : (json_decode($existing['itemsPayments'] ?? '[]', true) ?: []);

            // Track items changes
            if ($items !== null) {
                $existingItems = $existing['items'] ?? '[]';
                $newItemsStr = is_string($items) ? $items : json_encode($items);
                if ($existingItems !== $newItemsStr) {
                    $previousValues['items'] = $existingItems;
                    $newValuesRecord['items'] = $newItemsStr;
                    $changes[] = 'items';
                }
            }

            if ($itemsPayments !== null) {
                $existingPayments = $existing['itemsPayments'] ?? '[]';
                $newPaymentsStr = is_string($itemsPayments) ? $itemsPayments : json_encode($itemsPayments);
                if ($existingPayments !== $newPaymentsStr) {
                    $previousValues['itemsPayments'] = $existingPayments;
                    $newValuesRecord['itemsPayments'] = $newPaymentsStr;
                    $changes[] = 'itemsPayments';
                }
            }

            // ── Recalculate totals ──
            $itemsTotalAmount = 0;
            foreach ($itemsList as $item) {
                $itemsTotalAmount += (float)($item['totalPrice'] ?? 0);
            }
            $itemsAmountPaid = 0;
            foreach ($itemsPaymentsList as $p) {
                $itemsAmountPaid += (float)($p['amount'] ?? 0);
            }
            $itemsBalance = $itemsTotalAmount - $itemsAmountPaid;
            $itemsPaymentStatus = spGetPaymentStatus($itemsTotalAmount, $itemsAmountPaid);

            $shippingCost = $shippingCostAmount !== null ? (float)$shippingCostAmount : (float)$existing['shippingCostAmount'];
            $shippingPaid = $shippingCostAmountPaid !== null ? (float)$shippingCostAmountPaid : (float)$existing['shippingCostAmountPaid'];
            $shippingCostBalance = $shippingCost - $shippingPaid;
            $shippingPaymentStatus = spGetPaymentStatus($shippingCost, $shippingPaid);

            // Track calculated field changes
            if ($itemsTotalAmount !== (float)$existing['itemsTotalAmount']) {
                $previousValues['itemsTotalAmount'] = (float)$existing['itemsTotalAmount'];
                $newValuesRecord['itemsTotalAmount'] = $itemsTotalAmount;
                $changes[] = 'itemsTotalAmount';
            }
            if ($itemsAmountPaid !== (float)$existing['itemsAmountPaid']) {
                $previousValues['itemsAmountPaid'] = (float)$existing['itemsAmountPaid'];
                $newValuesRecord['itemsAmountPaid'] = $itemsAmountPaid;
                $changes[] = 'itemsAmountPaid';
            }
            if ($itemsBalance !== (float)$existing['itemsBalance']) {
                $previousValues['itemsBalance'] = (float)$existing['itemsBalance'];
                $newValuesRecord['itemsBalance'] = $itemsBalance;
                $changes[] = 'itemsBalance';
            }
            if ($itemsPaymentStatus !== $existing['itemsPaymentStatus']) {
                $previousValues['itemsPaymentStatus'] = $existing['itemsPaymentStatus'];
                $newValuesRecord['itemsPaymentStatus'] = $itemsPaymentStatus;
                $changes[] = 'itemsPaymentStatus';
            }
            if ($shippingCost !== (float)$existing['shippingCostAmount']) {
                $previousValues['shippingCostAmount'] = (float)$existing['shippingCostAmount'];
                $newValuesRecord['shippingCostAmount'] = $shippingCost;
                $changes[] = 'shippingCostAmount';
            }
            if ($shippingPaid !== (float)$existing['shippingCostAmountPaid']) {
                $previousValues['shippingCostAmountPaid'] = (float)$existing['shippingCostAmountPaid'];
                $newValuesRecord['shippingCostAmountPaid'] = $shippingPaid;
                $changes[] = 'shippingCostAmountPaid';
            }
            if ($shippingCostBalance !== (float)$existing['shippingCostBalance']) {
                $previousValues['shippingCostBalance'] = (float)$existing['shippingCostBalance'];
                $newValuesRecord['shippingCostBalance'] = $shippingCostBalance;
                $changes[] = 'shippingCostBalance';
            }
            if ($shippingPaymentStatus !== $existing['shippingPaymentStatus']) {
                $previousValues['shippingPaymentStatus'] = $existing['shippingPaymentStatus'];
                $newValuesRecord['shippingPaymentStatus'] = $shippingPaymentStatus;
                $changes[] = 'shippingPaymentStatus';
            }

            // ── Handle account balance adjustments ──
            // Reverse old item payments deductions
            $oldItemsPayments = json_decode($existing['itemsPayments'] ?? '[]', true) ?: [];
            foreach ($oldItemsPayments as $payment) {
                $account = strtolower($payment['paidFrom'] ?? '');
                if (in_array($account, ['cash', 'mpesa', 'bank']) && (float)($payment['amount'] ?? 0) > 0) {
                    spRestoreToAccount(
                        $existing['shopId'], $account, (float)$payment['amount'],
                        "Stock purchase edit reversal (items) - " . ($existing['supplierName'] ?: 'Unknown'),
                        $user['id'], $user['fullName'] ?? $user['username']
                    );
                }
            }

            // Reverse old shipping cost deduction
            if ((float)$existing['shippingCostAmountPaid'] > 0 && $existing['shippingCostPaidFrom']) {
                $oldShippingAccount = strtolower($existing['shippingCostPaidFrom']);
                if (in_array($oldShippingAccount, ['cash', 'mpesa', 'bank'])) {
                    spRestoreToAccount(
                        $existing['shopId'], $oldShippingAccount, (float)$existing['shippingCostAmountPaid'],
                        "Stock purchase edit reversal (shipping) - " . ($existing['shippingCostName'] ?: $existing['supplierName'] ?: 'Unknown'),
                        $user['id'], $user['fullName'] ?? $user['username']
                    );
                }
            }

            // Apply new item payments deductions
            $effectiveRecordedBy = $recordedBy ?: $user['id'];
            $effectiveRecordedByName = $recordedByName ?: ($user['fullName'] ?? $user['username']);

            foreach ($itemsPaymentsList as $payment) {
                $account = strtolower($payment['paidFrom'] ?? '');
                if (in_array($account, ['cash', 'mpesa', 'bank']) && (float)($payment['amount'] ?? 0) > 0) {
                    spDeductFromAccount(
                        $existing['shopId'], $account, (float)$payment['amount'],
                        "Stock purchase items - " . ($supplierName ?: $existing['supplierName'] ?: 'Unknown supplier'),
                        $id, $effectiveRecordedBy, $effectiveRecordedByName
                    );
                }
            }

            // Apply new shipping cost deduction
            if ($shippingPaid > 0 && $shippingCostPaidFrom) {
                $newShippingAccount = strtolower($shippingCostPaidFrom);
                if (in_array($newShippingAccount, ['cash', 'mpesa', 'bank'])) {
                    spDeductFromAccount(
                        $existing['shopId'], $newShippingAccount, $shippingPaid,
                        "Stock purchase shipping - " . ($shippingCostName ?: $existing['shippingCostName'] ?: $supplierName ?: 'Unknown'),
                        $id, $effectiveRecordedBy, $effectiveRecordedByName
                    );
                }
            }

            // ── Update the purchase ──
            $effectiveSupplierName = $supplierName ?? $existing['supplierName'];
            $effectivePurchaseDate = $purchaseDate ?? $existing['purchaseDate'];
            $effectiveDeadline = $deadline !== null ? ($deadline ?: null) : $existing['deadline'];
            $effectiveInvoiceReceipt = $invoiceReceipt ?? $existing['invoiceReceipt'];
            $effectiveShippingCostName = $shippingCostName ?? $existing['shippingCostName'];
            $effectiveShippingCostPaidFrom = $shippingCostPaidFrom ?? $existing['shippingCostPaidFrom'];

            $stmt = $db->prepare(
                "UPDATE StockPurchase SET
                    purchaseDate = ?, deadline = ?, supplierName = ?,
                    items = ?, itemsTotalAmount = ?, itemsPayments = ?,
                    itemsAmountPaid = ?, itemsBalance = ?, itemsPaymentStatus = ?,
                    invoiceReceipt = ?, shippingCostName = ?, shippingCostAmount = ?,
                    shippingCostPaidFrom = ?, shippingCostAmountPaid = ?,
                    shippingCostBalance = ?, shippingPaymentStatus = ?,
                    updatedAt = NOW()
                 WHERE id = ?"
            );
            $stmt->execute([
                $effectivePurchaseDate, $effectiveDeadline, $effectiveSupplierName,
                json_encode($itemsList), $itemsTotalAmount, json_encode($itemsPaymentsList),
                $itemsAmountPaid, $itemsBalance, $itemsPaymentStatus,
                $effectiveInvoiceReceipt, $effectiveShippingCostName, $shippingCost,
                $effectiveShippingCostPaidFrom, $shippingPaid,
                $shippingCostBalance, $shippingPaymentStatus,
                $id,
            ]);

            // ── Sync StockPurchasePayment records ──
            $paymentsChanged = $itemsPayments !== null || $shippingCostAmountPaid !== null;
            if ($paymentsChanged) {
                // Delete all existing StockPurchasePayment records
                $stmt = $db->prepare("DELETE FROM StockPurchasePayment WHERE stockPurchaseId = ?");
                $stmt->execute([$id]);

                // Recreate from itemsPaymentsList
                foreach ($itemsPaymentsList as $payment) {
                    $payAmt = (float)($payment['amount'] ?? 0);
                    if ($payAmt > 0) {
                        $stmt = $db->prepare(
                            "INSERT INTO StockPurchasePayment (id, shopId, stockPurchaseId, paymentType, amount, paymentMode, date, recordedBy, recordedByName)
                             VALUES (?, ?, ?, 'items', ?, ?, ?, ?, ?)"
                        );
                        $stmt->execute([
                            generateId(), $existing['shopId'], $id, $payAmt,
                            strtolower($payment['paidFrom'] ?? 'cash'),
                            $effectivePurchaseDate, $existing['recordedBy'], $existing['recordedByName'] ?: 'System',
                        ]);
                    }
                }

                // If itemsAmountPaid > sum of itemsPaymentsList, create record for subsequent payments
                $initialItemsSum = 0;
                foreach ($itemsPaymentsList as $p) {
                    $initialItemsSum += (float)($p['amount'] ?? 0);
                }
                $subsequentItems = $itemsAmountPaid - $initialItemsSum;
                if ($subsequentItems > 0.01) {
                    $stmt = $db->prepare(
                        "INSERT INTO StockPurchasePayment (id, shopId, stockPurchaseId, paymentType, amount, paymentMode, date, recordedBy, recordedByName)
                         VALUES (?, ?, ?, 'items', ?, 'cash', ?, ?, ?)"
                    );
                    $stmt->execute([
                        generateId(), $existing['shopId'], $id, round($subsequentItems, 2),
                        $effectivePurchaseDate, $existing['recordedBy'], $existing['recordedByName'] ?: 'System',
                    ]);
                }

                // Recreate shipping payment record
                if ($shippingPaid > 0) {
                    $stmt = $db->prepare(
                        "INSERT INTO StockPurchasePayment (id, shopId, stockPurchaseId, paymentType, amount, paymentMode, date, recordedBy, recordedByName)
                         VALUES (?, ?, ?, 'shipping', ?, ?, ?, ?, ?)"
                    );
                    $stmt->execute([
                        generateId(), $existing['shopId'], $id, $shippingPaid,
                        strtolower($effectiveShippingCostPaidFrom ?: 'cash'),
                        $effectivePurchaseDate, $existing['recordedBy'], $existing['recordedByName'] ?: 'System',
                    ]);
                }
            }

            // ── Create edit history record if there were changes ──
            if (count($changes) > 0) {
                $stmt = $db->prepare(
                    "INSERT INTO StockPurchaseEditHistory (id, shopId, stockPurchaseId, editedBy, editedByName, previousValues, newValues, changes, date)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())"
                );
                $stmt->execute([
                    generateId(),
                    $existing['shopId'],
                    $id,
                    $user['id'],
                    $user['fullName'] ?? $user['username'],
                    json_encode($previousValues),
                    json_encode($newValuesRecord),
                    json_encode($changes),
                ]);
            }

            // ── Activity log ──
            logActivity($db, $existing['shopId'], $user['id'], 'edit_stock_purchase',
                "Edited stock purchase: {$effectiveSupplierName}");

            $db->commit();

            // Fetch updated purchase
            $stmt = $db->prepare("SELECT * FROM StockPurchase WHERE id = ?");
            $stmt->execute([$id]);
            $updated = $stmt->fetch();

            jsonSuccess([
                'id' => $updated['id'],
                'shopId' => $updated['shopId'],
                'purchaseDate' => formatDateFromDB($updated['purchaseDate']),
                'deadline' => $updated['deadline'] ? formatDateFromDB($updated['deadline']) : null,
                'supplierName' => $updated['supplierName'],
                'items' => json_decode($updated['items'] ?? '[]', true) ?: [],
                'itemsTotalAmount' => (float)$updated['itemsTotalAmount'],
                'itemsPayments' => json_decode($updated['itemsPayments'] ?? '[]', true) ?: [],
                'itemsAmountPaid' => (float)$updated['itemsAmountPaid'],
                'itemsBalance' => (float)$updated['itemsBalance'],
                'itemsPaymentStatus' => $updated['itemsPaymentStatus'],
                'invoiceReceipt' => $updated['invoiceReceipt'],
                'shippingCostName' => $updated['shippingCostName'] ?? '',
                'shippingCostAmount' => (float)$updated['shippingCostAmount'],
                'shippingCostPaidFrom' => $updated['shippingCostPaidFrom'] ?? '',
                'shippingCostAmountPaid' => (float)$updated['shippingCostAmountPaid'],
                'shippingCostBalance' => (float)$updated['shippingCostBalance'],
                'shippingPaymentStatus' => $updated['shippingPaymentStatus'],
                'recordedBy' => $updated['recordedBy'],
                'recordedByName' => $updated['recordedByName'],
                'createdAt' => formatDateFromDB($updated['createdAt']),
                'updatedAt' => formatDateFromDB($updated['updatedAt']),
            ]);
        } catch (Throwable $e) {
            if ($db->inTransaction()) $db->rollBack();
            throw $e;
        }
    }

    // ════════════════════════════════════════════════════════════════════
    // DELETE: Delete a stock purchase
    // ════════════════════════════════════════════════════════════════════
    if ($method === 'DELETE') {
        if (!hasPermission($user, 'delete_product') && $user['role'] !== 'owner' && $user['role'] !== 'superadmin') {
            jsonError('No permission to delete stock purchases', 403);
        }

        $shopId = getQueryParam('shopId');

        if (!$shopId) {
            jsonError('shopId is required');
        }

        $stmt = $db->prepare("SELECT * FROM StockPurchase WHERE id = ?");
        $stmt->execute([$id]);
        $existing = $stmt->fetch();

        if (!$existing) {
            jsonError('Stock purchase not found', 404);
        }

        if ($existing['shopId'] !== $shopId) {
            jsonError('Stock purchase does not belong to this shop', 403);
        }

        if (!userHasShopAccess($user, $shopId)) {
            jsonError('Access denied', 403);
        }

        $db->beginTransaction();

        try {
            // ── Reverse item payments deductions ──
            try {
                $oldItemsPayments = json_decode($existing['itemsPayments'] ?? '[]', true) ?: [];
                foreach ($oldItemsPayments as $payment) {
                    $account = strtolower($payment['paidFrom'] ?? '');
                    if (in_array($account, ['cash', 'mpesa', 'bank']) && (float)($payment['amount'] ?? 0) > 0) {
                        spRestoreToAccount(
                            $shopId, $account, (float)$payment['amount'],
                            "Stock purchase deleted - reversal (items): " . ($existing['supplierName'] ?: 'Unknown'),
                            $user['id'], $user['fullName'] ?? $user['username']
                        );
                    }
                }
            } catch (Throwable $err) {
                error_log('Failed to reverse item payment deductions: ' . $err->getMessage());
            }

            // ── Reverse shipping cost deduction ──
            try {
                if ((float)$existing['shippingCostAmountPaid'] > 0 && $existing['shippingCostPaidFrom']) {
                    $shippingAccount = strtolower($existing['shippingCostPaidFrom']);
                    if (in_array($shippingAccount, ['cash', 'mpesa', 'bank'])) {
                        spRestoreToAccount(
                            $shopId, $shippingAccount, (float)$existing['shippingCostAmountPaid'],
                            "Stock purchase deleted - reversal (shipping): " . ($existing['shippingCostName'] ?: $existing['supplierName'] ?: 'Unknown'),
                            $user['id'], $user['fullName'] ?? $user['username']
                        );
                    }
                }
            } catch (Throwable $err) {
                error_log('Failed to reverse shipping cost deduction: ' . $err->getMessage());
            }

            // ─── Snapshot for Recovery Bin ───
            try {
                $stmt = $db->prepare("SELECT * FROM StockPurchaseEditHistory WHERE stockPurchaseId = ?");
                $stmt->execute([$id]);
                $editHistory = $stmt->fetchAll();

                $stmt = $db->prepare("SELECT * FROM StockPurchasePayment WHERE stockPurchaseId = ?");
                $stmt->execute([$id]);
                $payments = $stmt->fetchAll();

                $snapshotData = [
                    'id' => $existing['id'],
                    'shopId' => $existing['shopId'],
                    'purchaseDate' => formatDateFromDB($existing['purchaseDate']),
                    'deadline' => $existing['deadline'] ? formatDateFromDB($existing['deadline']) : null,
                    'supplierName' => $existing['supplierName'],
                    'items' => $existing['items'],
                    'itemsTotalAmount' => (float)$existing['itemsTotalAmount'],
                    'itemsPayments' => $existing['itemsPayments'],
                    'itemsAmountPaid' => (float)$existing['itemsAmountPaid'],
                    'itemsBalance' => (float)$existing['itemsBalance'],
                    'itemsPaymentStatus' => $existing['itemsPaymentStatus'],
                    'invoiceReceipt' => $existing['invoiceReceipt'],
                    'shippingCostName' => $existing['shippingCostName'],
                    'shippingCostAmount' => (float)$existing['shippingCostAmount'],
                    'shippingCostPaidFrom' => $existing['shippingCostPaidFrom'],
                    'shippingCostAmountPaid' => (float)$existing['shippingCostAmountPaid'],
                    'shippingCostBalance' => (float)$existing['shippingCostBalance'],
                    'shippingPaymentStatus' => $existing['shippingPaymentStatus'],
                    'recordedBy' => $existing['recordedBy'],
                    'recordedByName' => $existing['recordedByName'],
                    'createdAt' => formatDateFromDB($existing['createdAt']),
                    'updatedAt' => formatDateFromDB($existing['updatedAt']),
                    'stockPurchaseEditHistory' => array_map(function ($h) {
                        return [
                            'id' => $h['id'],
                            'shopId' => $h['shopId'],
                            'stockPurchaseId' => $h['stockPurchaseId'],
                            'editedBy' => $h['editedBy'],
                            'editedByName' => $h['editedByName'],
                            'previousValues' => $h['previousValues'],
                            'newValues' => $h['newValues'],
                            'changes' => $h['changes'],
                            'date' => formatDateFromDB($h['date']),
                        ];
                    }, $editHistory),
                    'stockPurchasePayment' => array_map(function ($p) {
                        return [
                            'id' => $p['id'],
                            'shopId' => $p['shopId'],
                            'stockPurchaseId' => $p['stockPurchaseId'],
                            'paymentType' => $p['paymentType'],
                            'amount' => (float)$p['amount'],
                            'paymentMode' => $p['paymentMode'],
                            'date' => formatDateFromDB($p['date']),
                            'recordedBy' => $p['recordedBy'],
                            'recordedByName' => $p['recordedByName'],
                        ];
                    }, $payments),
                ];

                snapshotForRecovery($db, $existing['shopId'], 'stock_purchase', $id, $snapshotData,
                    $user['id'], $user['fullName'] ?? $user['username']);
            } catch (Throwable $snapErr) {
                error_log('Failed to snapshot stock purchase for recovery: ' . $snapErr->getMessage());
            }

            // ── Delete associated records ──
            $stmt = $db->prepare("DELETE FROM StockPurchaseEditHistory WHERE stockPurchaseId = ?");
            $stmt->execute([$id]);

            $stmt = $db->prepare("DELETE FROM StockPurchasePayment WHERE stockPurchaseId = ?");
            $stmt->execute([$id]);

            $stmt = $db->prepare("DELETE FROM StockPurchase WHERE id = ?");
            $stmt->execute([$id]);

            // ── Activity log ──
            logActivity($db, $shopId, $user['id'], 'delete_stock_purchase',
                "Deleted stock purchase: " . ($existing['supplierName'] ?: 'Unknown') . " - KSh " . number_format((float)$existing['itemsTotalAmount']));

            $db->commit();

            jsonSuccess(['message' => 'Stock purchase deleted successfully']);
        } catch (Throwable $e) {
            if ($db->inTransaction()) $db->rollBack();
            throw $e;
        }
    }

} catch (Throwable $error) {
    error_log('Stock purchase detail endpoint error: ' . $error->getMessage());
    jsonError('Failed to process stock purchase', 500);
}