<?php
/**
 * PATCH /api/shop/accounts/detail.php?id=xxx — Suspend/unsuspend or reset password
 * PUT   /api/shop/accounts/detail.php?id=xxx — Update account fields
 * DELETE /api/shop/accounts/detail.php?id=xxx — Delete a user account
 */
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];
$id = getQueryParam('id');

if (!$id) jsonError('id is required');

// ────────────────────────────────────────────────────────────────────────────
// PATCH — Suspend/unsuspend or reset password
// ────────────────────────────────────────────────────────────────────────────
if ($method === 'PATCH') {
    $user = authenticate();
    if (!$user) jsonError('Unauthorized', 401);

    $input = getJsonInput();
    $suspended = $input['suspended'] ?? null;
    $resetPassword = $input['resetPassword'] ?? false;
    $newPassword = $input['newPassword'] ?? '';

    $db = getDB();

    $stmt = $db->prepare("SELECT * FROM User WHERE id = ?");
    $stmt->execute([$id]);
    $targetUser = $stmt->fetch();
    if (!$targetUser) jsonError('User not found', 404);

    if ($targetUser['shopId'] && !userHasShopAccess($user, $targetUser['shopId'])) {
        jsonError('Access denied', 403);
    }

    if (!in_array($user['role'], ['admin', 'superadmin', 'owner'])) {
        jsonError('Insufficient permissions', 403);
    }

    $updateFields = [];
    $params = [];
    $actionLabel = '';

    if ($resetPassword && $newPassword) {
        if (strlen($newPassword) < 6) jsonError('Password must be at least 6 characters');
        $updateFields[] = 'passwordHash = ?';
        $params[] = hashPassword($newPassword);
        $actionLabel = 'reset_password';
    }

    if ($suspended !== null) {
        $updateFields[] = 'suspended = ?';
        $params[] = $suspended ? 1 : 0;
        $actionLabel = $actionLabel ?: ($suspended ? 'suspend_user' : 'unsuspend_user');
    }

    if (empty($updateFields)) jsonError('No changes provided');

    $params[] = $id;
    $stmt = $db->prepare(
        "UPDATE User SET " . implode(', ', $updateFields) . ", updatedAt = NOW() WHERE id = ?"
    );
    $stmt->execute($params);

    $stmt = $db->prepare(
        "SELECT id, username, fullName, role, permissions, suspended FROM User WHERE id = ?"
    );
    $stmt->execute([$id]);
    $updated = $stmt->fetch();
    $updated['permissions'] = json_decode($updated['permissions'] ?? '{}', true) ?: [];

    logActivity($db, $targetUser['shopId'] ?? '', $user['id'], $actionLabel,
        $resetPassword
            ? "Reset password for: {$updated['username']}"
            : ($suspended ? "Suspended user: {$updated['username']}" : "Unsuspended user: {$updated['username']}")
    );

    jsonSuccess($updated);
    exit;
}

