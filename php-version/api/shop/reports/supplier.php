<?php
/**
 * /api/shop/reports/supplier — Supplier report with aging, items vs shipping
 * Source: src/app/api/shop/reports/supplier/route.ts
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
    $now = time();

    // Date filter (applied to purchaseDate)
    $dateClauses = '';
    $dateParams = [];
    if ($dateFrom) {
        $df = (new DateTime($dateFrom . 'T00:00:00.000Z', new DateTimeZone('UTC')))
            ->modify("-{$utcOffsetMinutes} minutes")->format('Y-m-d H:i:s');
        $dateClauses .= " AND purchaseDate >= :dateFrom";
        $dateParams[':dateFrom'] = $df;
    }
    if ($dateTo) {
        $dt = (new DateTime($dateTo . 'T23:59:59.999Z', new DateTimeZone('UTC')))
            ->modify("-{$utcOffsetMinutes} minutes")->format('Y-m-d H:i:s');
        $dateClauses .= " AND purchaseDate <= :dateTo";
        $dateParams[':dateTo'] = $dt;
    }

    // Fetch stock purchases
    $spParams = array_merge([':shopId' => $shopId], $dateParams);
    $stmt = $db->prepare("SELECT * FROM StockPurchase WHERE shopId = :shopId {$dateClauses} ORDER BY purchaseDate DESC LIMIT 50000");
    foreach ($spParams as $k => $v) $stmt->bindValue($k, $v);
    $stmt->execute();
    $stockPurchases = $stmt->fetchAll();

    // Fetch stock purchase payments
    $spIds = array_column($stockPurchases, 'id');
    $spPayments = [];
    if (!empty($spIds)) {
        $placeholders = implode(',', array_fill(0, count($spIds), '?'));
        $stmt = $db->prepare("SELECT * FROM StockPurchasePayment WHERE stockPurchaseId IN ({$placeholders}) ORDER BY date DESC");
        $stmt->execute($spIds);
        $spPayments = $stmt->fetchAll();
    }
    $paymentsBySpId = [];
    foreach ($spPayments as $p) {
        $paymentsBySpId[$p['stockPurchaseId']][] = $p;
    }

    // Separate totals: Items vs Shipping
    $itemsTotalPurchased = 0; $itemsTotalPaid = 0; $itemsTotalBalance = 0; $itemsRecords = 0;
    $shippingTotalPurchased = 0; $shippingTotalPaid = 0; $shippingTotalBalance = 0; $shippingRecords = 0;

    // Aging
    $aging = [
        'current'  => ['count' => 0, 'amount' => 0],
        'aging'    => ['count' => 0, 'amount' => 0],
        'old'      => ['count' => 0, 'amount' => 0],
        'critical' => ['count' => 0, 'amount' => 0],
    ];

    // Supplier groups
    $itemsSupplierMap = [];
    $shippingSupplierMap = [];

    $mappedPurchases = [];
    foreach ($stockPurchases as $sp) {
        $itemsTA = (float)($sp['itemsTotalAmount'] ?? 0);
        $itemsAP = (float)($sp['itemsAmountPaid'] ?? 0);
        $itemsBal = (float)($sp['itemsBalance'] ?? 0);
        $shipTA = (float)($sp['shippingCostAmount'] ?? 0);
        $shipAP = (float)($sp['shippingCostAmountPaid'] ?? 0);
        $shipBal = (float)($sp['shippingCostBalance'] ?? 0);

        $itemsTotalPurchased += $itemsTA;
        $itemsTotalPaid += $itemsAP;
        $itemsTotalBalance += $itemsBal;
        if ($itemsTA > 0) $itemsRecords++;

        $shippingTotalPurchased += $shipTA;
        $shippingTotalPaid += $shipAP;
        $shippingTotalBalance += $shipBal;
        if ($shipTA > 0) $shippingRecords++;

        // Aging
        $bal = $itemsBal + $shipBal;
        if ($bal > 0) {
            $daysAgo = (int)floor(($now - strtotime($sp['purchaseDate'])) / 86400);
            if ($daysAgo <= 30) { $aging['current']['count']++; $aging['current']['amount'] += $bal; }
            elseif ($daysAgo <= 60) { $aging['aging']['count']++; $aging['aging']['amount'] += $bal; }
            elseif ($daysAgo <= 90) { $aging['old']['count']++; $aging['old']['amount'] += $bal; }
            else { $aging['critical']['count']++; $aging['critical']['amount'] += $bal; }
        }

        // Group items suppliers
        if ($itemsTA > 0) {
            $name = trim($sp['supplierName'] ?? '') ?: 'Unknown Supplier';
            if (!isset($itemsSupplierMap[$name])) {
                $itemsSupplierMap[$name] = ['name' => $name, 'totalPurchased' => 0, 'totalPaid' => 0, 'balance' => 0, 'recordCount' => 0];
            }
            $itemsSupplierMap[$name]['totalPurchased'] += $itemsTA;
            $itemsSupplierMap[$name]['totalPaid'] += $itemsAP;
            $itemsSupplierMap[$name]['balance'] += $itemsBal;
            $itemsSupplierMap[$name]['recordCount']++;
        }

        // Group shipping suppliers
        if ($shipTA > 0) {
            $name = trim($sp['shippingCostName'] ?? '') ?: 'Unknown Shipping Supplier';
            if (!isset($shippingSupplierMap[$name])) {
                $shippingSupplierMap[$name] = ['name' => $name, 'totalPurchased' => 0, 'totalPaid' => 0, 'balance' => 0, 'recordCount' => 0];
            }
            $shippingSupplierMap[$name]['totalPurchased'] += $shipTA;
            $shippingSupplierMap[$name]['totalPaid'] += $shipAP;
            $shippingSupplierMap[$name]['balance'] += $shipBal;
            $shippingSupplierMap[$name]['recordCount']++;
        }

        // Map payments
        $spPayList = [];
        $spid = $sp['id'];
        if (isset($paymentsBySpId[$spid])) {
            foreach ($paymentsBySpId[$spid] as $p) {
                $spPayList[] = [
                    'id'           => $p['id'],
                    'paymentType'  => $p['paymentType'] ?? 'items',
                    'amount'       => (float)$p['amount'],
                    'paymentMode'  => $p['paymentMode'] ?? '',
                    'date'         => formatDateFromDB($p['date']),
                ];
            }
        }

        $grandTotal = $itemsTA + $shipTA;
        $grandPaid = $itemsAP + $shipAP;
        $grandBal = $itemsBal + $shipBal;
        $status = $grandBal <= 0 ? 'paid' : ($grandPaid > 0 ? 'partial' : 'unpaid');

        $mappedPurchases[] = [
            'id'                     => $sp['id'],
            'supplierName'           => $sp['supplierName'] ?? '',
            'purchaseDate'           => formatDateFromDB($sp['purchaseDate']),
            'deadline'               => $sp['deadline'] ? formatDateFromDB($sp['deadline']) : null,
            'items'                  => $sp['items'] ?? '',
            'itemsTotalAmount'       => $itemsTA,
            'itemsPaid'              => $itemsAP,
            'itemsBalance'           => $itemsBal,
            'itemsPaymentStatus'     => $sp['itemsPaymentStatus'] ?? '',
            'shippingCostName'       => $sp['shippingCostName'] ?? '',
            'shippingCostAmount'     => $shipTA,
            'shippingPaid'           => $shipAP,
            'shippingBalance'        => $shipBal,
            'shippingPaymentStatus'  => $sp['shippingPaymentStatus'] ?? '',
            'grandTotal'             => $grandTotal,
            'grandPaid'              => $grandPaid,
            'grandBalance'           => $grandBal,
            'status'                 => $status,
            'payments'               => $spPayList,
        ];
    }

    // Sort supplier groups by balance desc
    usort($itemsSupplierMap, fn($a, $b) => $b['balance'] - $a['balance']);
    usort($shippingSupplierMap, fn($a, $b) => $b['balance'] - $a['balance']);

    jsonSuccess([
        'stockPurchases'    => $mappedPurchases,
        'itemsSuppliers'    => array_values($itemsSupplierMap),
        'shippingSuppliers' => array_values($shippingSupplierMap),
        'aging'             => $aging,
        'itemsTotals'       => [
            'totalPurchased' => $itemsTotalPurchased,
            'totalPaid'      => $itemsTotalPaid,
            'totalBalance'   => $itemsTotalBalance,
            'recordCount'    => $itemsRecords,
            'supplierCount'  => count($itemsSupplierMap),
        ],
        'shippingTotals'    => [
            'totalPurchased' => $shippingTotalPurchased,
            'totalPaid'      => $shippingTotalPaid,
            'totalBalance'   => $shippingTotalBalance,
            'recordCount'    => $shippingRecords,
            'supplierCount'  => count($shippingSupplierMap),
        ],
    ]);
} catch (Throwable $e) {
    error_log('Supplier report error: ' . $e->getMessage());
    jsonError('Internal server error', 500);
}