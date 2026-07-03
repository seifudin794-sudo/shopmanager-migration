<?php
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];
$user = authenticate();

if (!$user) {
    jsonError('Unauthorized', 401);
}

$db = getDB();

/**
 * Map payment mode string to DB column name.
 */
function getAccountField(string $account): ?string {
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
function getPaymentStatus(float $total, float $paid): string {
    if ($paid <= 0) return 'unpaid';
    if ($paid >= $total) return 'paid';
    return 'partial';
}

/**
 * Deduct amount from account balance and record transaction.
 */
function deductFromAccount(PDO $db, string $shopId, string $account, float $amount, string $description, string $referenceId, string $userId, string $userName): void {
    $field = getAccountField($account);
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

try {
    // ════════════════════════════════════════════════════════════════════
    // GET: List all stock purchases for a shop
    // ════════════════════════════════════════════════════════════════════
    if ($method === 'GET') {
        $shopId = getQueryParam('shopId');
        $dateFrom = getQueryParam('dateFrom');
        $dateTo = getQueryParam('dateTo');
        $status = getQueryParam('status');

        if (!$shopId) {
            jsonError('shopId is required');
        }

        if (!userHasShopAccess($user, $shopId)) {
            jsonError('Access denied to this shop', 403);
        }

        if (!hasPermission($user, 'add_product') && !hasPermission($user, 'receive_stock') && $user['role'] !== 'owner' && $user['role'] !== 'superadmin') {
            jsonError('No permission to view stock purchases', 403);
        }

        // Pagination
        $page = max(1, (int)(getQueryParam('page') ?: '1'));
        $limit = min(1000, (int)(getQueryParam('limit') ?: '500'));
        $offset = ($page - 1) * $limit;

        $where = ['sp.shopId = ?'];
        $params = [$shopId];

        // Date filtering
        if ($dateFrom) {
            $where[] = 'sp.purchaseDate >= ?';
            $params[] = $dateFrom;
        }
        if ($dateTo) {
            $where[] = 'sp.purchaseDate <= ?';
            $params[] = $dateTo;
        }

        // Status filtering
        if ($status) {
            $where[] = "(sp.itemsPaymentStatus = ? OR sp.shippingPaymentStatus = ?)";
            $params[] = $status;
            $params[] = $status;
        }

        $whereClause = implode(' AND ', $where);
        $params[] = $limit;
        $params[] = $offset;

        $sql = "SELECT sp.* FROM StockPurchase sp WHERE {$whereClause} ORDER BY sp.createdAt DESC LIMIT ? OFFSET ?";
        $stmt = $db->prepare($sql);
        $stmt->execute($params);
        $purchases = $stmt->fetchAll();

        $data = array_map(function ($p) use ($db) {
            // Get edit history
            $stmt = $db->prepare("SELECT * FROM StockPurchaseEditHistory WHERE stockPurchaseId = ? ORDER BY date DESC");
            $stmt->execute([$p['id']]);
            $editHistory = $stmt->fetchAll();

            // Get payments
            $stmt = $db->prepare("SELECT * FROM StockPurchasePayment WHERE stockPurchaseId = ? ORDER BY date DESC");
            $stmt->execute([$p['id']]);
            $payments = $stmt->fetchAll();

            $items = json_decode($p['items'] ?? '[]', true) ?: [];
            $itemsPayments = json_decode($p['itemsPayments'] ?? '[]', true) ?: [];

            return [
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
            ];
        }, $purchases);

        jsonSuccess($data);
    }

    // ════════════════════════════════════════════════════════════════════
    // POST: Create a new stock purchase
    // ════════════════════════════════════════════════════════════════════
    if ($method === 'POST') {
        if (!hasPermission($user, 'add_product') && !hasPermission($user, 'receive_stock') && $user['role'] !== 'owner' && $user['role'] !== 'superadmin') {
            jsonError('No permission to add stock purchases', 403);
        }

        $input = getJsonInput();
        $shopId = $input['shopId'] ?? '';
        $purchaseDate = $input['purchaseDate'] ?? null;
        $deadline = $input['deadline'] ?? null;
        $supplierName = $input['supplierName'] ?? '';
        $items = $input['items'] ?? [];
        $itemsPayments = $input['itemsPayments'] ?? [];
        $invoiceReceipt = $input['invoiceReceipt'] ?? '';
        $shippingCostName = $input['shippingCostName'] ?? '';
        $shippingCostAmount = $input['shippingCostAmount'] ?? 0;
        $shippingCostPaidFrom = $input['shippingCostPaidFrom'] ?? '';
        $shippingCostAmountPaid = $input['shippingCostAmountPaid'] ?? 0;
        $recordedBy = $input['recordedBy'] ?? null;
        $recordedByName = $input['recordedByName'] ?? null;

        // ── Validation ──
        if (!$shopId) {
            jsonError('shopId is required');
        }
        if (!$supplierName || trim($supplierName) === '') {
            jsonError('supplierName is required');
        }

        // Parse items
        if (is_string($items)) $items = json_decode($items, true) ?: [];
        if (!is_array($items) || count($items) === 0) {
            jsonError('At least one item is required');
        }

        // Parse items payments
        if (is_string($itemsPayments)) $itemsPayments = json_decode($itemsPayments, true) ?: [];

        // ── Calculate items totals ──
        $itemsTotalAmount = 0;
        foreach ($items as $item) {
            $itemsTotalAmount += (float)($item['totalPrice'] ?? 0);
        }

        $itemsAmountPaid = 0;
        foreach ($itemsPayments as $p) {
            $itemsAmountPaid += (float)($p['amount'] ?? 0);
        }

        $itemsBalance = $itemsTotalAmount - $itemsAmountPaid;
        $itemsPaymentStatus = getPaymentStatus($itemsTotalAmount, $itemsAmountPaid);

        // ── Calculate shipping totals ──
        $shippingCost = (float)$shippingCostAmount;
        $shippingPaid = (float)$shippingCostAmountPaid;
        $shippingCostBalance = $shippingCost - $shippingPaid;
        $shippingPaymentStatus = getPaymentStatus($shippingCost, $shippingPaid);

        // ── Create the purchase ──
        $purchaseId = generateId();
        $purchaseDateVal = $purchaseDate ?: nowDb();
        $recorderId = $recordedBy ?: $user['id'];
        $recorderName = $recordedByName ?: ($user['fullName'] ?? $user['username']);

        $stmt = $db->prepare(
            "INSERT INTO StockPurchase (id, shopId, purchaseDate, deadline, supplierName, items, itemsTotalAmount, itemsPayments, itemsAmountPaid, itemsBalance, itemsPaymentStatus, invoiceReceipt, shippingCostName, shippingCostAmount, shippingCostPaidFrom, shippingCostAmountPaid, shippingCostBalance, shippingPaymentStatus, recordedBy, recordedByName, createdAt, updatedAt)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())"
        );
        $stmt->execute([
            $purchaseId, $shopId, $purchaseDateVal, $deadline ?: null, $supplierName,
            json_encode($items), $itemsTotalAmount, json_encode($itemsPayments),
            $itemsAmountPaid, $itemsBalance, $itemsPaymentStatus,
            $invoiceReceipt, $shippingCostName, $shippingCost, $shippingCostPaidFrom,
            $shippingPaid, $shippingCostBalance, $shippingPaymentStatus,
            $recorderId, $recorderName,
        ]);

        // ── Create StockPurchasePayment records for initial items payments ──
        foreach ($itemsPayments as $payment) {
            $payAmt = (float)($payment['amount'] ?? 0);
            if ($payAmt > 0) {
                $stmt = $db->prepare(
                    "INSERT INTO StockPurchasePayment (id, shopId, stockPurchaseId, paymentType, amount, paymentMode, date, recordedBy, recordedByName)
                     VALUES (?, ?, ?, 'items', ?, ?, ?, ?, ?)"
                );
                $stmt->execute([
                    generateId(), $shopId, $purchaseId, $payAmt,
                    strtolower($payment['paidFrom'] ?? 'cash'),
                    $purchaseDateVal, $recorderId, $recorderName,
                ]);
            }
        }

        // ── Create StockPurchasePayment record for initial shipping payment ──
        if ($shippingPaid > 0) {
            $stmt = $db->prepare(
                "INSERT INTO StockPurchasePayment (id, shopId, stockPurchaseId, paymentType, amount, paymentMode, date, recordedBy, recordedByName)
                 VALUES (?, ?, ?, 'shipping', ?, ?, ?, ?, ?)"
            );
            $stmt->execute([
                generateId(), $shopId, $purchaseId, $shippingPaid,
                strtolower($shippingCostPaidFrom ?: 'cash'),
                $purchaseDateVal, $recorderId, $recorderName,
            ]);
        }

        // ── Deduct from account balances for item payments ──
        foreach ($itemsPayments as $payment) {
            $account = strtolower($payment['paidFrom'] ?? '');
            if (in_array($account, ['cash', 'mpesa', 'bank'])) {
                deductFromAccount(
                    $db, $shopId, $account, (float)($payment['amount'] ?? 0),
                    "Stock purchase items - {$supplierName}",
                    $purchaseId, $recorderId, $recorderName
                );
            }
        }

        // ── Deduct from account balance for shipping cost ──
        if ($shippingPaid > 0 && $shippingCostPaidFrom) {
            $account = strtolower($shippingCostPaidFrom);
            if (in_array($account, ['cash', 'mpesa', 'bank'])) {
                deductFromAccount(
                    $db, $shopId, $account, $shippingPaid,
                    "Stock purchase shipping - " . ($shippingCostName ?: $supplierName),
                    $purchaseId, $recorderId, $recorderName
                );
            }
        }

        // ── Activity log ──
        logActivity($db, $shopId, $user['id'], 'add_stock_purchase',
            "Stock purchase from {$supplierName} - KSh " . number_format($itemsTotalAmount));

        jsonSuccess([
            'id' => $purchaseId,
            'shopId' => $shopId,
            'purchaseDate' => formatDateFromDB($purchaseDateVal),
            'deadline' => $deadline ? formatDateFromDB($deadline) : null,
            'supplierName' => $supplierName,
            'items' => $items,
            'itemsTotalAmount' => $itemsTotalAmount,
            'itemsPayments' => $itemsPayments,
            'itemsAmountPaid' => $itemsAmountPaid,
            'itemsBalance' => $itemsBalance,
            'itemsPaymentStatus' => $itemsPaymentStatus,
            'invoiceReceipt' => $invoiceReceipt,
            'shippingCostName' => $shippingCostName,
            'shippingCostAmount' => $shippingCost,
            'shippingCostPaidFrom' => $shippingCostPaidFrom,
            'shippingCostAmountPaid' => $shippingPaid,
            'shippingCostBalance' => $shippingCostBalance,
            'shippingPaymentStatus' => $shippingPaymentStatus,
            'recordedBy' => $recorderId,
            'recordedByName' => $recorderName,
            'createdAt' => (new DateTime('now', new DateTimeZone('UTC')))->format('c'),
            'updatedAt' => (new DateTime('now', new DateTimeZone('UTC')))->format('c'),
        ], 201);
    }

} catch (Throwable $error) {
    error_log('Stock purchases endpoint error: ' . $error->getMessage());
    jsonError('Failed to process stock purchase', 500);
}