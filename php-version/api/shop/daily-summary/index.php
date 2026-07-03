<?php
/**
 * /api/shop/daily-summary — Aggregated daily summary with corrections support
 * Source: src/app/api/shop/daily-summary/route.ts
 */
require_once __DIR__ . '/../../../config/helpers.php';

if ($_SERVER['REQUEST_METHOD'] !== 'GET') jsonError('Method not allowed', 405);

$user = authenticate();
if (!$user) jsonError('Unauthorized', 401);

try {
    $shopId       = getQueryParam('shopId');
    $dateFromParam = getQueryParam('dateFrom');
    $dateToParam   = getQueryParam('dateTo');
    $dateParam     = getQueryParam('date');
    $utcOffsetStr  = getQueryParam('utcOffset') ?? '0';

    if (!$shopId) jsonError('shopId is required');
    if (!userHasShopAccess($user, $shopId)) jsonError('Access denied', 403);

    $db = getDB();
    $utcOffsetMinutes = (int)$utcOffsetStr;

    // Compute date boundaries
    if ($dateFromParam && $dateToParam) {
        $queryDateFrom = (new DateTime($dateFromParam . 'T00:00:00.000Z', new DateTimeZone('UTC')))
            ->modify("-{$utcOffsetMinutes} minutes")->format('Y-m-d H:i:s');
        $queryDateTo = (new DateTime($dateToParam . 'T23:59:59.999Z', new DateTimeZone('UTC')))
            ->modify("-{$utcOffsetMinutes} minutes")->format('Y-m-d H:i:s');
    } elseif ($dateParam) {
        $queryDateFrom = (new DateTime($dateParam . 'T00:00:00.000Z', new DateTimeZone('UTC')))
            ->modify("-{$utcOffsetMinutes} minutes")->format('Y-m-d H:i:s');
        $queryDateTo = (new DateTime($dateParam . 'T23:59:59.999Z', new DateTimeZone('UTC')))
            ->modify("-{$utcOffsetMinutes} minutes")->format('Y-m-d H:i:s');
    } else {
        jsonError('date or dateFrom/dateTo is required');
    }

    // dayEndExclusive = queryDateTo + 1 second
    $dayEndExclusive = (new DateTime($queryDateTo))->modify('+1 second')->format('Y-m-d H:i:s');

    // ── 1. Payment Summary (with corrections) ──
    $stmt = $db->prepare(
        "SELECT * FROM PaymentSummaryCorrection WHERE shopId = :shopId AND dateFrom = :dateFrom AND dateTo = :dateTo LIMIT 1"
    );
    $stmt->execute([':shopId' => $shopId, ':dateFrom' => $queryDateFrom, ':dateTo' => $queryDateTo]);
    $correction = $stmt->fetch();

    $cashTotal = 0; $mpesaTotal = 0; $bankTotal = 0;

    if ($correction) {
        $cashTotal = (float)$correction['cashTotal'];
        $mpesaTotal = (float)$correction['mpesaTotal'];
        $bankTotal = (float)$correction['bankTotal'];
    } else {
        $stmt = $db->prepare(
            "SELECT * FROM Sale WHERE shopId = :shopId AND date >= :dateFrom AND date < :dayEnd LIMIT 50000"
        );
        $stmt->execute([':shopId' => $shopId, ':dateFrom' => $queryDateFrom, ':dayEnd' => $dayEndExclusive]);
        $sales = $stmt->fetchAll();

        foreach ($sales as $s) {
            $tp = (float)$s['totalPrice'];
            if ($s['paymentMode'] === 'cash') $cashTotal += $tp;
            elseif ($s['paymentMode'] === 'mpesa') $mpesaTotal += $tp;
            elseif ($s['paymentMode'] === 'bank') $bankTotal += $tp;
        }
    }

    $totalSales = $cashTotal + $mpesaTotal + $bankTotal;

    // ── 2. Deductions from Daily Sales ──

    // Expenses paid from daily_sales
    $stmt = $db->prepare(
        "SELECT * FROM Expense WHERE shopId = :shopId AND paidFrom = 'daily_sales' AND date >= :dateFrom AND date <= :dateTo LIMIT 50000"
    );
    $stmt->execute([':shopId' => $shopId, ':dateFrom' => $queryDateFrom, ':dateTo' => $queryDateTo]);
    $expenses = $stmt->fetchAll();
    $expenseTotal = array_sum(array_map(fn($e) => (float)$e['amount'], $expenses));

    // Cash credits deducted from sales
    $stmt = $db->prepare(
        "SELECT * FROM CashCredit WHERE shopId = :shopId AND deductFromSales = 1 AND date >= :dateFrom AND date <= :dateTo LIMIT 50000"
    );
    $stmt->execute([':shopId' => $shopId, ':dateFrom' => $queryDateFrom, ':dateTo' => $queryDateTo]);
    $cashCredits = $stmt->fetchAll();
    $cashCreditTotal = array_sum(array_map(fn($c) => (float)$c['amount'], $cashCredits));

    // Supplier payments deducted from sales
    $stmt = $db->prepare(
        "SELECT * FROM SupplierPayment WHERE shopId = :shopId AND deductFromSales = 1 AND date >= :dateFrom AND date <= :dateTo LIMIT 50000"
    );
    $stmt->execute([':shopId' => $shopId, ':dateFrom' => $queryDateFrom, ':dateTo' => $queryDateTo]);
    $supplierPayments = $stmt->fetchAll();
    $supplierTotal = array_sum(array_map(fn($s) => (float)$s['amount'], $supplierPayments));

    // Credit sale extra charges deducted from daily sales
    $stmt = $db->prepare(
        "SELECT extraCharges FROM CreditSale WHERE shopId = :shopId AND date >= :dateFrom AND date <= :dateTo LIMIT 50000"
    );
    $stmt->execute([':shopId' => $shopId, ':dateFrom' => $queryDateFrom, ':dateTo' => $queryDateTo]);
    $creditSales = $stmt->fetchAll();
    $creditExtraTotal = 0;
    foreach ($creditSales as $cs) {
        try {
            $charges = json_decode($cs['extraCharges'] ?: '[]', true) ?: [];
            foreach ($charges as $c) {
                if (($c['deductFrom'] ?? '') === 'daily_sales') {
                    $creditExtraTotal += (float)($c['amount'] ?? 0);
                }
            }
        } catch (Throwable $e) {}
    }

    $totalDeductions = $expenseTotal + $cashCreditTotal + $supplierTotal + $creditExtraTotal;
    $netSales = $totalSales - $totalDeductions;

    // ── 3. Low Stock Items ──
    $stmt = $db->prepare("SELECT * FROM Stock WHERE shopId = :shopId LIMIT 50000");
    $stmt->execute([':shopId' => $shopId]);
    $allStock = $stmt->fetchAll();

    $now = time();
    $twoWeeksFromNow = $now + 14 * 86400;

    $lowStock = [];
    foreach ($allStock as $s) {
        $qty = (float)$s['quantity'];
        $thresh = (float)($s['threshold'] ?? 0);
        if ($qty > 0 && $qty <= $thresh) {
            $lowStock[] = ['name' => $s['name'], 'quantity' => $qty];
        }
    }
    usort($lowStock, fn($a, $b) => $a['quantity'] - $b['quantity']);

    // ── 4. Expiring Soon (within 2 weeks) ──
    $expiringSoon = [];
    foreach ($allStock as $s) {
        if (!$s['expiryDate']) continue;
        $expTs = strtotime($s['expiryDate']);
        if ($expTs >= $now && $expTs <= $twoWeeksFromNow) {
            $daysLeft = (int)ceil(($expTs - $now) / 86400);
            $expiringSoon[] = ['name' => $s['name'], 'daysLeft' => $daysLeft];
        }
    }
    usort($expiringSoon, fn($a, $b) => $a['daysLeft'] - $b['daysLeft']);

    jsonSuccess([
        'sales' => ['cashTotal' => $cashTotal, 'mpesaTotal' => $mpesaTotal, 'bankTotal' => $bankTotal, 'total' => $totalSales],
        'deductions' => [
            'expense' => $expenseTotal, 'cashCredit' => $cashCreditTotal,
            'supplier' => $supplierTotal, 'creditExtra' => $creditExtraTotal,
            'total' => $totalDeductions,
        ],
        'netSales'    => $netSales,
        'lowStock'    => $lowStock,
        'expiringSoon' => $expiringSoon,
    ]);
} catch (Throwable $e) {
    error_log('Daily summary error: ' . $e->getMessage());
    jsonError('Internal server error', 500);
}