<?php
/**
 * /api/shop/reports/credit — Credit sales & cash credits report with totals
 * Source: src/app/api/shop/reports/credit/route.ts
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
    $whereDate = $dateClauses;

    // Fetch credit sales
    $csParams = array_merge([':shopId' => $shopId], $dateParams);
    $stmt = $db->prepare("SELECT * FROM CreditSale WHERE shopId = :shopId {$whereDate} ORDER BY date DESC LIMIT 50000");
    foreach ($csParams as $k => $v) $stmt->bindValue($k, $v);
    $stmt->execute();
    $creditSales = $stmt->fetchAll();

    // Fetch credit payments for all fetched credit sales
    $csIds = array_column($creditSales, 'id');
    $creditPayments = [];
    if (!empty($csIds)) {
        $placeholders = implode(',', array_fill(0, count($csIds), '?'));
        $stmt = $db->prepare("SELECT * FROM CreditPayment WHERE creditSaleId IN ({$placeholders}) ORDER BY date DESC");
        $stmt->execute($csIds);
        $creditPayments = $stmt->fetchAll();
    }

    // Group payments by creditSaleId
    $paymentsByCreditId = [];
    foreach ($creditPayments as $p) {
        $paymentsByCreditId[$p['creditSaleId']][] = $p;
    }

    // Fetch cash credits
    $ccParams = array_merge([':shopId' => $shopId], $dateParams);
    $stmt = $db->prepare("SELECT * FROM CashCredit WHERE shopId = :shopId {$whereDate} ORDER BY date DESC LIMIT 50000");
    foreach ($ccParams as $k => $v) $stmt->bindValue($k, $v);
    $stmt->execute();
    $cashCredits = $stmt->fetchAll();

    // Fetch cash payments
    $ccIds = array_column($cashCredits, 'id');
    $cashPayments = [];
    if (!empty($ccIds)) {
        $placeholders = implode(',', array_fill(0, count($ccIds), '?'));
        $stmt = $db->prepare("SELECT * FROM CashPayment WHERE cashCreditId IN ({$placeholders}) ORDER BY date DESC");
        $stmt->execute($ccIds);
        $cashPayments = $stmt->fetchAll();
    }
    $paymentsByCashId = [];
    foreach ($cashPayments as $p) {
        $paymentsByCashId[$p['cashCreditId']][] = $p;
    }

    $now = new DateTime();
    $nowTs = $now->getTimestamp();

    // Helper to parse extra charges
    $parseExtraCharges = function ($json) {
        try {
            $charges = json_decode($json ?: '[]', true) ?: [];
        } catch (Throwable $e) {
            $charges = [];
        }
        $total = 0; $serviceTotal = 0; $cashTotal = 0; $deductedTotal = 0;
        foreach ($charges as $c) {
            $amt = (float)($c['amount'] ?? 0);
            $total += $amt;
            if (($c['chargeType'] ?? '') === 'service') $serviceTotal += $amt;
            if (($c['chargeType'] ?? '') === 'cash') $cashTotal += $amt;
            if (!empty($c['deductFrom'])) $deductedTotal += $amt;
        }
        return ['list' => $charges, 'total' => $total, 'serviceTotal' => $serviceTotal, 'cashTotal' => $cashTotal, 'deductedTotal' => $deductedTotal];
    };

    // Item Credit Stats
    $itemCreditGrandTotal = 0; $itemCreditGrandBalance = 0;
    $itemCreditTotal = 0; $itemCreditPaid = 0; $itemCreditBalance = 0;
    $itemCreditExtraChargesTotal = 0; $itemCreditDeductedChargesTotal = 0;
    $itemUnpaid = 0; $itemPartial = 0; $itemPaid = 0; $itemOverdue = 0;

    $mappedCreditSales = [];
    foreach ($creditSales as $c) {
        $ec = $parseExtraCharges($c['extraCharges']);
        $total = (float)$c['total'];
        $balance = (float)$c['balance'];
        $paid = $total - $balance;
        $grandTotal = $total + $ec['total'];
        $grandBalance = $ec['total'] + $balance;

        $itemCreditTotal += $total;
        $itemCreditPaid += $paid;
        $itemCreditBalance += $balance;
        $itemCreditGrandTotal += $grandTotal;
        $itemCreditGrandBalance += $grandBalance;
        $itemCreditExtraChargesTotal += $ec['total'];
        if ($c['status'] !== 'paid') $itemCreditDeductedChargesTotal += $ec['deductedTotal'];

        if ($c['status'] === 'unpaid') $itemUnpaid++;
        elseif ($c['status'] === 'partial') $itemPartial++;
        elseif ($c['status'] === 'paid') $itemPaid++;

        // Overdue check
        $isOverdue = false;
        if ($c['status'] !== 'paid' && $c['deadline']) {
            if (strtotime($c['deadline']) < $nowTs) {
                $isOverdue = true;
                $itemOverdue++;
            }
        }

        // Map payments
        $csPayments = [];
        $pid = $c['id'];
        if (isset($paymentsByCreditId[$pid])) {
            foreach ($paymentsByCreditId[$pid] as $p) {
                $csPayments[] = ['id' => $p['id'], 'amount' => (float)$p['amount'], 'date' => formatDateFromDB($p['date'])];
            }
        }

        $mappedCreditSales[] = [
            'id'                    => $c['id'],
            'creditorName'          => $c['creditorName'] ?? '',
            'itemSource'            => $c['itemSource'] ?? '',
            'itemName'              => $c['itemName'] ?? '',
            'quantity'              => (float)($c['quantity'] ?? 0),
            'total'                 => $total,
            'eachUnit'              => (float)($c['eachUnit'] ?? 0),
            'grandTotal'            => $grandTotal,
            'grandBalance'          => $grandBalance,
            'paid'                  => $paid,
            'balance'               => $balance,
            'status'                => $c['status'],
            'deadline'              => $c['deadline'] ? formatDateFromDB($c['deadline']) : null,
            'date'                  => formatDateFromDB($c['date']),
            'isOverdue'             => $isOverdue,
            'extraCharges'          => $ec['list'],
            'extraChargesTotal'     => $ec['total'],
            'extraChargesServiceTotal' => $ec['serviceTotal'],
            'extraChargesCashTotal' => $ec['cashTotal'],
            'extraChargesDeductedTotal' => $ec['deductedTotal'],
            'payments'              => $csPayments,
        ];
    }

    // Cash Credit Stats
    $cashCreditTotal = 0; $cashCreditPaid = 0; $cashCreditBalance = 0;
    $cashUnpaid = 0; $cashPartial = 0; $cashPaidCount = 0; $cashOverdue = 0;

    $mappedCashCredits = [];
    foreach ($cashCredits as $c) {
        $amt = (float)$c['amount'];
        $bal = (float)$c['balance'];
        $cashCreditTotal += $amt;
        $cashCreditPaid += ($amt - $bal);
        $cashCreditBalance += $bal;

        if ($c['status'] === 'unpaid') $cashUnpaid++;
        elseif ($c['status'] === 'partial') $cashPartial++;
        elseif ($c['status'] === 'paid') $cashPaidCount++;

        $isOverdue = false;
        if ($c['status'] !== 'paid' && $c['deadline']) {
            if (strtotime($c['deadline']) < $nowTs) {
                $isOverdue = true;
                $cashOverdue++;
            }
        }

        $ccPayments = [];
        $pid = $c['id'];
        if (isset($paymentsByCashId[$pid])) {
            foreach ($paymentsByCashId[$pid] as $p) {
                $ccPayments[] = ['id' => $p['id'], 'amount' => (float)$p['amount'], 'date' => formatDateFromDB($p['date'])];
            }
        }

        $mappedCashCredits[] = [
            'id'             => $c['id'],
            'creditorName'   => $c['creditorName'] ?? '',
            'amount'         => $amt,
            'balance'        => $bal,
            'status'         => $c['status'],
            'deadline'       => $c['deadline'] ? formatDateFromDB($c['deadline']) : null,
            'date'           => formatDateFromDB($c['date']),
            'deductFromSales'=> (bool)($c['deductFromSales'] ?? false),
            'reason'         => $c['reason'] ?? '',
            'isOverdue'      => $isOverdue,
            'payments'       => $ccPayments,
        ];
    }

    jsonSuccess([
        'creditSales' => $mappedCreditSales,
        'cashCredits' => $mappedCashCredits,
        'totals' => [
            'totalOutstanding' => $itemCreditGrandBalance + $cashCreditBalance,
            'totalPaid'        => $itemCreditPaid + $cashCreditPaid,
            'totalRecords'     => count($creditSales) + count($cashCredits),
            'itemCreditTotal'  => $itemCreditTotal,
            'itemCreditGrandTotal' => $itemCreditGrandTotal,
            'itemCreditPaid'   => $itemCreditPaid,
            'itemCreditBalance' => $itemCreditBalance,
            'itemCreditGrandBalance' => $itemCreditGrandBalance,
            'itemCreditExtraChargesTotal' => $itemCreditExtraChargesTotal,
            'itemCreditDeductedChargesTotal' => $itemCreditDeductedChargesTotal,
            'itemUnpaid'       => $itemUnpaid,
            'itemPartial'      => $itemPartial,
            'itemPaid'         => $itemPaid,
            'itemOverdue'      => $itemOverdue,
            'cashCreditTotal'  => $cashCreditTotal,
            'cashCreditPaid'   => $cashCreditPaid,
            'cashCreditBalance' => $cashCreditBalance,
            'cashUnpaid'       => $cashUnpaid,
            'cashPartial'      => $cashPartial,
            'cashPaid'         => $cashPaidCount,
            'cashOverdue'      => $cashOverdue,
        ],
    ]);
} catch (Throwable $e) {
    error_log('Credit report error: ' . $e->getMessage());
    jsonError('Internal server error', 500);
}