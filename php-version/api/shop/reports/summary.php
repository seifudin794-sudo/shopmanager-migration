<?php
/**
 * /api/shop/reports/summary — All-in-one summary: sales, expenses, credit, low stock
 * Source: src/app/api/shop/reports/summary/route.ts
 */
require_once __DIR__ . '/../../../config/helpers.php';

if ($_SERVER['REQUEST_METHOD'] !== 'GET') jsonError('Method not allowed', 405);

$user = authenticate();
if (!$user) jsonError('Unauthorized', 401);

try {
    $shopId = getQueryParam('shopId');
    $dateFrom = getQueryParam('dateFrom');
    $dateTo = getQueryParam('dateTo');

    if (!$shopId) jsonError('shopId is required');
    if (!userHasShopAccess($user, $shopId)) jsonError('Access denied to this shop', 403);

    $db = getDB();
    $utcOffsetMinutes = (int)(getQueryParam('utcOffset') ?? '0');

    // Build date filter clauses
    $hasDateFilter = $dateFrom || $dateTo;
    $dateClauses = '';
    $dateParams = [];

    if ($hasDateFilter) {
        if ($dateFrom) {
            $df = (new DateTime($dateFrom . 'T00:00:00.000Z', new DateTimeZone('UTC')))
                ->modify("-{$utcOffsetMinutes} minutes")->format('Y-m-d H:i:s');
            $dateClauses .= " AND date >= :dateFrom";
            $dateParams[':dateFrom'] = $df;
        }
        if ($dateTo) {
            $dt = (new DateTime($dateTo . 'T23:59:59.999Z', new DateTimeZone('UTC')))
                ->modify("-{$utcOffsetMinutes} minutes")->format('Y-m-d H:i:s');
            $dateClauses .= " AND date <= :dateTo";
            $dateParams[':dateTo'] = $dt;
        }
    }

    // Fetch sales
    $saleParams = array_merge([':shopId' => $shopId], $dateParams);
    $stmt = $db->prepare("SELECT * FROM Sale WHERE shopId = :shopId {$dateClauses} LIMIT 50000");
    foreach ($saleParams as $k => $v) $stmt->bindValue($k, $v);
    $stmt->execute();
    $sales = $stmt->fetchAll();

    // Fetch expenses
    $stmt = $db->prepare("SELECT * FROM Expense WHERE shopId = :shopId {$dateClauses} LIMIT 50000");
    foreach ($saleParams as $k => $v) $stmt->bindValue($k, $v);
    $stmt->execute();
    $expenses = $stmt->fetchAll();

    // Fetch all credit sales and cash credits (no date filter — all outstanding)
    $stmt = $db->prepare("SELECT * FROM CreditSale WHERE shopId = :shopId LIMIT 50000");
    $stmt->execute([':shopId' => $shopId]);
    $creditSales = $stmt->fetchAll();

    $stmt = $db->prepare("SELECT * FROM CashCredit WHERE shopId = :shopId LIMIT 50000");
    $stmt->execute([':shopId' => $shopId]);
    $cashCredits = $stmt->fetchAll();

    // Sales summary
    $totalSales = 0; $cashTotal = 0; $mpesaTotal = 0; $bankTotal = 0;
    foreach ($sales as $s) {
        $tp = (float)$s['totalPrice'];
        $totalSales += $tp;
        if ($s['paymentMode'] === 'cash') $cashTotal += $tp;
        elseif ($s['paymentMode'] === 'mpesa') $mpesaTotal += $tp;
        elseif ($s['paymentMode'] === 'bank') $bankTotal += $tp;
    }

    // Expenses summary
    $totalExpenses = array_sum(array_map(fn($e) => (float)$e['amount'], $expenses));

    // Credit outstanding
    $totalCreditOutstanding = array_sum(array_map(fn($c) => (float)$c['balance'], $creditSales))
                             + array_sum(array_map(fn($c) => (float)$c['balance'], $cashCredits));

    // Low stock items
    $stmt = $db->prepare("SELECT lowStockThreshold FROM Shop WHERE id = :shopId");
    $stmt->execute([':shopId' => $shopId]);
    $shop = $stmt->fetch();
    $threshold = (int)($shop['lowStockThreshold'] ?? 5);
    if ($threshold <= 0) $threshold = 5;

    $stmt = $db->prepare("SELECT id, name, quantity, threshold, sellingPrice FROM Stock WHERE shopId = :shopId AND quantity <= :threshold ORDER BY quantity ASC LIMIT 50000");
    $stmt->execute([':shopId' => $shopId, ':threshold' => $threshold]);
    $lowStockItems = $stmt->fetchAll();

    // Best selling items (by total quantity)
    $itemSalesMap = [];
    foreach ($sales as $s) {
        $name = $s['itemName'];
        if (!isset($itemSalesMap[$name])) {
            $itemSalesMap[$name] = ['itemName' => $name, 'totalQuantity' => 0, 'totalRevenue' => 0];
        }
        $itemSalesMap[$name]['totalQuantity'] += (float)$s['quantity'];
        $itemSalesMap[$name]['totalRevenue'] += (float)$s['totalPrice'];
    }
    usort($itemSalesMap, fn($a, $b) => $b['totalQuantity'] - $a['totalQuantity']);
    $bestSellingItems = array_slice($itemSalesMap, 0, 10);

    // Sales vs expenses chart by date (using local dates)
    $chartMap = [];
    foreach ($sales as $s) {
        $localDate = (new DateTime($s['date']))->modify("+{$utcOffsetMinutes} minutes");
        $dateKey = $localDate->format('Y-m-d');
        if (!isset($chartMap[$dateKey])) $chartMap[$dateKey] = ['date' => $dateKey, 'sales' => 0, 'expenses' => 0];
        $chartMap[$dateKey]['sales'] += (float)$s['totalPrice'];
    }
    foreach ($expenses as $e) {
        $localDate = (new DateTime($e['date']))->modify("+{$utcOffsetMinutes} minutes");
        $dateKey = $localDate->format('Y-m-d');
        if (!isset($chartMap[$dateKey])) $chartMap[$dateKey] = ['date' => $dateKey, 'sales' => 0, 'expenses' => 0];
        $chartMap[$dateKey]['expenses'] += (float)$e['amount'];
    }
    $salesVsExpensesChart = array_values($chartMap);
    usort($salesVsExpensesChart, fn($a, $b) => $a['date'] <=> $b['date']);

    $cashCount = count(array_filter($sales, fn($s) => $s['paymentMode'] === 'cash'));
    $mpesaCount = count(array_filter($sales, fn($s) => $s['paymentMode'] === 'mpesa'));
    $bankCount = count(array_filter($sales, fn($s) => $s['paymentMode'] === 'bank'));

    jsonSuccess([
        'todaySalesSummary' => [
            'totalSales' => $totalSales, 'totalTransactions' => count($sales),
            'cashTotal' => $cashTotal, 'mpesaTotal' => $mpesaTotal, 'bankTotal' => $bankTotal,
        ],
        'paymentModeBreakdown' => [
            ['mode' => 'Cash', 'amount' => $cashTotal, 'count' => $cashCount],
            ['mode' => 'M-Pesa', 'amount' => $mpesaTotal, 'count' => $mpesaCount],
            ['mode' => 'Bank', 'amount' => $bankTotal, 'count' => $bankCount],
        ],
        'lowStockItems' => $lowStockItems,
        'bestSellingItems' => $bestSellingItems,
        'totalExpenses' => $totalExpenses,
        'totalCreditOutstanding' => $totalCreditOutstanding,
        'salesVsExpensesChart' => $salesVsExpensesChart,
    ]);
} catch (Throwable $e) {
    error_log('Report summary error: ' . $e->getMessage());
    jsonError('Internal server error', 500);
}