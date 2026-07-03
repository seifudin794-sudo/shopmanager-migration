<?php
/**
 * /api/shop/reports/sales — Sales report with breakdowns, trends, best/worst items
 * Source: src/app/api/shop/reports/sales/route.ts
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

    // Build date filter
    $dateClauses = '';
    $dateParams = [];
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

    // Fetch sales
    $saleParams = array_merge([':shopId' => $shopId], $dateParams);
    $stmt = $db->prepare("SELECT * FROM Sale WHERE shopId = :shopId {$dateClauses} ORDER BY date DESC LIMIT 50000");
    foreach ($saleParams as $k => $v) $stmt->bindValue($k, $v);
    $stmt->execute();
    $sales = $stmt->fetchAll();

    // Fetch credit sales (same date range)
    $creditParams = array_merge([':shopId' => $shopId], $dateParams);
    $stmt = $db->prepare("SELECT * FROM CreditSale WHERE shopId = :shopId {$dateClauses} LIMIT 50000");
    foreach ($creditParams as $k => $v) $stmt->bindValue($k, $v);
    $stmt->execute();
    $creditSales = $stmt->fetchAll();

    // Fetch stock items
    $stmt = $db->prepare("SELECT id, name, quantity FROM Stock WHERE shopId = :shopId LIMIT 50000");
    $stmt->execute([':shopId' => $shopId]);
    $stocks = $stmt->fetchAll();

    $creditTotal = array_sum(array_map(fn($cs) => (float)$cs['total'], $creditSales));

    // Build stock lookup maps
    $stockByStockId = [];
    $stockByName = [];
    foreach ($stocks as $s) {
        $stockByStockId[$s['id']] = (float)$s['quantity'];
        $stockByName[$s['name']] = (float)$s['quantity'];
    }

    // 1. Payment mode breakdown
    $cashTotal = 0; $mpesaTotal = 0; $bankTotal = 0;
    foreach ($sales as $s) {
        $tp = (float)$s['totalPrice'];
        if ($s['paymentMode'] === 'cash') $cashTotal += $tp;
        elseif ($s['paymentMode'] === 'mpesa') $mpesaTotal += $tp;
        elseif ($s['paymentMode'] === 'bank') $bankTotal += $tp;
    }
    $cashSaleTotal = $cashTotal + $mpesaTotal + $bankTotal;
    $totalRevenue = $cashSaleTotal + $creditTotal;

    // 2. Number of days in range
    $dayStart = $dateFrom
        ? (new DateTime($dateFrom . 'T00:00:00.000Z', new DateTimeZone('UTC')))->modify("-{$utcOffsetMinutes} minutes")
        : (count($sales) > 0 ? min(array_map(fn($s) => new DateTime($s['date']), $sales)) : new DateTime());
    $dayEnd = $dateTo
        ? (new DateTime($dateTo . 'T23:59:59.999Z', new DateTimeZone('UTC')))->modify("-{$utcOffsetMinutes} minutes")
        : (count($sales) > 0 ? max(array_map(fn($s) => new DateTime($s['date']), $sales)) : new DateTime());
    $daysInRange = max(1, (int)ceil(($dayEnd->getTimestamp() - $dayStart->getTimestamp()) / 86400) + 1);

    // 3. Best selling items (by quantity, descending)
    $itemSalesMap = [];
    foreach ($sales as $s) {
        $name = $s['itemName'];
        $stockId = $s['stockId'] ?? null;
        if (!isset($itemSalesMap[$name])) {
            $itemSalesMap[$name] = ['name' => $name, 'stockId' => $stockId, 'quantity' => 0, 'revenue' => 0];
        }
        $itemSalesMap[$name]['quantity'] += (float)$s['quantity'];
        $itemSalesMap[$name]['revenue'] += (float)$s['totalPrice'];
    }

    $addStockRemaining = function ($item) use ($stockByStockId, $stockByName) {
        $sid = $item['stockId'];
        $item['stockRemaining'] = $sid ? ($stockByStockId[$sid] ?? $stockByName[$item['name']] ?? 0) : ($stockByName[$item['name']] ?? 0);
        return $item;
    };

    usort($itemSalesMap, fn($a, $b) => $b['quantity'] - $a['quantity']);
    $bestSellingItems = array_slice(array_map($addStockRemaining, $itemSalesMap), 0, 10);

    // 4. Worst selling items (by quantity, ascending, qty > 0)
    $filtered = array_filter($itemSalesMap, fn($item) => $item['quantity'] > 0);
    usort($filtered, fn($a, $b) => $a['quantity'] - $b['quantity']);
    $worstSellingItems = array_slice(array_map($addStockRemaining, $filtered), 0, 10);

    // 5. Sales trend chart data (by date)
    $salesByDate = [];
    foreach ($sales as $s) {
        $localDate = (new DateTime($s['date']))->modify("+{$utcOffsetMinutes} minutes");
        $dateKey = $localDate->format('Y-m-d');
        if (!isset($salesByDate[$dateKey])) $salesByDate[$dateKey] = ['date' => $dateKey, 'total' => 0, 'count' => 0];
        $salesByDate[$dateKey]['total'] += (float)$s['totalPrice'];
        $salesByDate[$dateKey]['count'] += 1;
    }
    $salesTrendChartData = array_values($salesByDate);
    usort($salesTrendChartData, fn($a, $b) => $a['date'] <=> $b['date']);

    // 6. Aggregated sales by date + itemName
    $aggregatedMap = [];
    foreach ($sales as $s) {
        $localDate = (new DateTime($s['date']))->modify("+{$utcOffsetMinutes} minutes");
        $dateKey = $localDate->format('Y-m-d');
        $key = "{$dateKey}|||{$s['itemName']}";
        if (!isset($aggregatedMap[$key])) {
            $aggregatedMap[$key] = [
                'date' => $dateKey, 'itemName' => $s['itemName'], 'stockId' => $s['stockId'] ?? null,
                'totalQty' => 0, 'avgUnitPrice' => 0, 'totalRevenue' => 0, 'paymentModes' => [],
            ];
        }
        $aggregatedMap[$key]['totalQty'] += (float)$s['quantity'];
        $aggregatedMap[$key]['totalRevenue'] += (float)$s['totalPrice'];
        if (!in_array($s['paymentMode'], $aggregatedMap[$key]['paymentModes'])) {
            $aggregatedMap[$key]['paymentModes'][] = $s['paymentMode'];
        }
    }
    foreach ($aggregatedMap as &$row) {
        $row['avgUnitPrice'] = $row['totalQty'] > 0 ? $row['totalRevenue'] / $row['totalQty'] : 0;
        $sid = $row['stockId'];
        $row['stockRemaining'] = $sid ? ($stockByStockId[$sid] ?? $stockByName[$row['itemName']] ?? 0) : ($stockByName[$row['itemName']] ?? 0);
    }
    unset($row);

    $aggregatedSales = array_values($aggregatedMap);
    usort($aggregatedSales, function ($a, $b) {
        if ($a['date'] !== $b['date']) return $b['date'] <=> $a['date'];
        return $b['totalRevenue'] <=> $a['totalRevenue'];
    });

    jsonSuccess([
        'summary' => [
            'totalRevenue'   => $totalRevenue,
            'totalTransactions' => count($sales),
            'cashTotal'      => $cashTotal,
            'mpesaTotal'     => $mpesaTotal,
            'bankTotal'      => $bankTotal,
            'daysInRange'    => $daysInRange,
            'cashSaleTotal'  => $cashSaleTotal,
            'creditTotal'    => $creditTotal,
            'averagePerDay'  => $cashSaleTotal / $daysInRange,
        ],
        'bestSellingItems'    => $bestSellingItems,
        'worstSellingItems'   => $worstSellingItems,
        'salesTrendChartData' => $salesTrendChartData,
        'aggregatedSales'     => $aggregatedSales,
    ]);
} catch (Throwable $e) {
    error_log('Sales report error: ' . $e->getMessage());
    jsonError('Internal server error', 500);
}