// ────────────────────────────────────────────────────────────────────────────
// PUT — Update account fields
// ────────────────────────────────────────────────────────────────────────────
if ($method === 'PUT') {
    $user = authenticate();
    if (!$user) jsonError('Unauthorized', 401);

    $input = getJsonInput();

    $db = getDB();

    $stmt = $db->prepare("SELECT * FROM User WHERE id = ?");
    $stmt->execute([$id]);
    $targetUser = $stmt->fetch();
    if (!$targetUser) jsonError('User not found', 404);

    if ($targetUser['shopId'] && !userHasShopAccess($user, $targetUser['shopId'])) {
        jsonError('Access denied', 403);
    }

    if (!in_array($user['role'], ['admin', 'superadmin', 'owner'])) {
        jsonError('Insufficient permissions to edit accounts', 403);
    }

    $updateFields = [];
    $params = [];

    if (isset($input['username']))     { $updateFields[] = 'username = ?'; $params[] = $input['username']; }
    if (isset($input['fullName']))     { $updateFields[] = 'fullName = ?'; $params[] = $input['fullName']; }
    if (isset($input['email']))        { $updateFields[] = 'email = ?';    $params[] = $input['email']; }
    if (isset($input['phone']))        { $updateFields[] = 'phone = ?';    $params[] = $input['phone']; }
    if (isset($input['suspended']))    { $updateFields[] = 'suspended = ?'; $params[] = $input['suspended'] ? 1 : 0; }

    if (isset($input['role'])) {
        $updateFields[] = 'role = ?';
        $params[] = $input['role'];
        // Update permissions based on new role if not explicitly provided
        if (!isset($input['permissions'])) {
            $shopId = $targetUser['shopId'] ?? '';
            if ($shopId) {
                $stmt2 = $db->prepare("SELECT moduleName FROM ShopModule WHERE shopId = ? AND enabled = 1");
                $stmt2->execute([$shopId]);
                $modules = $stmt2->fetchAll(PDO::FETCH_COLUMN);
                $defaultPerms = [];
                foreach ($modules as $mod) {
                    $defaultPerms["{$mod}_view"] = 1;
                    $defaultPerms["{$mod}_edit"] = 1;
                }
                $updateFields[] = 'permissions = ?';
                $params[] = json_encode($defaultPerms);
            }
        }
    }

    if (isset($input['permissions'])) {
        $updateFields[] = 'permissions = ?';
        $params[] = json_encode($input['permissions']);
    }

    if (!empty($input['password'])) {
        $updateFields[] = 'passwordHash = ?';
        $params[] = hashPassword($input['password']);
    }

    if (empty($updateFields)) jsonError('No changes provided');

    $updateFields[] = 'updatedAt = NOW()';
    $params[] = $id;
    $stmt = $db->prepare(
        "UPDATE User SET " . implode(', ', $updateFields) . " WHERE id = ?"
    );
    $stmt->execute($params);

    $stmt = $db->prepare(
        "SELECT id, username, fullName, email, phone, role, permissions, suspended, shopId, updatedAt FROM User WHERE id = ?"
    );
    $stmt->execute([$id]);
    $updated = $stmt->fetch();
    $updated['permissions'] = json_decode($updated['permissions'] ?? '{}', true) ?: [];
    $updated['updatedAt'] = formatDateFromDB($updated['updatedAt']);

    logActivity($db, $targetUser['shopId'] ?? '', $user['id'],
        ($input['suspended'] ?? false) ? 'suspend_user' : 'edit_sub_admin',
        "Updated account: {$updated['username']}"
    );

    jsonSuccess($updated);
    exit;
}

// ────────────────────────────────────────────────────────────────────────────
// DELETE — Delete a user account
// ────────────────────────────────────────────────────────────────────────────
if ($method === 'DELETE') {
    $user = authenticate();
    if (!$user) jsonError('Unauthorized', 401);

    $db = getDB();

    $stmt = $db->prepare("SELECT * FROM User WHERE id = ?");
    $stmt->execute([$id]);
    $targetUser = $stmt->fetch();
    if (!$targetUser) jsonError('User not found', 404);

    if ($targetUser['shopId'] && !userHasShopAccess($user, $targetUser['shopId'])) {
        jsonError('Access denied', 403);
    }

    if (!in_array($user['role'], ['admin', 'superadmin', 'owner'])) {
        jsonError('Insufficient permissions to delete accounts', 403);
    }

    if ($user['id'] === $id) {
        jsonError('Cannot delete your own account');
    }

    if ($targetUser['role'] === 'owner') {
        jsonError('Cannot delete owner accounts');
    }

    $stmt = $db->prepare("DELETE FROM User WHERE id = ?");
    $stmt->execute([$id]);

    $action = $targetUser['role'] === 'admin' ? 'delete_admin' : 'delete_sub_admin';
    logActivity($db, $targetUser['shopId'] ?? '', $user['id'], $action,
        "Deleted account: {$targetUser['username']}"
    );

    jsonSuccess(['message' => 'User deleted successfully']);
    exit;
}

jsonError('Method not allowed', 405);