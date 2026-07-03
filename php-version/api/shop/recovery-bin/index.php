<?php
/**
 * GET    /api/shop/recovery-bin — List deleted items with computed fields
 * POST   /api/shop/recovery-bin — Restore a deleted item
 * DELETE /api/shop/recovery-bin — Permanently delete a deleted item
 */
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];

// ── Helper: deduct from an account balance ──
function deductFromAccount(PDO $db, string $shopId, string $account, float $amount,
    string $txType, string $description, string $referenceId, string $userId, string $userName): void {
    $field = accountField($account);
    if (!$field || $amount <= 0) return;

    $acc = getOrCreateAccountBalance($db, $shopId);
    $currentBal = (float)$acc[$field];
    $newBal = max(0, $currentBal - $amount);
    updateAccountBalance($db, $shopId, $field, $newBal);

    createAccountTransaction($db, [
        'shopId'           => $shopId,
        'accountBalanceId' => $acc['id'],
        'type'             => $txType,
        'fromAccount'      => $account,
        'toAccount'        => '',
        'amount'           => $amount,
        'description'      => $description,
        'referenceId'      => $referenceId,
        'recordedBy'       => $userId,
        'recordedByName'   => $userName,
    ]);
}

// ── Helper: parse a date string into MySQL format ──
function parseDateFieldToMySQL($val): ?string {
    if (!$val) return null;
    try {
        $dt = new DateTime($val);
        return $dt->format('Y-m-d H:i:s');
    } catch (Throwable $e) {
        return null;
    }
}

// ── Helper: restore stock deduction ──
function restoreStockDeduction(PDO $db, string $shopId, ?string $stockId, float $quantity, string $itemName): void {
    if (!$stockId) return;
    $stmt = $db->prepare("SELECT * FROM Stock WHERE id = ? AND shopId = ?");
    $stmt->execute([$stockId, $shopId]);
    $stockItem = $stmt->fetch();
    if ($stockItem) {
        $newQty = max(0, (float)$stockItem['quantity'] - $quantity);
        $stmt = $db->prepare("UPDATE Stock SET quantity = ? WHERE id = ?");
        $stmt->execute([$newQty, $stockId]);

        $id = generateId();
        $stmt = $db->prepare(
            "INSERT INTO StockHistory (id, shopId, stockId, action, quantity, details, editedBy, editedByName, date)
             VALUES (?, ?, ?, 'sale', ?, ?, 'system', 'Recovery Bin', NOW())"
        );
        $stmt->execute([$id, $shopId, $stockId, -$quantity, "Restored from recovery bin (sale restored): {$itemName} x{$quantity}"]);
    }
}

