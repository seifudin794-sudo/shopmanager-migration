<?php
/**
 * GET    /api/owner/shop-users?shopId=xxx — Get users assigned to a shop.
 * GET    /api/owner/shop-users?userId=xxx — Get shops assigned to a user.
 * POST   /api/owner/shop-users — Assign a user to a shop.
 * DELETE /api/owner/shop-users — Remove a user from a shop.
 */
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];

// ══════════════════════════════════════════════════════════════
// GET — List shop-user assignments
// ══════════════════════════════════════════════════════════════
if ($method === 'GET') {
    try {
        $user = requireOwner();
        $db = getDB();

        $shopId = getQueryParam('shopId');
        $userId = getQueryParam('userId');

        if ($shopId) {
            $isSubOwner = ($user['ownerType'] ?? '') === 'sub';
            if ($isSubOwner) {
                $allowed = getOwnerShopIds($user['id'], 'sub');
                if (!in_array($shopId, $allowed)) {
                    jsonError('Forbidden: You do not manage this shop', 403);
                }
            }

            $stmt = $db->prepare(
                "SELECT su.id AS linkId, u.id, u.username, u.fullName, u.role, u.suspended, u.email, u.phone
                 FROM ShopUser su JOIN User u ON su.userId = u.id
                 WHERE su.shopId = ? ORDER BY su.createdAt ASC"
            );
            $stmt->execute([$shopId]);
            $links = $stmt->fetchAll();

            jsonSuccess(array_map(fn($l) => [
                'id' => $l['linkId'], 'userId' => $l['id'], 'username' => $l['username'],
                'fullName' => $l['fullName'], 'role' => $l['role'], 'suspended' => (bool) $l['suspended'],
                'email' => $l['email'], 'phone' => $l['phone'],
            ], $links));
        }

        if ($userId) {
            $stmt = $db->prepare(
                "SELECT su.id AS linkId, s.id AS shopId, s.name AS shopName, s.category, s.status, s.city
                 FROM ShopUser su JOIN Shop s ON su.shopId = s.id
                 WHERE su.userId = ? ORDER BY su.createdAt ASC"
            );
            $stmt->execute([$userId]);
            $links = $stmt->fetchAll();

            jsonSuccess(array_map(fn($l) => [
                'id' => $l['linkId'], 'shopId' => $l['shopId'], 'shopName' => $l['shopName'],
                'category' => $l['category'], 'status' => $l['status'], 'city' => $l['city'],
            ], $links));
        }

        jsonError('Missing query parameter: shopId or userId is required');
    } catch (Throwable $e) {
        error_log("Fetch shop-users error: {$e->getMessage()}");
        jsonError('Failed to fetch shop user assignments', 500);
    }
}

// ══════════════════════════════════════════════════════════════
// POST — Assign user to shop
// ══════════════════════════════════════════════════════════════
elseif ($method === 'POST') {
    try {
        $ownerUser = requireOwner();
        $db = getDB();

        $input = getJsonInput();
        $userId = $input['userId'] ?? '';
        $shopId = $input['shopId'] ?? '';

        if (!$userId || !$shopId) { jsonError('Missing required fields: userId, shopId'); }

        $isSubOwner = ($ownerUser['ownerType'] ?? '') === 'sub';
        if ($isSubOwner) {
            $allowed = getOwnerShopIds($ownerUser['id'], 'sub');
            if (!in_array($shopId, $allowed)) {
                jsonError('Cannot assign user to a shop you do not manage', 403);
            }
        }

        $stmt = $db->prepare("SELECT id, username, fullName, role, shopId FROM User WHERE id = ?");
        $stmt->execute([$userId]);
        $targetUser = $stmt->fetch();
        if (!$targetUser) { jsonError('User not found', 404); }

        $stmt = $db->prepare("SELECT id, name FROM Shop WHERE id = ?");
        $stmt->execute([$shopId]);
        $targetShop = $stmt->fetch();
        if (!$targetShop) { jsonError('Shop not found', 404); }

        $stmt = $db->prepare("SELECT id FROM ShopUser WHERE userId = ? AND shopId = ?");
        $stmt->execute([$userId, $shopId]);
        if ($stmt->fetch()) { jsonError('User is already assigned to this shop', 409); }

        $linkId = generateId();
        $stmt = $db->prepare("INSERT INTO ShopUser (id, userId, shopId, createdAt) VALUES (?, ?, ?, NOW())");
        $stmt->execute([$linkId, $userId, $shopId]);

        if (!$targetUser['shopId']) {
            $stmt = $db->prepare("UPDATE User SET shopId = ?, updatedAt = NOW() WHERE id = ?");
            $stmt->execute([$shopId, $userId]);
        }

        // Invalidate shop access cache
        global $shopAccessCache;
        unset($shopAccessCache[$userId]);

        logActivity($db, $shopId, $ownerUser['id'], 'assign_user',
            "Assigned {$targetUser['fullName']} ({$targetUser['role']}) to shop \"{$targetShop['name']}\"");

        jsonSuccess([
            'id' => $linkId, 'userId' => $targetUser['username'],
            'fullName' => $targetUser['fullName'], 'role' => $targetUser['role'],
            'shopName' => $targetShop['name'],
        ], 201);
    } catch (Throwable $e) {
        error_log("Assign user to shop error: {$e->getMessage()}");
        jsonError('Failed to assign user to shop', 500);
    }
}

