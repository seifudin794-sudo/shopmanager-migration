<?php
/**
 * /api/shop/reports/payments — Payment history report (supplier, credit, cash_credit tabs)
 * Source: src/app/api/shop/reports/payments/route.ts
 */
require_once __DIR__ . '/../../../config/helpers.php';

if ($_SERVER['REQUEST_METHOD'] !== 'GET') jsonError('Method not allowed', 405);

$user = authenticate();
if (!$user) jsonError('Unauthorized', 401);

try {
    $shopId = getQueryParam('shopId');
    $dateFrom = getQueryParam('dateFrom') ?? '';
    $dateTo = getQueryParam('dateTo') ?? '';
    $paymentTab = getQueryParam('tab') ?? 'supplier';

    if (!$shopId) jsonError('Missing shopId');
    if (!userHasShopAccess($user, $shopId)) jsonError('Access denied', 403);

    $db = getDB();
    $utcOffsetMinutes = (int)(getQueryParam('utcOffset') ?? '0');

    // Date filter clauses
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

    // ═══════════════════════════════════════
    // SUPPLIER PAYMENTS TAB
    // ═══════════════════════════════════════
    if ($paymentTab === 'supplier') {
        $params = array_merge([':shopId' => $shopId], $dateParams);
        $stmt = $db->prepare(
            "SELECT spp.*, sp.supplierName, sp.shippingCostName
             FROM StockPurchasePayment spp
             LEFT JOIN StockPurchase sp ON spp.stockPurchaseId = sp.id
             WHERE spp.shopId = :shopId {$dateClauses}
             ORDER BY spp.date DESC LIMIT 50000"
        );
        foreach ($params as $k => $v) $stmt->bindValue($k, $v);
        $stmt->execute();
        $rows = $stmt->fetchAll();

        $mapped = [];
        foreach ($rows as $p) {
            $isShipping = ($p['paymentType'] ?? '') === 'shipping';
            $mapped[] = [
                'id'             => $p['id'],
                'type'           => 'stock_purchase',
                'date'           => formatDateFromDB($p['date']),
                'entityName'     => $isShipping ? ($p['shippingCostName'] ?? 'Unknown Shipping') : ($p['supplierName'] ?? 'Unknown'),
                'description'    => $isShipping ? 'Shipping cost payment' : 'Items payment',
                'amount'         => (float)$p['amount'],
                'paymentMode'    => $p['paymentMode'] ?? '',
                'paymentType'    => $p['paymentType'] ?? 'items',
                'recordedByName' => $p['recordedByName'] ?? '',
            ];
        }

        $itemsRows = array_filter($mapped, fn($r) => $r['paymentType'] === 'items');
        $shippingRows = array_filter($mapped, fn($r) => $r['paymentType'] === 'shipping');

        $summary = [
            'totalPaid'          => array_sum(array_map(fn($r) => $r['amount'], $mapped)),
            'totalPayments'      => count($mapped),
            'itemsTotalPaid'     => array_sum(array_map(fn($r) => $r['amount'], $itemsRows)),
            'itemsPaymentCount'  => count($itemsRows),
            'itemsCashTotal'     => array_sum(array_map(fn($r) => $r['paymentMode'] === 'cash' ? $r['amount'] : 0, $itemsRows)),
            'itemsMpesaTotal'    => array_sum(array_map(fn($r) => $r['paymentMode'] === 'mpesa' ? $r['amount'] : 0, $itemsRows)),
            'itemsBankTotal'     => array_sum(array_map(fn($r) => $r['paymentMode'] === 'bank' ? $r['amount'] : 0, $itemsRows)),
            'shippingTotalPaid'  => array_sum(array_map(fn($r) => $r['amount'], $shippingRows)),
            'shippingPaymentCount' => count($shippingRows),
            'shippingCashTotal'  => array_sum(array_map(fn($r) => $r['paymentMode'] === 'cash' ? $r['amount'] : 0, $shippingRows)),
            'shippingMpesaTotal' => array_sum(array_map(fn($r) => $r['paymentMode'] === 'mpesa' ? $r['amount'] : 0, $shippingRows)),
            'shippingBankTotal'  => array_sum(array_map(fn($r) => $r['paymentMode'] === 'bank' ? $r['amount'] : 0, $shippingRows)),
        ];

        jsonSuccess(['payments' => array_values($mapped), 'summary' => $summary]);

    // ═══════════════════════════════════════
    // CREDIT PAYMENTS TAB
    // ═══════════════════════════════════════
    } elseif ($paymentTab === 'credit') {
        $params = array_merge([':shopId' => $shopId], $dateParams);
        $stmt = $db->prepare(
            "SELECT cp.*, cs.creditorName, cs.itemName, cs.extraCharges
             FROM CreditPayment cp
             LEFT JOIN CreditSale cs ON cp.creditSaleId = cs.id
             WHERE cp.shopId = :shopId {$dateClauses}
             ORDER BY cp.date DESC LIMIT 50000"
        );
        foreach ($params as $k => $v) $stmt->bindValue($k, $v);
        $stmt->execute();
        $rows = $stmt->fetchAll();

        $mapped = [];
        foreach ($rows as $p) {
            // Parse extra charges from linked credit sale
            $ecList = []; $ecServiceTotal = 0; $ecCashTotal = 0;
            try {
                $charges = json_decode($p['extraCharges'] ?: '[]', true) ?: [];
                $ecList = $charges;
                foreach ($charges as $c) {
                    $amt = (float)($c['amount'] ?? 0);
                    if (($c['chargeType'] ?? '') === 'service') $ecServiceTotal += $amt;
                    if (($c['chargeType'] ?? '') === 'cash') $ecCashTotal += $amt;
                }
            } catch (Throwable $e) {}

            $mapped[] = [
                'id'                     => $p['id'],
                'date'                   => formatDateFromDB($p['date']),
                'creditorName'           => $p['creditorName'] ?? 'Unknown',
                'itemName'               => $p['itemName'] ?? '-',
                'amount'                 => (float)$p['amount'],
                'paymentMode'            => $p['paymentMode'] ?? '',
                'recordedByName'         => $p['recordedByName'] ?? '',
                'extraCharges'           => $ecList,
                'extraChargesServiceTotal' => $ecServiceTotal,
                'extraChargesCashTotal'  => $ecCashTotal,
            ];
        }

        $summary = [
            'totalCollected'  => array_sum(array_map(fn($r) => $r['amount'], $mapped)),
            'totalPayments'   => count($mapped),
            'cashTotal'       => array_sum(array_map(fn($r) => $r['paymentMode'] === 'cash' ? $r['amount'] : 0, $mapped)),
            'mpesaTotal'      => array_sum(array_map(fn($r) => $r['paymentMode'] === 'mpesa' ? $r['amount'] : 0, $mapped)),
            'bankTotal'       => array_sum(array_map(fn($r) => $r['paymentMode'] === 'bank' ? $r['amount'] : 0, $mapped)),
        ];

        jsonSuccess(['payments' => $mapped, 'summary' => $summary]);

    // ═══════════════════════════════════════
    // CASH CREDIT PAYMENTS TAB
    // ═══════════════════════════════════════
    } elseif ($paymentTab === 'cash_credit') {
        $params = array_merge([':shopId' => $shopId], $dateParams);
        $stmt = $db->prepare(
            "SELECT cp.*, cc.creditorName, cc.reason
             FROM CashPayment cp
             LEFT JOIN CashCredit cc ON cp.cashCreditId = cc.id
             WHERE cp.shopId = :shopId {$dateClauses}
             ORDER BY cp.date DESC LIMIT 50000"
        );
        foreach ($params as $k => $v) $stmt->bindValue($k, $v);
        $stmt->execute();
        $rows = $stmt->fetchAll();

        $mapped = [];
        foreach ($rows as $p) {
            $mapped[] = [
                'id'             => $p['id'],
                'date'           => formatDateFromDB($p['date']),
                'creditorName'   => $p['creditorName'] ?? 'Unknown',
                'reason'         => $p['reason'] ?? '-',
                'amount'         => (float)$p['amount'],
                'paymentMode'    => $p['paymentMode'] ?? '',
                'recordedByName' => $p['recordedByName'] ?? '',
            ];
        }

        $summary = [
            'totalCollected'  => array_sum(array_map(fn($r) => $r['amount'], $mapped)),
            'totalPayments'   => count($mapped),
            'cashTotal'       => array_sum(array_map(fn($r) => $r['paymentMode'] === 'cash' ? $r['amount'] : 0, $mapped)),
            'mpesaTotal'      => array_sum(array_map(fn($r) => $r['paymentMode'] === 'mpesa' ? $r['amount'] : 0, $mapped)),
            'bankTotal'       => array_sum(array_map(fn($r) => $r['paymentMode'] === 'bank' ? $r['amount'] : 0, $mapped)),
        ];

        jsonSuccess(['payments' => $mapped, 'summary' => $summary]);

    } else {
        jsonError('Invalid tab');
    }
} catch (Throwable $e) {
    error_log('Payment history report error: ' . $e->getMessage());
    jsonError('Internal server error', 500);
}