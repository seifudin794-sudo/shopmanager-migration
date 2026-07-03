<?php
/**
 * /api/shop/reports/generate — Combined report data for PDF generation
 * Source: src/app/api/shop/reports/generate/route.ts
 *
 * Accepts: shopId (required), dateFrom, dateTo, utcOffset, type (all/all_net/sales/expenses/stock/credit/supplier)
 */
require_once __DIR__ . '/../../../config/helpers.php';

if ($_SERVER['REQUEST_METHOD'] !== 'GET') jsonError('Method not allowed', 405);

$user = authenticate();
if (!$user) jsonError('Unauthorized', 401);

try {
    $shopId = getQueryParam('shopId');
    $dateFrom = getQueryParam('dateFrom');
    $dateTo = getQueryParam('dateTo');
    $type = getQueryParam('type') ?? 'all';

    if (!$shopId) jsonError('shopId is required');
    if (!userHasShopAccess($user, $shopId)) jsonError('Access denied to this shop', 403);

    $db = getDB();
    $utcOffsetMinutes = (int)(getQueryParam('utcOffset') ?? '0');

    // Date filter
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
    $hasDateFilter = $dateFrom || $dateTo;
    $baseParams = array_merge([':shopId' => $shopId], $dateParams);

    $result = [];
    $isAllType = ($type === 'all' || $type === 'all_net');

    // ═══════════════════════════════════════
    // SALES DATA
    // ═══════════════════════════════════════
    if ($isAllType || $type === 'sales') {
        $stmt = $db->prepare("SELECT * FROM Sale WHERE shopId = :shopId {$dateClauses} ORDER BY date DESC LIMIT 50000");
        foreach ($baseParams as $k => $v) $stmt->bindValue($k, $v);
        $stmt->execute();
        $sales = $stmt->fetchAll();

        // Credit sales for this period
        $stmt = $db->prepare("SELECT * FROM CreditSale WHERE shopId = :shopId {$dateClauses} LIMIT 50000");
        foreach ($baseParams as $k => $v) $stmt->bindValue($k, $v);
        $stmt->execute();
        $creditSales = $stmt->fetchAll();

        $totalRevenue = 0; $cashTotal = 0; $mpesaTotal = 0; $bankTotal = 0;
        foreach ($sales as $s) {
            $tp = (float)$s['totalPrice'];
            $totalRevenue += $tp;
            if ($s['paymentMode'] === 'cash') $cashTotal += $tp;
            elseif ($s['paymentMode'] === 'mpesa') $mpesaTotal += $tp;
            elseif ($s['paymentMode'] === 'bank') $bankTotal += $tp;
        }

        $creditSaleTotal = array_sum(array_map(fn($cs) => (float)$cs['total'], $creditSales));

        // Best selling items
        $itemSalesMap = [];
        foreach ($sales as $s) {
            $name = $s['itemName'];
            if (!isset($itemSalesMap[$name])) $itemSalesMap[$name] = ['name' => $name, 'quantity' => 0, 'revenue' => 0];
            $itemSalesMap[$name]['quantity'] += (float)$s['quantity'];
            $itemSalesMap[$name]['revenue'] += (float)$s['totalPrice'];
        }
        usort($itemSalesMap, fn($a, $b) => $b['revenue'] - $a['revenue']);
        $bestSellingItems = array_slice($itemSalesMap, 0, 10);

        $mappedSales = array_map(fn($s) => [
            'id'          => $s['id'],
            'itemName'    => $s['itemName'],
            'quantity'    => (float)$s['quantity'],
            'unitPrice'   => (float)$s['unitPrice'],
            'totalPrice'  => (float)$s['totalPrice'],
            'paymentMode' => $s['paymentMode'],
            'receiptNo'   => $s['receiptNo'] ?? '',
            'soldByName'  => $s['soldByName'] ?? '',
            'date'        => formatDateFromDB($s['date']),
        ], $sales);

        $result['sales'] = [
            'totalRevenue'     => $totalRevenue + $creditSaleTotal,
            'totalTransactions' => count($sales) + count($creditSales),
            'cashTotal'        => $cashTotal,
            'mpesaTotal'       => $mpesaTotal,
            'bankTotal'        => $bankTotal,
            'creditSaleTotal'  => $creditSaleTotal,
            'creditSaleCount'  => count($creditSales),
            'bestSellingItems' => $bestSellingItems,
            'sales'            => $mappedSales,
        ];
    }

    // ═══════════════════════════════════════
    // EXPENSES DATA
    // ═══════════════════════════════════════
    if ($isAllType || $type === 'expenses') {
        $stmt = $db->prepare("SELECT * FROM Expense WHERE shopId = :shopId {$dateClauses} ORDER BY date DESC LIMIT 50000");
        foreach ($baseParams as $k => $v) $stmt->bindValue($k, $v);
        $stmt->execute();
        $expenses = $stmt->fetchAll();

        $totalExpenses = array_sum(array_map(fn($e) => (float)$e['amount'], $expenses));

        $expenseTypeMap = [];
        foreach ($expenses as $e) {
            $et = $e['expenseType'];
            $expenseTypeMap[$et] = ($expenseTypeMap[$et] ?? 0) + (float)$e['amount'];
        }
        $typeBreakdown = [];
        foreach ($expenseTypeMap as $t => $total) {
            $typeBreakdown[] = ['type' => $t, 'total' => $total];
        }

        $mappedExpenses = array_map(fn($e) => [
            'id'           => $e['id'],
            'expenseType'  => $e['expenseType'],
            'person'       => $e['person'] ?? '',
            'authorizedBy' => $e['authorizedBy'] ?? '',
            'reason'       => $e['reason'],
            'amount'       => (float)$e['amount'],
            'date'         => formatDateFromDB($e['date']),
        ], $expenses);

        $result['expenses'] = [
            'totalExpenses'        => $totalExpenses,
            'totalEntries'         => count($expenses),
            'expenseTypeBreakdown' => $typeBreakdown,
            'expenses'             => $mappedExpenses,
        ];
    }

    // ═══════════════════════════════════════
    // STOCK DATA
    // ═══════════════════════════════════════
    if ($isAllType || $type === 'stock') {
        $stmt = $db->prepare("SELECT * FROM Stock WHERE shopId = :shopId ORDER BY quantity DESC LIMIT 50000");
        $stmt->execute([':shopId' => $shopId]);
        $stockItems = $stmt->fetchAll();

        $stmt = $db->prepare("SELECT lowStockThreshold FROM Shop WHERE id = :shopId");
        $stmt->execute([':shopId' => $shopId]);
        $shop = $stmt->fetch();
        $threshold = (int)($shop['lowStockThreshold'] ?? 5);
        if ($threshold <= 0) $threshold = 5;

        $totalQty = 0; $totalStockValue = 0; $totalRetailValue = 0; $lowStockCount = 0;
        $lowStockItems = [];
        $mappedItems = [];
        foreach ($stockItems as $s) {
            $qty = (float)$s['quantity'];
            $bp = (float)($s['buyingPrice'] ?? 0);
            $sp = (float)($s['sellingPrice'] ?? 0);
            $totalQty += $qty;
            $totalStockValue += $qty * $bp;
            $totalRetailValue += $qty * $sp;
            if ($qty <= $threshold) {
                $lowStockCount++;
                $lowStockItems[] = ['id' => $s['id'], 'name' => $s['name'], 'quantity' => $qty, 'threshold' => (float)($s['threshold'] ?? 0)];
            }
            $mappedItems[] = ['id' => $s['id'], 'name' => $s['name'], 'quantity' => $qty, 'buyingPrice' => $bp, 'sellingPrice' => $sp, 'stockValue' => $qty * $bp];
        }

        $result['stock'] = [
            'totalItems'      => count($stockItems),
            'totalQuantity'   => $totalQty,
            'totalStockValue' => $totalStockValue,
            'totalRetailValue' => $totalRetailValue,
            'lowStockCount'   => $lowStockCount,
            'lowStockItems'   => $lowStockItems,
            'items'           => $mappedItems,
        ];
    }

    // ═══════════════════════════════════════
    // CREDIT DATA
    // ═══════════════════════════════════════
    if ($isAllType || $type === 'credit') {
        $stmt = $db->prepare("SELECT * FROM CreditSale WHERE shopId = :shopId {$dateClauses} ORDER BY date DESC LIMIT 50000");
        foreach ($baseParams as $k => $v) $stmt->bindValue($k, $v);
        $stmt->execute();
        $creditSales = $stmt->fetchAll();

        $stmt = $db->prepare("SELECT * FROM CashCredit WHERE shopId = :shopId {$dateClauses} ORDER BY date DESC LIMIT 50000");
        foreach ($baseParams as $k => $v) $stmt->bindValue($k, $v);
        $stmt->execute();
        $cashCredits = $stmt->fetchAll();

        $parseEC = function ($json) {
            try { return json_decode($json ?: '[]', true) ?: []; } catch (Throwable $e) { return []; }
        };

        $creditSalesTotal = 0; $creditSalesGrandTotal = 0; $creditSalesGrandBalance = 0; $creditSalesBalance = 0;
        $mappedCS = [];
        foreach ($creditSales as $c) {
            $ec = $parseEC($c['extraCharges']);
            $ecTotal = array_sum(array_map(fn($e) => (float)($e['amount'] ?? 0), $ec));
            $total = (float)$c['total'];
            $bal = (float)$c['balance'];
            $creditSalesTotal += $total;
            $creditSalesGrandTotal += $total + $ecTotal;
            $creditSalesBalance += $bal;
            $creditSalesGrandBalance += $bal + $ecTotal;
            $mappedCS[] = [
                'id' => $c['id'], 'creditorName' => $c['creditorName'] ?? '', 'itemName' => $c['itemName'] ?? '',
                'total' => $total, 'extraCharges' => $ec, 'extraChargesTotal' => $ecTotal,
                'grandTotal' => $total + $ecTotal, 'balance' => $bal, 'status' => $c['status'],
                'date' => formatDateFromDB($c['date']),
            ];
        }

        $ccTotalAmount = 0; $ccTotalBalance = 0;
        $mappedCC = [];
        foreach ($cashCredits as $c) {
            $amt = (float)$c['amount'];
            $bal = (float)$c['balance'];
            $ccTotalAmount += $amt;
            $ccTotalBalance += $bal;
            $mappedCC[] = [
                'id' => $c['id'], 'creditorName' => $c['creditorName'] ?? '', 'amount' => $amt,
                'balance' => $bal, 'status' => $c['status'], 'date' => formatDateFromDB($c['date']),
            ];
        }

        $result['credit'] = [
            'creditSales' => [
                'totalCredit'    => $creditSalesTotal,
                'totalWithExtra' => $creditSalesGrandTotal,
                'totalBalance'   => $creditSalesGrandBalance,
                'unpaidCount'    => count(array_filter($creditSales, fn($c) => $c['status'] === 'unpaid')),
                'partialCount'   => count(array_filter($creditSales, fn($c) => $c['status'] === 'partial')),
                'paidCount'      => count(array_filter($creditSales, fn($c) => $c['status'] === 'paid')),
                'items'          => $mappedCS,
            ],
            'cashCredits' => [
                'totalAmount'  => $ccTotalAmount,
                'totalBalance' => $ccTotalBalance,
                'unpaidCount'  => count(array_filter($cashCredits, fn($c) => $c['status'] === 'unpaid')),
                'partialCount' => count(array_filter($cashCredits, fn($c) => $c['status'] === 'partial')),
                'paidCount'    => count(array_filter($cashCredits, fn($c) => $c['status'] === 'paid')),
                'items'        => $mappedCC,
            ],
        ];
    }

    // ═══════════════════════════════════════
    // SUPPLIER DATA
    // ═══════════════════════════════════════
    if ($isAllType || $type === 'supplier') {
        // Old Supplier table
        $stmt = $db->prepare("SELECT * FROM Supplier WHERE shopId = :shopId {$dateClauses} ORDER BY date DESC LIMIT 50000");
        foreach ($baseParams as $k => $v) $stmt->bindValue($k, $v);
        $stmt->execute();
        $suppliers = $stmt->fetchAll();

        // Stock purchases (purchaseDate filter)
        $spDateClauses = '';
        $spDateParams = [];
        if ($dateFrom) {
            $df = (new DateTime($dateFrom . 'T00:00:00.000Z', new DateTimeZone('UTC')))
                ->modify("-{$utcOffsetMinutes} minutes")->format('Y-m-d H:i:s');
            $spDateClauses .= " AND purchaseDate >= :spDateFrom";
            $spDateParams[':spDateFrom'] = $df;
        }
        if ($dateTo) {
            $dt = (new DateTime($dateTo . 'T23:59:59.999Z', new DateTimeZone('UTC')))
                ->modify("-{$utcOffsetMinutes} minutes")->format('Y-m-d H:i:s');
            $spDateClauses .= " AND purchaseDate <= :spDateTo";
            $spDateParams[':spDateTo'] = $dt;
        }
        $spParams = array_merge([':shopId' => $shopId], $spDateParams);
        $stmt = $db->prepare("SELECT * FROM StockPurchase WHERE shopId = :shopId {$spDateClauses} ORDER BY purchaseDate DESC LIMIT 50000");
        foreach ($spParams as $k => $v) $stmt->bindValue($k, $v);
        $stmt->execute();
        $stockPurchases = $stmt->fetchAll();

        $itemsTotalCost = 0; $itemsTotalPaid = 0; $itemsTotalBalance = 0;
        $shippingTotalCost = 0; $shippingTotalPaid = 0; $shippingTotalBalance = 0;
        foreach ($stockPurchases as $sp) {
            $itemsTotalCost += (float)($sp['itemsTotalAmount'] ?? 0);
            $itemsTotalPaid += (float)($sp['itemsAmountPaid'] ?? 0);
            $itemsTotalBalance += (float)($sp['itemsBalance'] ?? 0);
            $shippingTotalCost += (float)($sp['shippingCostAmount'] ?? 0);
            $shippingTotalPaid += (float)($sp['shippingCostAmountPaid'] ?? 0);
            $shippingTotalBalance += (float)($sp['shippingCostBalance'] ?? 0);
        }

        $result['supplier'] = [
            'totalCost'   => array_sum(array_map(fn($s) => (float)$s['totalCost'], $suppliers)),
            'totalPaid'   => array_sum(array_map(fn($s) => (float)$s['amountPaid'], $suppliers)),
            'totalBalance' => array_sum(array_map(fn($s) => (float)$s['balance'], $suppliers)),
            'totalRecords' => count($suppliers),
            'items'       => array_map(fn($s) => [
                'id' => $s['id'], 'supplierName' => $s['supplierName'] ?? '', 'itemName' => $s['itemName'] ?? '',
                'totalCost' => (float)$s['totalCost'], 'amountPaid' => (float)$s['amountPaid'],
                'balance' => (float)$s['balance'], 'date' => formatDateFromDB($s['date']),
            ], $suppliers),
            'stockPurchasesItems'  => ['totalCost' => $itemsTotalCost, 'totalPaid' => $itemsTotalPaid, 'balance' => $itemsTotalBalance, 'records' => count($stockPurchases)],
            'stockPurchasesShipping' => ['totalCost' => $shippingTotalCost, 'totalPaid' => $shippingTotalPaid, 'balance' => $shippingTotalBalance],
        ];
    }

    // ═══════════════════════════════════════
    // NET PROFIT (if all types)
    // ═══════════════════════════════════════
    if ($isAllType) {
        $salesTotal = $result['sales']['totalRevenue'] ?? 0;
        $expensesTotal = $result['expenses']['totalExpenses'] ?? 0;
        $supplierBalance = $result['supplier']['totalBalance'] ?? 0;
        $creditBalance = $result['credit']['creditSales']['totalBalance'] ?? 0;
        $cashCreditBalance = $result['credit']['cashCredits']['totalBalance'] ?? 0;

        $result['netProfit'] = $salesTotal - $expensesTotal;
        $result['outstandingBalances'] = [
            'creditBalance'     => $creditBalance,
            'cashCreditBalance' => $cashCreditBalance,
            'supplierBalance'   => $supplierBalance,
        ];
    }

    jsonSuccess($result);
} catch (Throwable $e) {
    error_log('Generate report error: ' . $e->getMessage());
    jsonError('Internal server error', 500);
}