// ══════════════════════════════════════════════════════════════
// DELETE — Remove user from shop
// ══════════════════════════════════════════════════════════════
elseif ($method === 'DELETE') {
    try {
        $ownerUser = requireOwner();
        $db = getDB();

        $userId = getQueryParam('userId');
        $shopId = getQueryParam('shopId');

        if (!$userId || !$shopId) {
            $input = getJsonInput();
            $userId = $userId ?? $input['userId'] ?? null;
            $shopId = $shopId ?? $input['shopId'] ?? null;
        }

        if (!$userId || !$shopId) { jsonError('Missing required fields: userId, shopId'); }

        $isSubOwner = ($ownerUser['ownerType'] ?? '') === 'sub';
        if ($isSubOwner) {
            $allowed = getOwnerShopIds($ownerUser['id'], 'sub');
            if (!in_array($shopId, $allowed)) {
                jsonError('Cannot remove user from a shop you do not manage', 403);
            }
        }

        $stmt = $db->prepare(
            "SELECT su.id, u.fullName AS user_fullName, s.name AS shop_name
             FROM ShopUser su JOIN User u ON su.userId = u.id JOIN Shop s ON su.shopId = s.id
             WHERE su.userId = ? AND su.shopId = ?"
        );
        $stmt->execute([$userId, $shopId]);
        $existing = $stmt->fetch();
        if (!$existing) { jsonError('User is not assigned to this shop', 404); }

        $stmt = $db->prepare("DELETE FROM ShopUser WHERE userId = ? AND shopId = ?");
        $stmt->execute([$userId, $shopId]);

        $stmt = $db->prepare("SELECT shopId FROM User WHERE id = ?");
        $stmt->execute([$userId]);
        $targetUser = $stmt->fetch();

        if ($targetUser && $targetUser['shopId'] === $shopId) {
            $stmt = $db->prepare("SELECT shopId FROM ShopUser WHERE userId = ? ORDER BY createdAt ASC");
            $stmt->execute([$userId]);
            $remaining = $stmt->fetchAll();
            $newShopId = !empty($remaining) ? $remaining[0]['shopId'] : null;
            $stmt = $db->prepare("UPDATE User SET shopId = ?, updatedAt = NOW() WHERE id = ?");
            $stmt->execute([$newShopId, $userId]);
        }

        // Invalidate cache
        global $shopAccessCache;
        unset($shopAccessCache[$userId]);

        logActivity($db, $shopId, $ownerUser['id'], 'unassign_user',
            "Removed {$existing['user_fullName']} from shop \"{$existing['shop_name']}\"");

        jsonSuccess(['message' => "{$existing['user_fullName']} removed from {$existing['shop_name']}"]);
    } catch (Throwable $e) {
        error_log("Remove user from shop error: {$e->getMessage()}");
        jsonError('Failed to remove user from shop', 500);
    }
} else {
    jsonError('Method not allowed', 405);
}
