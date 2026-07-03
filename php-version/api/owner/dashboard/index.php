<?php
/**
 * GET /api/owner/dashboard — Owner dashboard stats.
 */
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];

if ($method !== 'GET') {
    jsonError('Method not allowed', 405);
}

try {
    $user = requireOwner();
    $db = getDB();

    $isSubOwner = ($user['ownerType'] ?? '') === 'sub';
    $allowedShopIds = $isSubOwner ? getOwnerShopIds($user['id'], 'sub') : [];

    $now = new DateTime();
    $startOfMonth = (clone $now)->modify('first day of this month')->format('Y-m-d 00:00:00');

    $shopFilterSql = '';
    $shopFilterParams = [];
    if ($isSubOwner && !empty($allowedShopIds)) {
        $placeholders = implode(',', array_fill(0, count($allowedShopIds), '?'));
        $shopFilterSql = "WHERE id IN ({$placeholders})";
        $shopFilterParams = $allowedShopIds;
    }

    $activeSql = $shopFilterSql ?: '';
    $activeParams = $shopFilterParams;

    // Total shops
    $stmt = $db->prepare("SELECT COUNT(*) AS cnt FROM Shop {$shopFilterSql}");
    $stmt->execute($shopFilterParams);
    $totalShops = (int) $stmt->fetchColumn();

    // Active shops
    if ($activeSql) {
        $stmt = $db->prepare("SELECT COUNT(*) AS cnt FROM Shop {$activeSql} AND status = 'active'");
    } else {
        $stmt = $db->prepare("SELECT COUNT(*) AS cnt FROM Shop WHERE status = 'active'");
    }
    $stmt->execute($activeParams);
    $activeShops = (int) $stmt->fetchColumn();

    // Suspended shops
    if ($activeSql) {
        $stmt = $db->prepare("SELECT COUNT(*) AS cnt FROM Shop {$activeSql} AND status = 'suspended'");
    } else {
        $stmt = $db->prepare("SELECT COUNT(*) AS cnt FROM Shop WHERE status = 'suspended'");
    }
    $stmt->execute($activeParams);
    $suspendedShops = (int) $stmt->fetchColumn();

    // Expiring
    if ($activeSql) {
        $stmt = $db->prepare("SELECT COUNT(*) AS cnt FROM Shop {$activeSql} AND status = 'expiring'");
    } else {
        $stmt = $db->prepare("SELECT COUNT(*) AS cnt FROM Shop WHERE status = 'expiring'");
    }
    $stmt->execute($activeParams);
    $expiringSoon = (int) $stmt->fetchColumn();

    // Grace
    if ($activeSql) {
        $stmt = $db->prepare("SELECT COUNT(*) AS cnt FROM Shop {$activeSql} AND status = 'grace'");
    } else {
        $stmt = $db->prepare("SELECT COUNT(*) AS cnt FROM Shop WHERE status = 'grace'");
    }
    $stmt->execute($activeParams);
    $inGracePeriod = (int) $stmt->fetchColumn();

    // Added this month
    if ($activeSql) {
        $stmt = $db->prepare("SELECT COUNT(*) AS cnt FROM Shop {$activeSql} AND createdAt >= ?");
    } else {
        $stmt = $db->prepare("SELECT COUNT(*) AS cnt FROM Shop WHERE createdAt >= ?");
    }
    $stmt->execute(array_merge($activeParams, [$startOfMonth]));
    $addedThisMonth = (int) $stmt->fetchColumn();

    // Total users (non-owner)
    if ($isSubOwner && !empty($allowedShopIds)) {
        $placeholders = implode(',', array_fill(0, count($allowedShopIds), '?'));
        $stmt = $db->prepare("SELECT COUNT(*) AS cnt FROM User WHERE role != 'owner' AND (shopId IN ({$placeholders}) OR id IN (SELECT userId FROM ShopUser WHERE shopId IN ({$placeholders})))");
        $stmt->execute(array_merge($allowedShopIds, $allowedShopIds));
    } else {
        $stmt = $db->prepare("SELECT COUNT(*) AS cnt FROM User WHERE role != 'owner'");
        $stmt->execute();
    }
    $totalUsers = (int) $stmt->fetchColumn();

    // Suspended users
    if ($isSubOwner && !empty($allowedShopIds)) {
        $placeholders = implode(',', array_fill(0, count($allowedShopIds), '?'));
        $stmt = $db->prepare("SELECT COUNT(*) AS cnt FROM User WHERE role != 'owner' AND suspended = 1 AND (shopId IN ({$placeholders}) OR id IN (SELECT userId FROM ShopUser WHERE shopId IN ({$placeholders})))");
        $stmt->execute(array_merge($allowedShopIds, $allowedShopIds));
    } else {
        $stmt = $db->prepare("SELECT COUNT(*) AS cnt FROM User WHERE role != 'owner' AND suspended = 1");
        $stmt->execute();
    }
    $suspendedUsers = (int) $stmt->fetchColumn();

    // Revenue
    if ($activeSql) {
        $stmt = $db->prepare("SELECT COALESCE(SUM(customPrice), 0) AS total FROM Shop {$activeSql}");
    } else {
        $stmt = $db->prepare("SELECT COALESCE(SUM(customPrice), 0) AS total FROM Shop");
    }
    $stmt->execute($activeParams);
    $totalRevenue = (float) $stmt->fetchColumn();

    // Category breakdown
    if ($activeSql) {
        $stmt = $db->prepare("SELECT category, status, COUNT(*) AS cnt FROM Shop {$activeSql} GROUP BY category, status");
    } else {
        $stmt = $db->prepare("SELECT category, status, COUNT(*) AS cnt FROM Shop GROUP BY category, status");
    }
    $stmt->execute($activeParams);
    $categoryRows = $stmt->fetchAll();

    $categoryBreakdown = [];
    foreach ($categoryRows as $row) {
        $cat = $row['category'] ?: 'general';
        if (!isset($categoryBreakdown[$cat])) {
            $categoryBreakdown[$cat] = ['total' => 0, 'active' => 0, 'suspended' => 0, 'expiring' => 0];
        }
        $categoryBreakdown[$cat]['total'] += (int) $row['cnt'];
        if ($row['status'] === 'active') $categoryBreakdown[$cat]['active'] += (int) $row['cnt'];
        if ($row['status'] === 'suspended') $categoryBreakdown[$cat]['suspended'] += (int) $row['cnt'];
        if ($row['status'] === 'expiring' || $row['status'] === 'grace') $categoryBreakdown[$cat]['expiring'] += (int) $row['cnt'];
    }

    // Role breakdown
    if ($isSubOwner && !empty($allowedShopIds)) {
        $placeholders = implode(',', array_fill(0, count($allowedShopIds), '?'));
        $stmt = $db->prepare("SELECT role, COUNT(*) AS cnt FROM User WHERE role != 'owner' AND (shopId IN ({$placeholders}) OR id IN (SELECT userId FROM ShopUser WHERE shopId IN ({$placeholders}))) GROUP BY role");
        $stmt->execute(array_merge($allowedShopIds, $allowedShopIds));
    } else {
        $stmt = $db->prepare("SELECT role, COUNT(*) AS cnt FROM User WHERE role != 'owner' GROUP BY role");
        $stmt->execute();
    }
    $usersByRole = [];
    foreach ($stmt->fetchAll() as $row) {
        $usersByRole[] = ['role' => $row['role'], 'count' => (int) $row['cnt']];
    }

    jsonSuccess([
        'totalShops' => $totalShops,
        'activeShops' => $activeShops,
        'suspendedShops' => $suspendedShops,
        'expiringSoon' => $expiringSoon,
        'inGracePeriod' => $inGracePeriod,
        'addedThisMonth' => $addedThisMonth,
        'totalUsers' => $totalUsers,
        'suspendedUsers' => $suspendedUsers,
        'totalRevenue' => $totalRevenue,
        'categoryBreakdown' => $categoryBreakdown,
        'usersByRole' => $usersByRole,
    ]);
} catch (Throwable $e) {
    error_log("Dashboard error: {$e->getMessage()}");
    jsonError('Failed to fetch dashboard data', 500);
}