// ═══════════════════════════════════════════════════════════════════════════
// GET — List deleted items
// ═══════════════════════════════════════════════════════════════════════════
if ($method === 'GET') {
    $user = authenticate();
    if (!$user) jsonError('Unauthorized', 401);

    $shopId = getQueryParam('shopId');
    $type   = getQueryParam('type');
    if (!$shopId) jsonError('shopId is required');
    if (!userHasShopAccess($user, $shopId)) jsonError('Access denied', 403);

    $page  = max(1, (int)(getQueryParam('page') ?? '1'));
    $limit = min(1000, (int)(getQueryParam('limit') ?? '500'));
    $offset = ($page - 1) * $limit;

    $db = getDB();

    // Deleted history tab
    if ($type === 'deleted_history') {
        $stmt = $db->prepare(
            "SELECT * FROM DeletedItem WHERE shopId = ? AND permanentlyDeleted = 1 ORDER BY permanentlyDeletedAt DESC"
        );
        $stmt->execute([$shopId]);
        $allItems = $stmt->fetchAll();

        $paged = array_slice($allItems, $offset, $limit);
        $result = array_map(function ($item) {
            return [
                'id'                    => $item['id'],
                'recordType'            => $item['recordType'],
                'recordId'              => $item['recordId'],
                'recordData'            => $item['recordData'],
                'deletedBy'             => $item['deletedBy'],
                'deletedByName'         => $item['deletedByName'],
                'deletedAt'             => formatDateFromDB($item['deletedAt']),
                'permanentlyDeletedAt'  => formatDateFromDB($item['permanentlyDeletedAt']),
                'permanentlyDeletedBy'  => $item['permanentlyDeletedBy'] ?? null,
                'permanentlyDeletedByName' => $item['permanentlyDeletedByName'] ?? null,
            ];
        }, $paged);

        $stmt = $db->prepare("SELECT COUNT(*) as cnt FROM DeletedItem WHERE shopId = ? AND permanentlyDeleted = 1");
        $stmt->execute([$shopId]);
        $count = (int)$stmt->fetch()['cnt'];

        jsonSuccess(['items' => $result, 'counts' => ['deleted_history' => $count]]);
        exit;
    }

    // Normal recovery bin
    $stmt = $db->prepare(
        "SELECT * FROM DeletedItem WHERE shopId = ? AND permanentlyDeleted = 0 ORDER BY deletedAt DESC"
    );
    $stmt->execute([$shopId]);
    $allItems = $stmt->fetchAll();

    // Filter by type
    if ($type && $type !== 'all') {
        $allItems = array_filter($allItems, fn($i) => $i['recordType'] === $type);
    }

    $allItemsArr = array_values($allItems);
    $paged = array_slice($allItemsArr, $offset, $limit);

    $now = new DateTime();
    $result = [];
    foreach ($paged as $item) {
        $deletedAt = new DateTime($item['deletedAt']);
        $diffMs = $now->getTimestamp() - $deletedAt->getTimestamp();
        $diffDays = $diffMs / 86400;
        $daysRemaining = max(0, 7 - $diffDays);

        $status = 'safe';
        if ($daysRemaining < 1) $status = 'expiring';
        elseif ($daysRemaining < 3) $status = 'warning';

        $result[] = [
            'id'            => $item['id'],
            'recordType'    => $item['recordType'],
            'recordId'      => $item['recordId'],
            'recordData'    => $item['recordData'],
            'deletedBy'     => $item['deletedBy'],
            'deletedByName' => $item['deletedByName'],
            'deletedAt'     => formatDateFromDB($item['deletedAt']),
            'daysRemaining' => round($daysRemaining * 10) / 10,
            'status'        => $status,
        ];
    }

    // Counts from all non-perm-deleted items
    $stmt = $db->prepare(
        "SELECT * FROM DeletedItem WHERE shopId = ? AND permanentlyDeleted = 0 ORDER BY deletedAt DESC"
    );
    $stmt->execute([$shopId]);
    $allForCounts = $stmt->fetchAll();

    $counts = [
        'all'            => count($allForCounts),
        'sale'           => count(array_filter($allForCounts, fn($i) => $i['recordType'] === 'sale')),
        'stock'          => count(array_filter($allForCounts, fn($i) => $i['recordType'] === 'stock')),
        'expense'        => count(array_filter($allForCounts, fn($i) => $i['recordType'] === 'expense')),
        'stock_purchase' => count(array_filter($allForCounts, fn($i) => $i['recordType'] === 'stock_purchase')),
        'credit_sale'    => count(array_filter($allForCounts, fn($i) => $i['recordType'] === 'credit_sale')),
        'cash_credit'    => count(array_filter($allForCounts, fn($i) => $i['recordType'] === 'cash_credit')),
    ];

    jsonSuccess(['items' => $result, 'counts' => $counts]);
    exit;
}

