<?php
/**
 * GET  /api/shop/accounts — List user accounts (sub-admins/admins) for a shop
 * POST /api/shop/accounts — Create a new user account
 */
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];

// ────────────────────────────────────────────────────────────────────────────
// GET — List user accounts for a shop
// ────────────────────────────────────────────────────────────────────────────
if ($method === 'GET') {
    $user = authenticate();
    if (!$user) jsonError('Unauthorized', 401);

    $shopId = getQueryParam('shopId');
    if (!$shopId) jsonError('shopId is required');

    if (!userHasShopAccess($user, $shopId)) jsonError('Access denied to this shop', 403);

    try {
        $db = getDB();
        $stmt = $db->prepare(
            "SELECT id, username, fullName, email, phone, role, permissions, suspended, profilePhoto,
                    lastLoginAt, createdAt, updatedAt
             FROM User WHERE shopId = ? ORDER BY createdAt DESC"
        );
        $stmt->execute([$shopId]);
        $users = $stmt->fetchAll();

        $data = array_map(function ($u) {
            $u['permissions'] = json_decode($u['permissions'] ?? '{}', true) ?: [];
            $u['lastLoginAt'] = formatDateFromDB($u['lastLoginAt']);
            $u['createdAt'] = formatDateFromDB($u['createdAt']);
            $u['updatedAt'] = formatDateFromDB($u['updatedAt']);
            return $u;
        }, $users);

        jsonSuccess($data);
    } catch (Throwable $e) {
        error_log('Get accounts error: ' . $e->getMessage());
        jsonError('Internal server error', 500);
    }
    exit;
}

// ────────────────────────────────────────────────────────────────────────────
// POST — Create a new user account
// ────────────────────────────────────────────────────────────────────────────
if ($method === 'POST') {
    $user = authenticate();
    if (!$user) jsonError('Unauthorized', 401);

    $input = getJsonInput();

    $shopId    = $input['shopId'] ?? '';
    $shopIds   = $input['shopIds'] ?? [];
    $password  = $input['password'] ?? '';
    $fullName  = $input['fullName'] ?? '';
    $role      = $input['role'] ?? '';
    $perms     = $input['permissions'] ?? null;
    $username  = strtolower(trim($input['username'] ?? ''));

    if (!$shopId || !$username || !$password || !$fullName || !$role) {
        jsonError('Missing required fields');
    }
    if (strlen($password) < 6) {
        jsonError('Password must be at least 6 characters');
    }

    if (!userHasShopAccess($user, $shopId)) jsonError('Access denied to this shop', 403);

    // Only admins/superadmins/owners can create accounts
    if (!in_array($user['role'], ['admin', 'superadmin', 'owner'])) {
        jsonError('Insufficient permissions to create accounts', 403);
    }

    // Admin cannot create admin
    if ($role === 'admin' && $user['role'] === 'admin') {
        jsonError('Admin cannot create Admin accounts. Only SuperAdmin can.', 403);
    }

    $db = getDB();

    // Check if username already exists
    $stmt = $db->prepare("SELECT id FROM User WHERE username = ?");
    $stmt->execute([$username]);
    if ($stmt->fetch()) {
        jsonError('Username already exists', 409);
    }

    // Additional shop IDs
    $additionalShopIds = is_array($shopIds)
        ? array_values(array_filter($shopIds, fn($id) => $id !== $shopId))
        : [];

    foreach ($additionalShopIds as $additionalId) {
        if (!userHasShopAccess($user, $additionalId)) {
            jsonError("Access denied to shop {$additionalId}", 403);
        }
    }

    $passwordHash = hashPassword($password);

    // Default permissions based on shop modules
    $stmt = $db->prepare("SELECT moduleName FROM ShopModule WHERE shopId = ? AND enabled = 1");
    $stmt->execute([$shopId]);
    $modules = $stmt->fetchAll(PDO::FETCH_COLUMN);

    $defaultPerms = [];
    foreach ($modules as $mod) {
        $defaultPerms["{$mod}_view"] = 1;
        $defaultPerms["{$mod}_edit"] = 1;
    }

    $userPermissions = $perms ?? $defaultPerms;
    $permissionsJson = json_encode($userPermissions);

    $newUserId = generateId();

    $stmt = $db->prepare(
        "INSERT INTO User (id, username, passwordHash, fullName, role, permissions, shopId, createdAt, updatedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, NOW(), NOW())"
    );
    $stmt->execute([
        $newUserId,
        $username,
        $passwordHash,
        $fullName,
        $role,
        $permissionsJson,
        $shopId,
    ]);

    // Create ShopUser links
    $allShopIds = array_merge([$shopId], $additionalShopIds);
    $stmt = $db->prepare(
        "INSERT IGNORE INTO ShopUser (userId, shopId) VALUES (?, ?)"
    );
    foreach ($allShopIds as $sid) {
        $stmt->execute([$newUserId, $sid]);
    }

    // Log activity
    logActivity(
        $db,
        $shopId,
        $user['id'],
        $role === 'admin' ? 'create_admin' : 'create_sub_admin',
        "Created {$role} account: {$username}" . (count($allShopIds) > 1 ? " (assigned to " . count($allShopIds) . " shops)" : '')
    );

    jsonSuccess([
        'id'         => $newUserId,
        'username'   => $username,
        'fullName'   => $fullName,
        'role'       => $role,
        'permissions' => $userPermissions,
        'shopId'     => $shopId,
        'shopIds'    => $allShopIds,
        'suspended'  => false,
        'createdAt'  => (new DateTime())->format('c'),
    ], 201);
    exit;
}

jsonError('Method not allowed', 405);