<?php
/**
 * GET /api/owner/shops-info — Aggregated shop statistics (items, stock, sales).
 */
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];

if ($method !== 'GET') {
    jsonError('Method not allowed', 405);
}

try {
    $user = requireOwner();
    $db = getDB();

    $startDateParam = getQueryParam('startDate');
    $endDateParam = getQueryParam('endDate');

    $isSubOwner = ($user['ownerType'] ?? '') === 'sub';
    $allowedShopIds = $isSubOwner ? getOwnerShopIds($user['id'], $ownerType = 'sub') : [];

    $shopFilterSql = '';
    $shopFilterParams = [];
    if ($isSubOwner && !empty($allowedShopIds)) {
        $placeholders = implode(',', array_fill(0, count($allowedShopIds), '?'));
        $shopFilterSql = "WHERE id IN ({$placeholders})";
        $shopFilterParams = $allowedShopIds;
    }

    // Date handling: default to last 30 days
    $defaultStart = new DateTime();
    $defaultStart->modify('-30 days')->setTime(0, 0, 0);

    $salesStartDate = $startDateParam ? new DateTime($startDateParam) : $defaultStart;
    $salesStartStr = $salesStartDate->format('Y-m-d 00:00:00');

    $salesEnd = $endDateParam ? new DateTime($endDateParam) : new DateTime();
    $salesEnd->setTime(23, 59, 59);
    $salesEndStr = $salesEnd->format('Y-m-d H:i:s');

    // Fetch all visible shops
    $stmt = $db->prepare("SELECT id, name, currency FROM Shop {$shopFilterSql}");
    $stmt->execute($shopFilterParams);
    $shops = $stmt->fetchAll();
    $totalShops = count($shops);

    $totalUniqueItems = 0;
    $totalStockQuantity = 0;
    $totalCashSales = 0;
    $totalSalesCount = 0;
    $shopBreakdown = [];

    foreach ($shops as $shop) {
        // Stock items
        $stmt = $db->prepare("SELECT name, quantity FROM Stock WHERE shopId = ?");
        $stmt->execute([$shop['id']]);
        $stockItems = $stmt->fetchAll();

        $uniqueNames = [];
        $totalQuantity = 0;
        foreach ($stockItems as $item) {
            $uniqueNames[$item['name']] = true;
            $totalQuantity += (int) $item['quantity'];
        }

        // Cash sales
        $stmt = $db->prepare("SELECT totalPrice FROM Sale WHERE shopId = ? AND paymentMode = 'cash' AND date >= ? AND date <= ?");
        $stmt->execute([$shop['id'], $salesStartStr, $salesEndStr]);
        $cashSales = $stmt->fetchAll();

        $cashTotal = 0;
        foreach ($cashSales as $s) {
            $cashTotal += (float) $s['totalPrice'];
        }

        $itemCount = count($uniqueNames);
        $totalUniqueItems += $itemCount;
        $totalStockQuantity += $totalQuantity;
        $totalCashSales += $cashTotal;
        $totalSalesCount += count($cashSales);

        $shopBreakdown[] = [
            'shopId' => $shop['id'],
            'shopName' => $shop['name'],
            'itemCount' => $itemCount,
            'totalQuantity' => $totalQuantity,
            'cashSalesTotal' => $cashTotal,
            'cashSalesCount' => count($cashSales),
        ];
    }

    jsonSuccess([
        'totalShops' => $totalShops,
        'totalUniqueItems' => $totalUniqueItems,
        'totalStockQuantity' => $totalStockQuantity,
        'totalCashSales' => $totalCashSales,
        'totalSalesCount' => $totalSalesCount,
        'shopBreakdown' => $shopBreakdown,
    ]);
} catch (Throwable $e) {
    error_log("Shops Info error: {$e->getMessage()}");
    jsonError('Failed to fetch shops info', 500);
}
