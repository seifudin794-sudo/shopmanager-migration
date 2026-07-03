<?php
/**
 * GET /api/owner/activity-log — Activity log with filters.
 */
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];

if ($method !== 'GET') {
    jsonError('Method not allowed', 405);
}

try {
    $user = requireOwner();
    $db = getDB();

    $shopId = getQueryParam('shopId');
    $userId = getQueryParam('userId');
    $actionType = getQueryParam('actionType');
    $dateFrom = getQueryParam('dateFrom');
    $dateTo = getQueryParam('dateTo');

    $isSubOwner = ($user['ownerType'] ?? '') === 'sub';
    $allowedShopIds = $isSubOwner ? getOwnerShopIds($user['id'], 'sub') : [];

    $where = [];
    $params = [];

    if ($isSubOwner && !empty($allowedShopIds)) {
        $placeholders = implode(',', array_fill(0, count($allowedShopIds), '?'));
        $where[] = "shopId IN ({$placeholders})";
        $params = array_merge($params, $allowedShopIds);
    }

    if ($shopId && $shopId !== 'all') {
        if (!$isSubOwner || in_array($shopId, $allowedShopIds)) {
            $where[] = "shopId = ?";
            $params[] = $shopId;
        }
    }

    if ($userId && $userId !== 'all') {
        $where[] = "userId = ?";
        $params[] = $userId;
    }

    if ($actionType && $actionType !== 'all') {
        $where[] = "action LIKE ?";
        $params[] = "%{$actionType}%";
    }

    if ($dateFrom || $dateTo) {
        if ($dateFrom) { $where[] = "date >= ?"; $params[] = $dateFrom; }
        if ($dateTo) {
            $d = strtotime($dateTo);
            $where[] = "date <= ?";
            $params[] = $d ? date('Y-m-d 23:59:59', $d) : date('Y-m-d 23:59:59');
        }
    }

    $whereSql = !empty($where) ? 'WHERE ' . implode(' AND ', $where) : '';

    $sql = "SELECT al.*, u.username AS user_username, u.fullName AS user_fullName, s.name AS shop_name
            FROM ActivityLog al
            LEFT JOIN User u ON al.userId = u.id
            LEFT JOIN Shop s ON al.shopId = s.id
            {$whereSql}
            ORDER BY al.date DESC LIMIT 200";
    $stmt = $db->prepare($sql);
    $stmt->execute($params);
    $entries = $stmt->fetchAll();

    $resultEntries = [];
    foreach ($entries as $e) {
        $resultEntries[] = [
            'id' => $e['id'],
            'date' => formatDateFromDB($e['date']),
            'userName' => $e['user_fullName'] ?: $e['user_username'] ?: 'System',
            'shopName' => $e['shop_name'] ?: '-',
            'action' => $e['action'],
            'details' => $e['details'],
        ];
    }

    $actionTypes = array_values(array_unique(array_column($entries, 'action')));
    sort($actionTypes);

    // Filter options
    if ($isSubOwner && !empty($allowedShopIds)) {
        $placeholders = implode(',', array_fill(0, count($allowedShopIds), '?'));
        $stmt = $db->prepare("SELECT id, name FROM Shop WHERE id IN ({$placeholders}) ORDER BY name ASC");
        $stmt->execute($allowedShopIds);
    } else {
        $stmt = $db->prepare("SELECT id, name FROM Shop ORDER BY name ASC");
        $stmt->execute();
    }
    $shops = $stmt->fetchAll();

    if ($isSubOwner && !empty($allowedShopIds)) {
        $placeholders = implode(',', array_fill(0, count($allowedShopIds), '?'));
        $stmt = $db->prepare("SELECT id, username, fullName FROM User WHERE role != 'owner' AND shopId IN ({$placeholders}) ORDER BY username ASC");
        $stmt->execute($allowedShopIds);
    } else {
        $stmt = $db->prepare("SELECT id, username, fullName FROM User WHERE role != 'owner' ORDER BY username ASC");
        $stmt->execute();
    }
    $users = $stmt->fetchAll();

    jsonSuccess([
        'entries' => $resultEntries,
        'filters' => ['shops' => $shops, 'users' => $users, 'actionTypes' => $actionTypes],
    ]);
} catch (Throwable $e) {
    error_log("Activity log error: {$e->getMessage()}");
    jsonError('Failed to fetch activity log', 500);
}
