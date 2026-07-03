<?php
/**
 * /api/shop/reports/net-profit — Net profit report with credit analysis
 * Source: src/app/api/shop/reports/net-profit/route.ts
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
    if (!userHasShopAccess($user, $shopId)) jsonError('Access denied', 403);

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

    $baseParams = array_merge([':shopId' => $shopId], $dateParams);

    // Fetch cash sales
    $stmt = $db->prepare("SELECT * FROM Sale WHERE shopId = :shopId {$dateClauses} LIMIT 50000");
    foreach ($baseParams as $k => $v) $stmt->bindValue($k, $v);
    $stmt->execute();
    $cashSales = $stmt->fetchAll();

    // Fetch credit sales
    $stmt = $db->prepare("SELECT * FROM CreditSale WHERE shopId = :shopId {$dateClauses} LIMIT 50000");
    foreach ($baseParams as $k => $v) $stmt->bindValue($k, $v);
    $stmt->execute();
    $creditSales = $stmt->fetchAll();

    // Fetch credit payments
    $csIds = array_column($creditSales, 'id');
    $creditPaymentsBySaleId = [];
    if (!empty($csIds)) {
        $placeholders = implode(',', array_fill(0, count($csIds), '?'));
        $stmt = $db->prepare("SELECT * FROM CreditPayment WHERE creditSaleId IN ({$placeholders})");
        $stmt->execute($csIds);
        $creditPayments = $stmt->fetchAll();
        foreach ($creditPayments as $p) {
            $creditPaymentsBySaleId[$p['creditSaleId']][] = (float)$p['amount'];
        }
    }

    // Fetch cash credits
    $stmt = $db->prepare("SELECT * FROM CashCredit WHERE shopId = :shopId {$dateClauses} LIMIT 50000");
    foreach ($baseParams as $k => $v) $stmt->bindValue($k, $v);
    $stmt->execute();
    $cashCredits = $stmt->fetchAll();

    // Fetch cash payments
    $ccIds = array_column($cashCredits, 'id');
    $cashPaymentsByCreditId = [];
    if (!empty($ccIds)) {
        $placeholders = implode(',', array_fill(0, count($ccIds), '?'));
        $stmt = $db->prepare("SELECT * FROM CashPayment WHERE cashCreditId IN ({$placeholders})");
        $stmt->execute($ccIds);
        $cashPayments = $stmt->fetchAll();
        foreach ($cashPayments as $p) {
            $cashPaymentsByCreditId[$p['cashCreditId']][] = (float)$p['amount'];
        }
    }

    // Fetch expenses
    $stmt = $db->prepare("SELECT * FROM Expense WHERE shopId = :shopId {$dateClauses} LIMIT 50000");
    foreach ($baseParams as $k => $v) $stmt->bindValue($k, $v);
    $stmt->execute();
    $expenses = $stmt->fetchAll();

    // Batch-fetch stock items for buying price lookup
    $allStockIds = [];
    foreach ($cashSales as $s) { if ($s['stockId']) $allStockIds[] = $s['stockId']; }
    foreach ($creditSales as $c) { if ($c['stockId']) $allStockIds[] = $c['stockId']; }
    $uniqueStockIds = array_unique($allStockIds);
    $stockMap = [];
    if (!empty($uniqueStockIds)) {
        $placeholders = implode(',', array_fill(0, count($uniqueStockIds), '?'));
        $stmt = $db->prepare("SELECT id, buyingPrice FROM Stock WHERE id IN ({$placeholders})");
        $stmt->execute(array_values($uniqueStockIds));
        foreach ($stmt->fetchAll() as $s) {
            $stockMap[$s['id']] = (float)$s['buyingPrice'];
        }
    }

    // 1. Cash Sale Profit
    $cashOnlyProfit = 0; $cashSaleRevenue = 0;
    foreach ($cashSales as $sale) {
        $buyingPrice = $sale['stockId'] ? ($stockMap[$sale['stockId']] ?? 0) : 0;
        $unitPrice = (float)$sale['unitPrice'];
        $qty = (float)$sale['quantity'];
        $cashOnlyProfit += ($unitPrice - $buyingPrice) * $qty;
        $cashSaleRevenue += (float)$sale['totalPrice'];
    }
    $cashSaleCostOfGoods = $cashSaleRevenue - $cashOnlyProfit;
    $cashSaleCount = count($cashSales);

    // 2. Item Credit Analysis
    $fullyPaidCreditProfit = 0; $allCreditProfit = 0;
    $outstandingTotal = 0; $outstandingCollected = 0; $outstandingBalance = 0;
    $outstandingProfit = 0; $outstandingExtraCharges = 0; $outstandingServiceCharges = 0;
    $outstandingCashGiven = 0; $outstandingDeductedCharges = 0;
    $fullyPaidServiceCharges = 0; $fullyPaidCashGiven = 0;
    $fullyPaidCount = 0; $unpaidCount = 0; $partialCount = 0;

    foreach ($creditSales as $cs) {
        $buyingPrice = $cs['stockId'] ? ($stockMap[$cs['stockId']] ?? 0) : 0;
        $eachUnit = (float)($cs['eachUnit'] ?? 0);
        $qty = (float)($cs['quantity'] ?? 0);
        $total = (float)$cs['total'];
        $balance = (float)$cs['balance'];
        $status = $cs['status'];

        // Parse extra charges
        $extraChargeAmount = 0; $serviceChargeAmount = 0; $cashGivenAmount = 0; $deductedChargeAmount = 0;
        try {
            $charges = json_decode($cs['extraCharges'] ?: '[]', true) ?: [];
            foreach ($charges as $c) {
                $amt = (float)($c['amount'] ?? 0);
                $extraChargeAmount += $amt;
                if (($c['chargeType'] ?? '') === 'service') $serviceChargeAmount += $amt;
                if (($c['chargeType'] ?? '') === 'cash') $cashGivenAmount += $amt;
                if (!empty($c['deductFrom'])) $deductedChargeAmount += $amt;
            }
        } catch (Throwable $e) {}

        $itemProfit = ($eachUnit - $buyingPrice) * $qty + $extraChargeAmount;
        $allCreditProfit += $itemProfit;

        $payments = $creditPaymentsBySaleId[$cs['id']] ?? [];
        $totalPayments = array_sum($payments);

        if ($status === 'paid') {
            $fullyPaidCreditProfit += $itemProfit;
            $fullyPaidServiceCharges += $serviceChargeAmount;
            $fullyPaidCashGiven += $cashGivenAmount;
            $fullyPaidCount++;
        } else {
            $outstandingTotal += $total;
            $outstandingCollected += $totalPayments;
            $outstandingBalance += $balance;
            $outstandingProfit += $itemProfit;
            $outstandingExtraCharges += $extraChargeAmount;
            $outstandingServiceCharges += $serviceChargeAmount;
            $outstandingCashGiven += $cashGivenAmount;
            $outstandingDeductedCharges += $deductedChargeAmount;
            if ($status === 'unpaid') $unpaidCount++;
            else $partialCount++;
        }
    }

    $cashSaleProfit = $cashOnlyProfit + $fullyPaidCreditProfit;

    // 3. Cash Credit Analysis
    $ccTotalLent = 0; $ccCollected = 0; $ccBalance = 0;
    $ccFullyPaidCount = 0; $ccUnpaidCount = 0; $ccPartialCount = 0;

    foreach ($cashCredits as $cc) {
        $amt = (float)$cc['amount'];
        $bal = (float)$cc['balance'];
        $status = $cc['status'];

        $payments = $cashPaymentsByCreditId[$cc['id']] ?? [];
        $totalPayments = array_sum($payments);

        if ($status === 'paid') {
            $ccFullyPaidCount++;
        } else {
            $ccTotalLent += $amt;
            $ccCollected += $totalPayments;
            $ccBalance += $bal;
            if ($status === 'unpaid') $ccUnpaidCount++;
            else $ccPartialCount++;
        }
    }

    $totalExpenses = array_sum(array_map(fn($e) => (float)$e['amount'], $expenses));
    $expenseCount = count($expenses);

    $moneyAtRisk = $outstandingBalance + $outstandingExtraCharges + $ccBalance;
    $expectedProfit = $cashSaleProfit + $outstandingProfit - $totalExpenses;
    $realProfit = $expectedProfit - $moneyAtRisk;

    jsonSuccess([
        'cashSale' => [
            'profit'              => $cashSaleProfit,
            'cashOnlyProfit'      => $cashOnlyProfit,
            'paidCreditProfit'    => $fullyPaidCreditProfit,
            'paidServiceCharges'  => $fullyPaidServiceCharges,
            'paidCashGiven'       => $fullyPaidCashGiven,
            'revenue'             => $cashSaleRevenue,
            'costOfGoods'         => $cashSaleCostOfGoods,
            'count'               => $cashSaleCount,
            'fullyPaidCreditCount' => $fullyPaidCount,
        ],
        'itemCredit' => [
            'profit'             => $allCreditProfit,
            'outstandingProfit'  => $outstandingProfit,
            'total'              => $outstandingTotal,
            'grandTotal'         => $outstandingTotal + $outstandingExtraCharges,
            'collected'          => $outstandingCollected,
            'balance'            => $outstandingBalance,
            'extraCharges'       => $outstandingExtraCharges,
            'serviceCharges'     => $outstandingServiceCharges,
            'cashGiven'          => $outstandingCashGiven,
            'deductedCharges'    => $outstandingDeductedCharges,
            'fullyPaidCount'     => $fullyPaidCount,
            'unpaidCount'        => $unpaidCount,
            'partialCount'       => $partialCount,
            'totalCount'         => count($creditSales),
        ],
        'cashCredit' => [
            'totalLent'     => $ccTotalLent,
            'collected'     => $ccCollected,
            'balance'       => $ccBalance,
            'fullyPaidCount' => $ccFullyPaidCount,
            'unpaidCount'   => $ccUnpaidCount,
            'partialCount'  => $ccPartialCount,
            'totalCount'    => count($cashCredits),
        ],
        'expenses' => [
            'total'  => $totalExpenses,
            'count'  => $expenseCount,
        ],
        'moneyAtRisk'    => $moneyAtRisk,
        'expectedProfit' => $expectedProfit,
        'realProfit'     => $realProfit,
    ]);
} catch (Throwable $e) {
    error_log('Net profit report error: ' . $e->getMessage());
    jsonError('Internal server error', 500);
}