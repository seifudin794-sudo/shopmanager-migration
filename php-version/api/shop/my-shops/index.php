<?php
/**
 * GET /api/shop/my-shops — Return all shops the current user has access to
 */
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];

if ($method !== 'GET') jsonError('Method not allowed', 405);

$user = authenticate();
if (!$user) jsonError('Unauthorized', 401);

try {
    $db = getDB();
    $shops = [];

    if ($user['role'] === 'owner' && ($user['ownerType'] ?? '') === 'full') {
        // Full owners get ALL shops
        $stmt = $db->query("SELECT * FROM Shop ORDER BY createdAt ASC");
        $allShops = $stmt->fetchAll();

        foreach ($allShops as $shop) {
            $shops[] = mapShop($db, $shop);
        }
    } elseif ($user['role'] === 'owner' && ($user['ownerType'] ?? '') === 'sub') {
        // Sub owner — shops linked via ShopUser
        $stmt = $db->prepare(
            "SELECT s.* FROM Shop s INNER JOIN ShopUser su ON s.id = su.shopId
             WHERE su.userId = ? ORDER BY su.createdAt ASC"
        );
        $stmt->execute([$user['id']]);
        while ($shop = $stmt->fetch()) {
            $shops[] = mapShop($db, $shop);
        }
    } else {
        // Non-owner: shops linked via ShopUser
        $stmt = $db->prepare(
            "SELECT s.* FROM Shop s INNER JOIN ShopUser su ON s.id = su.shopId
             WHERE su.userId = ? ORDER BY su.createdAt ASC"
        );
        $stmt->execute([$user['id']]);
        $seenIds = [];
        while ($shop = $stmt->fetch()) {
            $shops[] = mapShop($db, $shop);
            $seenIds[] = $shop['id'];
        }

        // Include user's default shopId if not already in list
        if ($user['shopId'] && !in_array($user['shopId'], $seenIds)) {
            $stmt = $db->prepare("SELECT * FROM Shop WHERE id = ?");
            $stmt->execute([$user['shopId']]);
            $defaultShop = $stmt->fetch();
            if ($defaultShop) {
                array_unshift($shops, mapShop($db, $defaultShop));
            }
        }
    }

    jsonSuccess($shops);
} catch (Throwable $e) {
    error_log('Fetch my shops error: ' . $e->getMessage());
    jsonError('Failed to fetch shops', 500);
}

// ── Helper: map a shop row to API response format ──
function mapShop(PDO $db, array $shop): array {
    // Fetch modules for this shop
    $stmt = $db->prepare("SELECT id, moduleName, enabled FROM ShopModule WHERE shopId = ?");
    $stmt->execute([$shop['id']]);
    $modules = $stmt->fetchAll();

    // Fetch plan
    $plan = null;
    if (!empty($shop['subscriptionPlanId'])) {
        $stmt = $db->prepare("SELECT name, durationDays FROM SubscriptionPlan WHERE id = ?");
        $stmt->execute([$shop['subscriptionPlanId']]);
        $planRow = $stmt->fetch();
        if ($planRow) {
            $plan = ['name' => $planRow['name'], 'durationDays' => (int)$planRow['durationDays']];
        }
    }

    $mappedModules = array_map(function ($m) {
        return [
            'id'         => $m['moduleName'],
            'moduleName' => $m['moduleName'],
            'enabled'    => (bool)$m['enabled'],
        ];
    }, $modules);

    return [
        'id'               => $shop['id'],
        'name'             => $shop['name'],
        'country'          => $shop['country'] ?? '',
        'city'             => $shop['city'] ?? '',
        'location'         => $shop['location'] ?? '',
        'subLocation'      => $shop['subLocation'] ?? '',
        'category'         => $shop['category'] ?? '',
        'phone'            => $shop['phone'] ?? '',
        'email'            => $shop['email'] ?? '',
        'currency'         => $shop['currency'] ?? 'KSh',
        'receiptFooter'    => $shop['receiptFooter'] ?? '',
        'status'           => $shop['status'],
        'subscriptionEnd'  => formatDateFromDB($shop['subscriptionEnd'] ?? null),
        'shopModules'      => $mappedModules,
        'plan'             => $plan,
    ];
}