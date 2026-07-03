<?php
/**
 * GET /api/shop/reminders — Fetch all reminders for a shop
 *     ?shopId=xxx
 */
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];

if ($method !== 'GET') jsonError('Method not allowed', 405);

$user = authenticate();
if (!$user) jsonError('Unauthorized', 401);

$shopId = getQueryParam('shopId');
if (!$shopId) jsonError('shopId is required');

if (!userHasShopAccess($user, $shopId)) jsonError('Access denied', 403);

try {
    $db = getDB();
    $now = new DateTime();
    $oneWeekFromNow = (clone $now)->modify('+7 days');
    $nowStr = $now->format('Y-m-d H:i:s');
    $oneWeekStr = $oneWeekFromNow->format('Y-m-d H:i:s');

    // ─── 1. LOW STOCK: quantity <= threshold ───
    $stmt = $db->prepare("SELECT * FROM Stock WHERE shopId = ? ORDER BY name ASC LIMIT 50000");
    $stmt->execute([$shopId]);
    $allStock = $stmt->fetchAll();

    $lowStock = [];
    foreach ($allStock as $item) {
        if ((float)$item['quantity'] <= (float)$item['threshold']) {
            $lowStock[] = [
                'id'          => $item['id'],
                'name'        => $item['name'],
                'quantity'    => (float)$item['quantity'],
                'threshold'   => (float)$item['threshold'],
                'deficit'     => (float)$item['threshold'] - (float)$item['quantity'],
                'buyingPrice' => (float)$item['buyingPrice'],
                'sellingPrice'=> (float)$item['sellingPrice'],
            ];
        }
    }

    // ─── 2 & 3. EXPIRED + EXPIRING SOON ───
    $stmt = $db->prepare("SELECT * FROM Stock WHERE shopId = ? AND expiryDate IS NOT NULL ORDER BY expiryDate ASC LIMIT 50000");
    $stmt->execute([$shopId]);
    $stockWithExpiry = $stmt->fetchAll();

    $expired = [];
    $expiringSoon = [];
    foreach ($stockWithExpiry as $item) {
        $expDate = new DateTime($item['expiryDate']);
        if ($expDate < $now) {
            $daysExpired = (int)floor(($now->getTimestamp() - $expDate->getTimestamp()) / 86400);
            $expired[] = [
                'id'           => $item['id'],
                'name'         => $item['name'],
                'quantity'     => (float)$item['quantity'],
                'expiryDate'   => $expDate->format('c'),
                'daysExpired'  => $daysExpired,
                'sellingPrice' => (float)$item['sellingPrice'],
            ];
        } elseif ($expDate <= $oneWeekFromNow) {
            $daysRemaining = (int)ceil(($expDate->getTimestamp() - $now->getTimestamp()) / 86400);
            $expiringSoon[] = [
                'id'            => $item['id'],
                'name'          => $item['name'],
                'quantity'      => (float)$item['quantity'],
                'expiryDate'    => $expDate->format('c'),
                'daysRemaining' => $daysRemaining,
                'sellingPrice'  => (float)$item['sellingPrice'],
            ];
        }
    }

    // ─── 4. CREDIT SALE near deadline ───
    $stmt = $db->prepare(
        "SELECT * FROM CreditSale WHERE shopId = ? AND status IN ('unpaid','partial') AND deadline IS NOT NULL ORDER BY deadline ASC LIMIT 50000"
    );
    $stmt->execute([$shopId]);
    $creditSales = $stmt->fetchAll();

    $customerCreditReminders = [];
    foreach ($creditSales as $cs) {
        $dl = new DateTime($cs['deadline']);
        if ($dl <= $oneWeekFromNow) {
            $daysLeft = (int)ceil(($dl->getTimestamp() - $now->getTimestamp()) / 86400);
            $urgency = 'soon';
            if ($daysLeft < 0) $urgency = 'overdue';
            elseif ($daysLeft <= 3) $urgency = 'urgent';

            $customerCreditReminders[] = [
                'id'            => $cs['id'],
                'type'          => 'credit_sale',
                'creditorName'  => $cs['creditorName'],
                'creditorPhone' => $cs['creditorPhone'] ?? '',
                'itemName'      => $cs['itemName'],
                'quantity'      => (float)$cs['quantity'],
                'total'         => (float)$cs['total'],
                'balance'       => (float)$cs['balance'],
                'deadline'      => $dl->format('c'),
                'daysLeft'      => $daysLeft,
                'urgency'       => $urgency,
                'status'        => $cs['status'],
                'date'          => formatDateFromDB($cs['date']),
            ];
        }
    }

    // ─── 5. CASH CREDIT near deadline ───
    $stmt = $db->prepare(
        "SELECT * FROM CashCredit WHERE shopId = ? AND status IN ('unpaid','partial') AND deadline IS NOT NULL ORDER BY deadline ASC LIMIT 50000"
    );
    $stmt->execute([$shopId]);
    $cashCredits = $stmt->fetchAll();

    $cashCreditReminders = [];
    foreach ($cashCredits as $cc) {
        $dl = new DateTime($cc['deadline']);
        if ($dl <= $oneWeekFromNow) {
            $daysLeft = (int)ceil(($dl->getTimestamp() - $now->getTimestamp()) / 86400);
            $urgency = 'soon';
            if ($daysLeft < 0) $urgency = 'overdue';
            elseif ($daysLeft <= 3) $urgency = 'urgent';

            $cashCreditReminders[] = [
                'id'            => $cc['id'],
                'type'          => 'cash_credit',
                'creditorName'  => $cc['creditorName'],
                'creditorPhone' => $cc['creditorPhone'] ?? '',
                'reason'        => $cc['reason'] ?? '',
                'amount'        => (float)$cc['amount'],
                'balance'       => (float)$cc['balance'],
                'deadline'      => $dl->format('c'),
                'daysLeft'      => $daysLeft,
                'urgency'       => $urgency,
                'status'        => $cc['status'],
                'date'          => formatDateFromDB($cc['date']),
            ];
        }
    }

    // ─── 6. SUPPLIER CREDIT (StockPurchase) near deadline ───
    $stmt = $db->prepare(
        "SELECT * FROM StockPurchase WHERE shopId = ? AND deadline IS NOT NULL
         AND (itemsPaymentStatus IN ('unpaid','partial') OR shippingPaymentStatus IN ('unpaid','partial'))
         ORDER BY deadline ASC LIMIT 50000"
    );
    $stmt->execute([$shopId]);
    $stockPurchases = $stmt->fetchAll();

    $supplierCreditReminders = [];
    foreach ($stockPurchases as $sp) {
        $dl = new DateTime($sp['deadline']);
        if ($dl <= $oneWeekFromNow) {
            $daysLeft = (int)ceil(($dl->getTimestamp() - $now->getTimestamp()) / 86400);
            $urgency = 'soon';
            if ($daysLeft < 0) $urgency = 'overdue';
            elseif ($daysLeft <= 3) $urgency = 'urgent';

            $supplierCreditReminders[] = [
                'id'                     => $sp['id'],
                'type'                   => 'supplier',
                'supplierName'           => $sp['supplierName'],
                'itemsTotalAmount'       => (float)$sp['itemsTotalAmount'],
                'itemsAmountPaid'        => (float)$sp['itemsAmountPaid'],
                'itemsBalance'           => (float)$sp['itemsBalance'],
                'itemsPaymentStatus'     => $sp['itemsPaymentStatus'],
                'shippingCostBalance'    => (float)($sp['shippingCostBalance'] ?? 0),
                'shippingPaymentStatus'  => $sp['shippingPaymentStatus'] ?? '',
                'deadline'               => $dl->format('c'),
                'daysLeft'               => $daysLeft,
                'urgency'                => $urgency,
                'purchaseDate'           => formatDateFromDB($sp['purchaseDate']),
            ];
        }
    }

    // ─── Combine all customer credits ───
    $allCustomerCredits = array_merge($customerCreditReminders, $cashCreditReminders);
    usort($allCustomerCredits, fn($a, $b) => $a['daysLeft'] - $b['daysLeft']);

    // ─── 7. DEADLINE APPROACHING (0-7 days, not yet overdue) ───
    $deadlineApproaching = [];

    // CreditSale approaching
    foreach ($creditSales as $cs) {
        if (!$cs['deadline']) continue;
        $dl = new DateTime($cs['deadline']);
        if ($dl > $now && $dl <= $oneWeekFromNow && $cs['status'] !== 'paid') {
            $daysLeft = (int)ceil(($dl->getTimestamp() - $now->getTimestamp()) / 86400);
            $deadlineApproaching[] = [
                'id'            => $cs['id'],
                'type'          => 'Credit Sale',
                'name'          => $cs['creditorName'],
                'amount'        => (float)$cs['balance'],
                'deadline'      => $dl->format('c'),
                'daysRemaining' => $daysLeft,
            ];
        }
    }

    // CashCredit approaching
    foreach ($cashCredits as $cc) {
        if (!$cc['deadline']) continue;
        $dl = new DateTime($cc['deadline']);
        if ($dl > $now && $dl <= $oneWeekFromNow && $cc['status'] !== 'paid') {
            $daysLeft = (int)ceil(($dl->getTimestamp() - $now->getTimestamp()) / 86400);
            $deadlineApproaching[] = [
                'id'            => $cc['id'],
                'type'          => 'Cash Credit',
                'name'          => $cc['creditorName'],
                'amount'        => (float)$cc['balance'],
                'deadline'      => $dl->format('c'),
                'daysRemaining' => $daysLeft,
            ];
        }
    }

    // Suppliers with balance > 0
    $stmt = $db->prepare("SELECT * FROM Supplier WHERE shopId = ? AND balance > 0 ORDER BY date ASC LIMIT 50000");
    $stmt->execute([$shopId]);
    $suppliersWithBalance = $stmt->fetchAll();

    foreach ($suppliersWithBalance as $s) {
        $deadlineApproaching[] = [
            'id'            => $s['id'],
            'type'          => 'Supplier',
            'name'          => $s['supplierName'],
            'amount'        => (float)$s['balance'],
            'deadline'      => null,
            'daysRemaining' => null,
        ];
    }

    // Sort: items with daysRemaining first (ascending), nulls last
    usort($deadlineApproaching, function ($a, $b) {
        if ($a['daysRemaining'] === null && $b['daysRemaining'] === null) return 0;
        if ($a['daysRemaining'] === null) return 1;
        if ($b['daysRemaining'] === null) return -1;
        return $a['daysRemaining'] - $b['daysRemaining'];
    });

    $totalReminders = count($lowStock) + count($expired) + count($expiringSoon)
        + count($allCustomerCredits) + count($supplierCreditReminders) + count($deadlineApproaching);

    jsonSuccess([
        'lowStock'           => $lowStock,
        'expired'            => $expired,
        'expiringSoon'       => $expiringSoon,
        'customerCredits'    => $allCustomerCredits,
        'supplierCredits'    => $supplierCreditReminders,
        'deadlineApproaching'=> $deadlineApproaching,
        'summary'            => [
            'lowStockCount'          => count($lowStock),
            'expiredCount'           => count($expired),
            'expiringSoonCount'      => count($expiringSoon),
            'customerCreditCount'    => count($allCustomerCredits),
            'supplierCreditCount'    => count($supplierCreditReminders),
            'deadlineApproachingCount'=> count($deadlineApproaching),
            'totalReminders'         => $totalReminders,
        ],
    ]);
} catch (Throwable $e) {
    $msg = $e->getMessage();
    error_log('Reminders GET error: ' . $msg);
    jsonError("Failed to load reminders: {$msg}", 500);
}