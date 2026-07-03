<?php
/**
 * /api/shop/reports/stock — Stock distribution, summary, old/dead stock
 * Source: src/app/api/shop/reports/stock/route.ts
 */
require_once __DIR__ . '/../../../config/helpers.php';

if ($_SERVER['REQUEST_METHOD'] !== 'GET') jsonError('Method not allowed', 405);

$user = authenticate();
if (!$user) jsonError('Unauthorized', 401);

try {
    $shopId = getQueryParam('shopId');
    if (!$shopId) jsonError('shopId is required');
    if (!userHasShopAccess($user, $shopId)) jsonError('Access denied to this shop', 403);

    $db = getDB();

    // Fetch all stock items
    $stmt = $db->prepare("SELECT * FROM Stock WHERE shopId = :shopId ORDER BY dateAdded DESC LIMIT 50000");
    $stmt->execute([':shopId' => $shopId]);
    $stockItems = $stmt->fetchAll();

    // Fetch sales grouped by stockId
    $stmt = $db->prepare("SELECT stockId, SUM(quantity) as totalSold FROM Sale WHERE shopId = :shopId GROUP BY stockId LIMIT 50000");
    $stmt->execute([':shopId' => $shopId]);
    $salesByStock = $stmt->fetchAll();

    $salesMap = [];
    foreach ($salesByStock as $s) {
        if ($s['stockId']) $salesMap[$s['stockId']] = (float)$s['totalSold'];
    }

    // Summary
    $totalItems = count($stockItems);
    $totalQuantity = 0;
    $totalStockValue = 0;
    $totalSaleValue = 0;
    $lowStockCount = 0;

    foreach ($stockItems as $s) {
        $qty = (float)$s['quantity'];
        $bp = (float)($s['buyingPrice'] ?? 0);
        $sp = (float)($s['sellingPrice'] ?? 0);
        $thresh = (float)($s['threshold'] ?? 0);

        $totalQuantity += $qty;
        $totalStockValue += $qty * $bp;
        $totalSaleValue += $qty * $sp;
        if ($qty > 0 && $qty <= $thresh) $lowStockCount++;
    }
    $profitEstimate = $totalSaleValue - $totalStockValue;

    // Old Stock (dead/slow) calculation
    $now = time();
    $oldStockItems = [];

    foreach ($stockItems as $item) {
        $qty = (float)$item['quantity'];
        $totalSold = $salesMap[$item['id']] ?? 0;
        $totalOriginally = $qty + $totalSold;
        $sellRate = $totalOriginally > 0 ? $totalSold / $totalOriginally : 0;
        $daysSinceAdded = 0;
        if ($item['dateAdded']) {
            $daysSinceAdded = (int)floor(($now - strtotime($item['dateAdded'])) / 86400);
        }

        $category = null;
        if ($daysSinceAdded > 180 && $sellRate <= 0.8) {
            $category = 'critical';
        } elseif ($daysSinceAdded > 90 && $sellRate <= 0.4) {
            $category = 'slow';
        }

        if ($category !== null) {
            $oldStockItems[] = [
                'id'            => $item['id'],
                'name'          => $item['name'],
                'buyingPrice'   => (float)($item['buyingPrice'] ?? 0),
                'sellingPrice'  => (float)($item['sellingPrice'] ?? 0),
                'quantity'      => $qty,
                'threshold'     => (float)($item['threshold'] ?? 0),
                'dateAdded'     => formatDateFromDB($item['dateAdded']),
                'totalSold'     => $totalSold,
                'totalOriginally' => $totalOriginally,
                'sellRate'      => (int)round($sellRate * 100),
                'daysSinceAdded' => $daysSinceAdded,
                'category'      => $category,
            ];
        }
    }

    // Stock distribution
    $stockDistribution = [];
    foreach ($stockItems as $s) {
        $qty = (float)$s['quantity'];
        $bp = (float)($s['buyingPrice'] ?? 0);
        $sp = (float)($s['sellingPrice'] ?? 0);
        $stockDistribution[] = [
            'id'           => $s['id'],
            'name'         => $s['name'],
            'quantity'     => $qty,
            'buyingPrice'  => $bp,
            'sellingPrice' => $sp,
            'threshold'    => (float)($s['threshold'] ?? 0),
            'dateAdded'    => formatDateFromDB($s['dateAdded']),
            'expiryDate'   => $s['expiryDate'] ? formatDateFromDB($s['expiryDate']) : null,
            'stockValue'   => $qty * $bp,
            'retailValue'  => $qty * $sp,
            'totalSold'    => $salesMap[$s['id']] ?? 0,
        ];
    }

    jsonSuccess([
        'stockDistribution' => $stockDistribution,
        'summary' => [
            'totalItems'      => $totalItems,
            'totalQuantity'   => $totalQuantity,
            'totalStockValue' => $totalStockValue,
            'totalSaleValue'  => $totalSaleValue,
            'profitEstimate'  => $profitEstimate,
            'lowStockCount'   => $lowStockCount,
        ],
        'oldStockItems' => $oldStockItems,
    ]);
} catch (Throwable $e) {
    error_log('Stock report error: ' . $e->getMessage());
    jsonError('Internal server error', 500);
}