// ═══════════════════════════════════════════════════════════════════════════
// POST — Restore a deleted item
// ═══════════════════════════════════════════════════════════════════════════
if ($method === 'POST') {
    $user = authenticate();
    if (!$user) jsonError('Unauthorized', 401);

    $input = getJsonInput();
    $id     = $input['id'] ?? '';
    $shopId = $input['shopId'] ?? '';
    if (!$id || !$shopId) jsonError('id and shopId are required');
    if (!userHasShopAccess($user, $shopId)) jsonError('Access denied', 403);

    $db = getDB();

    $stmt = $db->prepare("SELECT * FROM DeletedItem WHERE id = ?");
    $stmt->execute([$id]);
    $deletedItem = $stmt->fetch();
    if (!$deletedItem || $deletedItem['shopId'] !== $shopId) jsonError('Deleted item not found', 404);

    $recordData = json_decode($deletedItem['recordData'], true) ?: [];
    $userName = $user['fullName'] ?: $user['username'];

    switch ($deletedItem['recordType']) {
        case 'sale': {
            $d = $recordData;
            $stmt = $db->prepare(
                "INSERT INTO Sale (id, shopId, stockId, itemName, quantity, unitPrice, totalPrice, paymentMode, soldBy, soldByName, receiptNo, date)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
            );
            $stmt->execute([
                $d['id'], $shopId, $d['stockId'] ?? null, $d['itemName'],
                (float)($d['quantity'] ?? 1), (float)($d['unitPrice'] ?? 0), (float)($d['totalPrice'] ?? 0),
                $d['paymentMode'] ?? 'cash', $d['soldBy'], $d['soldByName'] ?? '',
                $d['receiptNo'] ?? '', parseDateFieldToMySQL($d['date'] ?? null) ?? nowDb()
            ]);

            // Restore edit history
            foreach (($d['editHistory'] ?? []) as $eh) {
                $stmt = $db->prepare(
                    "INSERT INTO SaleEditHistory (id, saleId, editedBy, editedByName, previousQty, previousTotalPrice, previousPaymentMode, newQty, newTotalPrice, newPaymentMode, date)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
                );
                $stmt->execute([
                    $eh['id'], $d['id'], $eh['editedBy'], $eh['editedByName'] ?? '',
                    $eh['previousQty'] ?? null, $eh['previousTotalPrice'] ?? null, $eh['previousPaymentMode'] ?? null,
                    $eh['newQty'] ?? null, $eh['newTotalPrice'] ?? null, $eh['newPaymentMode'] ?? null,
                    parseDateFieldToMySQL($eh['date'] ?? null) ?? nowDb()
                ]);
            }

            // Re-apply stock deduction
            if (!empty($d['stockId'])) {
                restoreStockDeduction($db, $shopId, $d['stockId'], (float)($d['quantity'] ?? 0), $d['itemName']);
            }

            // Re-apply account balance addition
            if (!empty($d['paymentMode']) && !empty($d['totalPrice'])) {
                $pm = $d['paymentMode'];
                $tp = (float)$d['totalPrice'];
                $field = accountField($pm);
                if ($field) {
                    $acc = getOrCreateAccountBalance($db, $shopId);
                    $newBal = (float)$acc[$field] + $tp;
                    updateAccountBalance($db, $shopId, $field, $newBal);
                    createAccountTransaction($db, [
                        'shopId' => $shopId, 'accountBalanceId' => $acc['id'],
                        'type' => 'sale_income', 'fromAccount' => 'external', 'toAccount' => $pm,
                        'amount' => $tp,
                        'description' => "Restored from recovery bin - Sale: {$d['itemName']}",
                        'referenceId' => $d['id'], 'recordedBy' => $user['id'], 'recordedByName' => $userName,
                    ]);
                }
            }
            break;
        }

        case 'stock': {
            $d = $recordData;
            $stmt = $db->prepare(
                "INSERT INTO Stock (id, shopId, name, buyingPrice, sellingPrice, quantity, threshold, expiryDate, expiryReminder, expiryReminderDate, dateAdded)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
            );
            $stmt->execute([
                $d['id'], $shopId, $d['name'],
                (float)($d['buyingPrice'] ?? 0), (float)($d['sellingPrice'] ?? 0),
                (float)($d['quantity'] ?? 0), (float)($d['threshold'] ?? 5),
                parseDateFieldToMySQL($d['expiryDate'] ?? null),
                $d['expiryReminder'] ?? '',
                parseDateFieldToMySQL($d['expiryReminderDate'] ?? null),
                parseDateFieldToMySQL($d['dateAdded'] ?? null) ?? nowDb()
            ]);

            // Restore stock history
            foreach (($d['stockHistory'] ?? []) as $sh) {
                $stmt = $db->prepare(
                    "INSERT INTO StockHistory (id, shopId, stockId, action, quantity, previousValues, details, editedBy, editedByName, date)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
                );
                $stmt->execute([
                    $sh['id'], $shopId, $d['id'], $sh['action'] ?? '', (float)($sh['quantity'] ?? 0),
                    $sh['previousValues'] ?? '', $sh['details'] ?? '',
                    $sh['editedBy'] ?? '', $sh['editedByName'] ?? '',
                    parseDateFieldToMySQL($sh['date'] ?? null) ?? nowDb()
                ]);
            }
            break;
        }

        case 'expense': {
            $d = $recordData;
            $stmt = $db->prepare(
                "INSERT INTO Expense (id, shopId, expenseType, person, authorizedBy, reason, amount, paidFrom, date, postedBy, postedByName, saveAsUsual)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
            );
            $stmt->execute([
                $d['id'], $shopId, $d['expenseType'] ?? 'daily', $d['person'] ?? '',
                $d['authorizedBy'] ?? '', $d['reason'] ?? '', (float)($d['amount'] ?? 0),
                $d['paidFrom'] ?? 'cash', parseDateFieldToMySQL($d['date'] ?? null) ?? nowDb(),
                $d['postedBy'], $d['postedByName'] ?? '', !empty($d['saveAsUsual']) ? 1 : 0
            ]);

            // Re-deduct from account balance
            if (!empty($d['paidFrom']) && !empty($d['amount'])) {
                deductFromAccount($db, $shopId, $d['paidFrom'], (float)$d['amount'],
                    'expense_payment', "Restored from recovery bin - Expense: {$d['reason']}",
                    $d['id'], $user['id'], $userName);
            }
            break;
        }

        case 'stock_purchase': {
            $d = $recordData;
            $stmt = $db->prepare(
                "INSERT INTO StockPurchase (id, shopId, purchaseDate, deadline, supplierName, items, itemsTotalAmount, itemsPayments, itemsAmountPaid, itemsBalance, itemsPaymentStatus, invoiceReceipt, shippingCostName, shippingCostAmount, shippingCostPaidFrom, shippingCostAmountPaid, shippingCostBalance, shippingPaymentStatus, recordedBy, recordedByName)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
            );
            $stmt->execute([
                $d['id'], $shopId,
                parseDateFieldToMySQL($d['purchaseDate'] ?? null) ?? nowDb(),
                parseDateFieldToMySQL($d['deadline'] ?? null),
                $d['supplierName'] ?? '',
                is_string($d['items'] ?? null) ? $d['items'] : json_encode($d['items'] ?? []),
                (float)($d['itemsTotalAmount'] ?? 0),
                is_string($d['itemsPayments'] ?? null) ? $d['itemsPayments'] : json_encode($d['itemsPayments'] ?? []),
                (float)($d['itemsAmountPaid'] ?? 0),
                (float)($d['itemsBalance'] ?? 0),
                $d['itemsPaymentStatus'] ?? 'unpaid',
                $d['invoiceReceipt'] ?? '',
                $d['shippingCostName'] ?? '',
                (float)($d['shippingCostAmount'] ?? 0),
                $d['shippingCostPaidFrom'] ?? '',
                (float)($d['shippingCostAmountPaid'] ?? 0),
                (float)($d['shippingCostBalance'] ?? 0),
                $d['shippingPaymentStatus'] ?? 'unpaid',
                $d['recordedBy'] ?? '', $d['recordedByName'] ?? ''
            ]);

            // Restore edit history
            foreach (($d['editHistory'] ?? []) as $eh) {
                $stmt = $db->prepare(
                    "INSERT INTO StockPurchaseEditHistory (id, shopId, stockPurchaseId, editedBy, editedByName, previousValues, newValues, changes, date)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
                );
                $stmt->execute([
                    $eh['id'], $shopId, $d['id'], $eh['editedBy'] ?? '', $eh['editedByName'] ?? '',
                    is_string($eh['previousValues'] ?? null) ? $eh['previousValues'] : json_encode($eh['previousValues'] ?? {}),
                    is_string($eh['newValues'] ?? null) ? $eh['newValues'] : json_encode($eh['newValues'] ?? {}),
                    is_string($eh['changes'] ?? null) ? $eh['changes'] : json_encode($eh['changes'] ?? []),
                    parseDateFieldToMySQL($eh['date'] ?? null) ?? nowDb()
                ]);
            }

            // Restore payments
            foreach (($d['payments'] ?? []) as $p) {
                $stmt = $db->prepare(
                    "INSERT INTO StockPurchasePayment (id, shopId, stockPurchaseId, paymentType, amount, paymentMode, recordedBy, recordedByName, date)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
                );
                $stmt->execute([
                    $p['id'], $shopId, $d['id'], $p['paymentType'] ?? 'items',
                    (float)($p['amount'] ?? 0), $p['paymentMode'] ?? 'cash',
                    $p['recordedBy'] ?? '', $p['recordedByName'] ?? '',
                    parseDateFieldToMySQL($p['date'] ?? null) ?? nowDb()
                ]);
            }

            // Re-deduct for items payments
            $itemsPaymentsParsed = json_decode(is_string($d['itemsPayments'] ?? null) ? $d['itemsPayments'] : '[]', true) ?: [];
            foreach ($itemsPaymentsParsed as $ip) {
                if (!empty($ip['paidFrom']) && ($ip['amount'] ?? 0) > 0) {
                    deductFromAccount($db, $shopId, $ip['paidFrom'], (float)$ip['amount'],
                        'stock_purchase', 'Restored from recovery bin - Stock purchase items payment',
                        $d['id'], $user['id'], $userName);
                }
            }

            // Re-deduct for shipping cost
            if (!empty($d['shippingCostPaidFrom']) && !empty($d['shippingCostAmountPaid'])) {
                deductFromAccount($db, $shopId, $d['shippingCostPaidFrom'], (float)$d['shippingCostAmountPaid'],
                    'stock_purchase', 'Restored from recovery bin - Stock purchase shipping payment',
                    $d['id'], $user['id'], $userName);
            }
            break;
        }

        case 'credit_sale': {
            $d = $recordData;
            $stmt = $db->prepare(
                "INSERT INTO CreditSale (id, shopId, creditorName, creditorPhone, itemSource, stockId, itemName, quantity, total, eachUnit, extraCharges, deadline, receiptNo, status, balance, deposit, recordedBy, recordedByName, date)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
            );
            $stmt->execute([
                $d['id'], $shopId, $d['creditorName'], $d['creditorPhone'] ?? '',
                $d['itemSource'] ?? 'stock', $d['stockId'] ?? '', $d['itemName'],
                (float)($d['quantity'] ?? 1), (float)($d['total'] ?? 0), (float)($d['eachUnit'] ?? 0),
                is_string($d['extraCharges'] ?? null) ? $d['extraCharges'] : json_encode($d['extraCharges'] ?? []),
                parseDateFieldToMySQL($d['deadline'] ?? null),
                $d['receiptNo'] ?? '', $d['status'] ?? 'unpaid',
                (float)($d['balance'] ?? 0), (float)($d['deposit'] ?? 0),
                $d['recordedBy'] ?? '', $d['recordedByName'] ?? '',
                parseDateFieldToMySQL($d['date'] ?? null) ?? nowDb()
            ]);

            // Restore edit history
            foreach (($d['editHistory'] ?? []) as $eh) {
                $stmt = $db->prepare(
                    "INSERT INTO CreditSaleEditHistory (id, creditSaleId, editedBy, editedByName, previousValues, newValues, changes, date)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
                );
                $stmt->execute([
                    $eh['id'], $d['id'], $eh['editedBy'] ?? '', $eh['editedByName'] ?? '',
                    is_string($eh['previousValues'] ?? null) ? $eh['previousValues'] : json_encode($eh['previousValues'] ?? {}),
                    is_string($eh['newValues'] ?? null) ? $eh['newValues'] : json_encode($eh['newValues'] ?? {}),
                    is_string($eh['changes'] ?? null) ? $eh['changes'] : json_encode($eh['changes'] ?? []),
                    parseDateFieldToMySQL($eh['date'] ?? null) ?? nowDb()
                ]);
            }

            // Restore payments
            foreach (($d['payments'] ?? []) as $p) {
                $stmt = $db->prepare(
                    "INSERT INTO CreditPayment (id, shopId, creditSaleId, amount, paymentMode, recordedBy, recordedByName, date)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
                );
                $stmt->execute([
                    $p['id'], $shopId, $d['id'], (float)($p['amount'] ?? 0),
                    $p['paymentMode'] ?? 'cash', $p['recordedBy'] ?? '', $p['recordedByName'] ?? '',
                    parseDateFieldToMySQL($p['date'] ?? null) ?? nowDb()
                ]);
            }

            // Re-deduct stock
            if (!empty($d['stockId'])) {
                restoreStockDeduction($db, $shopId, $d['stockId'], (float)($d['quantity'] ?? 0), $d['itemName']);
            }

            // Re-deduct for cash-type extra charges
            $extraCharges = json_decode(is_string($d['extraCharges'] ?? null) ? $d['extraCharges'] : '[]', true) ?: [];
            foreach ($extraCharges as $ec) {
                if (($ec['chargeType'] ?? '') === 'cash' && !empty($ec['deductFrom']) && $ec['deductFrom'] !== 'daily_sales') {
                    deductFromAccount($db, $shopId, $ec['deductFrom'], (float)($ec['amount'] ?? 0),
                        'manual_adjustment', "Restored from recovery bin - Credit sale extra charge: {$ec['description']}",
                        $d['id'], $user['id'], $userName);
                }
            }
            break;
        }

        case 'cash_credit': {
            $d = $recordData;
            $stmt = $db->prepare(
                "INSERT INTO CashCredit (id, shopId, creditorName, creditorPhone, amount, cashDisbursements, authorizedBy, authorizedByName, reason, deadline, deductFromSales, receiptNo, status, balance, recordedBy, recordedByName, date)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
            );
            $stmt->execute([
                $d['id'], $shopId, $d['creditorName'], $d['creditorPhone'] ?? '',
                (float)($d['amount'] ?? 0),
                is_string($d['cashDisbursements'] ?? null) ? $d['cashDisbursements'] : json_encode($d['cashDisbursements'] ?? []),
                $d['authorizedBy'] ?? '', $d['authorizedByName'] ?? '',
                $d['reason'] ?? '',
                parseDateFieldToMySQL($d['deadline'] ?? null),
                !empty($d['deductFromSales']) ? 1 : 0,
                $d['receiptNo'] ?? '', $d['status'] ?? 'unpaid',
                (float)($d['balance'] ?? 0),
                $d['recordedBy'] ?? '', $d['recordedByName'] ?? '',
                parseDateFieldToMySQL($d['date'] ?? null) ?? nowDb()
            ]);

            // Restore edit history
            foreach (($d['editHistory'] ?? []) as $eh) {
                $stmt = $db->prepare(
                    "INSERT INTO CashCreditEditHistory (id, cashCreditId, editedBy, editedByName, previousValues, newValues, changes, date)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
                );
                $stmt->execute([
                    $eh['id'], $d['id'], $eh['editedBy'] ?? '', $eh['editedByName'] ?? '',
                    is_string($eh['previousValues'] ?? null) ? $eh['previousValues'] : json_encode($eh['previousValues'] ?? {}),
                    is_string($eh['newValues'] ?? null) ? $eh['newValues'] : json_encode($eh['newValues'] ?? {}),
                    is_string($eh['changes'] ?? null) ? $eh['changes'] : json_encode($eh['changes'] ?? []),
                    parseDateFieldToMySQL($eh['date'] ?? null) ?? nowDb()
                ]);
            }

            // Restore payments
            foreach (($d['payments'] ?? []) as $p) {
                $stmt = $db->prepare(
                    "INSERT INTO CashPayment (id, shopId, cashCreditId, amount, paymentMode, recordedBy, recordedByName, date)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
                );
                $stmt->execute([
                    $p['id'], $shopId, $d['id'], (float)($p['amount'] ?? 0),
                    $p['paymentMode'] ?? 'cash', $p['recordedBy'] ?? '', $p['recordedByName'] ?? '',
                    parseDateFieldToMySQL($p['date'] ?? null) ?? nowDb()
                ]);
            }

            // Re-deduct for cash disbursements
            $disbursements = json_decode(is_string($d['cashDisbursements'] ?? null) ? $d['cashDisbursements'] : '[]', true) ?: [];
            foreach ($disbursements as $dis) {
                if (!empty($dis['paidFrom']) && $dis['paidFrom'] !== 'daily_sales' && ($dis['amount'] ?? 0) > 0) {
                    deductFromAccount($db, $shopId, $dis['paidFrom'], (float)$dis['amount'],
                        'manual_adjustment', "Restored from recovery bin - Cash credit disbursement: {$d['creditorName']}",
                        $d['id'], $user['id'], $userName);
                }
            }
            break;
        }

        default:
            jsonError("Unknown record type: {$deletedItem['recordType']}");
    }

    // Delete the DeletedItem record
    $stmt = $db->prepare("DELETE FROM DeletedItem WHERE id = ?");
    $stmt->execute([$id]);

    logActivity($db, $shopId, $user['id'], 'restore_from_recovery_bin',
        "Restored {$deletedItem['recordType']} from recovery bin (original ID: {$deletedItem['recordId']})");

    jsonSuccess([
        'message'    => str_replace('_', ' ', $deletedItem['recordType']) . ' restored successfully',
        'recordType' => $deletedItem['recordType'],
    ]);
    exit;
}

// ═══════════════════════════════════════════════════════════════════════════
// DELETE — Permanently delete a deleted item
// ═══════════════════════════════════════════════════════════════════════════
if ($method === 'DELETE') {
    $user = authenticate();
    if (!$user) jsonError('Unauthorized', 401);

    $input = getJsonInput();
    $id     = $input['id'] ?? '';
    $shopId = $input['shopId'] ?? '';
    if (!$id || !$shopId) jsonError('id and shopId are required');
    if (!userHasShopAccess($user, $shopId)) jsonError('Access denied', 403);

    $db = getDB();

    $stmt = $db->prepare("SELECT * FROM DeletedItem WHERE id = ?");
    $stmt->execute([$id]);
    $deletedItem = $stmt->fetch();
    if (!$deletedItem || $deletedItem['shopId'] !== $shopId) jsonError('Deleted item not found', 404);

    // Mark as permanently deleted
    $stmt = $db->prepare(
        "UPDATE DeletedItem SET permanentlyDeleted = 1, permanentlyDeletedAt = NOW(),
         permanentlyDeletedBy = ?, permanentlyDeletedByName = ? WHERE id = ?"
    );
    $stmt->execute([$user['id'], $user['fullName'] ?: $user['username'], $id]);

    logActivity($db, $shopId, $user['id'], 'permanent_delete_recovery_bin',
        "Permanently deleted {$deletedItem['recordType']} from recovery bin (original ID: {$deletedItem['recordId']})");

    jsonSuccess([
        'message'    => str_replace('_', ' ', $deletedItem['recordType']) . ' permanently deleted',
        'recordType' => $deletedItem['recordType'],
    ]);
    exit;
}

jsonError('Method not allowed', 405);