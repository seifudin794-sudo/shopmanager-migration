<?php
/**
 * GET  /api/owner/users — List non-owner users with shop links.
 * POST /api/owner/users — Create a user.
 */
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];

// ── Helper: default permissions by role ──
function getDefaultPermissions(string $role): array {
    $all = [
        'create_sale' => 1, 'edit_sale' => 1, 'delete_sale' => 1,
        'view_all_sales' => 1, 'view_others_sales' => 1, 'edit_others_sales' => 1,
        'add_product' => 1, 'edit_product' => 1, 'delete_product' => 1,
        'receive_stock' => 1, 'view_low_stock' => 1,
        'create_item_credit' => 1, 'edit_item_credit' => 1, 'delete_item_credit' => 1,
        'record_item_credit_payment' => 1, 'view_item_credit_balances' => 1,
        'create_cash_credit' => 1, 'edit_cash_credit' => 1, 'delete_cash_credit' => 1,
        'record_cash_credit_payment' => 1, 'view_cash_credit_balances' => 1,
        'add_supplier' => 1, 'edit_supplier' => 1, 'delete_supplier' => 1,
        'record_supplier_payment' => 1, 'view_supplier_balances' => 1,
        'add_expense' => 1, 'edit_expense' => 1, 'delete_expense' => 1,
        'view_expense_report' => 1, 'view_others_expenses' => 1, 'edit_others_expenses' => 1,
        'view_daily_summary' => 1, 'view_sales_report' => 1, 'view_stock_report' => 1,
        'view_credit_report' => 1, 'view_supplier_report' => 1,
        'generate_report' => 1, 'generate_net_profit_report' => 1, 'generate_all_reports_net' => 1,
        'create_sub_admin' => 1, 'edit_sub_admin' => 1, 'delete_sub_admin' => 1,
        'create_admin' => 1, 'edit_admin' => 1, 'delete_admin' => 1,
        'reset_passwords' => 1, 'edit_permissions' => 1, 'suspend_user' => 1,
        'view_others_work' => 1, 'edit_others_work' => 1,
        'change_shop_details' => 1, 'change_currency' => 1, 'customize_receipt' => 1,
        'set_low_stock_threshold' => 1, 'backup_database' => 1,
        'access_recovery_bin' => 1, 'access_reminders' => 1, 'account_settings' => 1,
    ];
    if ($role === 'admin') {
        return array_merge($all, [
            'view_others_sales' => 0, 'edit_others_sales' => 0,
            'view_others_expenses' => 0, 'edit_others_expenses' => 0,
            'generate_net_profit_report' => 0, 'generate_all_reports_net' => 0,
            'create_admin' => 0, 'edit_admin' => 0, 'delete_admin' => 0,
            'reset_passwords' => 0, 'edit_permissions' => 0, 'suspend_user' => 0,
            'view_others_work' => 0, 'edit_others_work' => 0,
            'change_shop_details' => 0, 'change_currency' => 0, 'customize_receipt' => 0,
            'set_low_stock_threshold' => 0, 'backup_database' => 0,
        ]);
    }
    if ($role === 'subadmin') {
        return array_merge($all, [
            'edit_sale' => 0, 'delete_sale' => 0, 'view_all_sales' => 0,
            'view_others_sales' => 0, 'edit_others_sales' => 0,
            'add_product' => 0, 'edit_product' => 0, 'delete_product' => 0,
            'receive_stock' => 0, 'view_low_stock' => 0,
            'edit_item_credit' => 0, 'delete_item_credit' => 0,
            'record_item_credit_payment' => 0, 'view_item_credit_balances' => 0,
            'create_cash_credit' => 0, 'edit_cash_credit' => 0, 'delete_cash_credit' => 0,
            'record_cash_credit_payment' => 0, 'view_cash_credit_balances' => 0,
            'add_supplier' => 0, 'edit_supplier' => 0, 'delete_supplier' => 0,
            'record_supplier_payment' => 0, 'view_supplier_balances' => 0,
            'add_expense' => 0, 'edit_expense' => 0, 'delete_expense' => 0,
            'view_expense_report' => 0, 'view_others_expenses' => 0, 'edit_others_expenses' => 0,
            'view_sales_report' => 0, 'view_stock_report' => 0, 'view_credit_report' => 0,
            'view_supplier_report' => 0, 'generate_report' => 0,
            'generate_net_profit_report' => 0, 'generate_all_reports_net' => 0,
            'create_sub_admin' => 0, 'edit_sub_admin' => 0, 'delete_sub_admin' => 0,
            'create_admin' => 0, 'edit_admin' => 0, 'delete_admin' => 0,
            'reset_passwords' => 0, 'edit_permissions' => 0, 'suspend_user' => 0,
            'view_others_work' => 0, 'edit_others_work' => 0,
            'change_shop_details' => 0, 'change_currency' => 0, 'customize_receipt' => 0,
            'set_low_stock_threshold' => 0, 'backup_database' => 0,
            'access_recovery_bin' => 0, 'access_reminders' => 0, 'account_settings' => 0,
        ]);
    }
    return $all;
}

function getPermissionsForModulesPhp(array $enabledModules, string $role): array {
    $base = getDefaultPermissions($role);
    $moduleSet = array_flip($enabledModules);
    $permModuleMap = [
        'create_sale' => 'sales', 'edit_sale' => 'sales', 'delete_sale' => 'sales',
        'view_all_sales' => 'sales', 'view_others_sales' => 'sales', 'edit_others_sales' => 'sales',
        'add_product' => 'stock', 'edit_product' => 'stock', 'delete_product' => 'stock',
        'receive_stock' => 'stock', 'view_low_stock' => 'stock',
        'create_item_credit' => 'item_credit', 'edit_item_credit' => 'item_credit',
        'delete_item_credit' => 'item_credit', 'record_item_credit_payment' => 'item_credit',
        'view_item_credit_balances' => 'item_credit',
        'create_cash_credit' => 'cash_credit', 'edit_cash_credit' => 'cash_credit',
        'delete_cash_credit' => 'cash_credit', 'record_cash_credit_payment' => 'cash_credit',
        'view_cash_credit_balances' => 'cash_credit',
        'add_supplier' => 'suppliers', 'edit_supplier' => 'suppliers', 'delete_supplier' => 'suppliers',
        'record_supplier_payment' => 'suppliers', 'view_supplier_balances' => 'suppliers',
        'add_expense' => 'expenses', 'edit_expense' => 'expenses', 'delete_expense' => 'expenses',
        'view_expense_report' => 'expenses', 'view_others_expenses' => 'expenses', 'edit_others_expenses' => 'expenses',
        'view_daily_summary' => 'reports', 'view_sales_report' => 'reports', 'view_stock_report' => 'reports',
        'view_credit_report' => 'reports', 'view_supplier_report' => 'reports',
        'generate_report' => 'reports', 'generate_net_profit_report' => 'reports', 'generate_all_reports_net' => 'reports',
    ];
    $overrideMap = [
        'view_credit_report' => ['item_credit', 'cash_credit'],
        'view_supplier_report' => ['suppliers'],
    ];

    $filtered = [];
    foreach ($base as $permId => $value) {
        if (isset($overrideMap[$permId])) {
            foreach ($overrideMap[$permId] as $m) {
                if (isset($moduleSet[$m])) { $filtered[$permId] = $value; break; }
            }
            continue;
        }
        if (in_array($permId, ['create_sub_admin', 'edit_sub_admin', 'delete_sub_admin',
            'create_admin', 'edit_admin', 'delete_admin', 'reset_passwords', 'edit_permissions',
            'suspend_user', 'view_others_work', 'edit_others_work',
            'change_shop_details', 'change_currency', 'customize_receipt', 'set_low_stock_threshold',
            'backup_database', 'access_recovery_bin', 'access_reminders', 'account_settings'])) {
            $filtered[$permId] = $value;
            continue;
        }
        $permModule = $permModuleMap[$permId] ?? null;
        if ($permModule === null || isset($moduleSet[$permModule])) {
            $filtered[$permId] = $value;
        }
    }
    return $filtered;
}

// ══════════════════════════════════════════════════════════════
// GET — List non-owner users
// ══════════════════════════════════════════════════════════════
if ($method === 'GET') {
    try {
        $ownerUser = requireOwner();
        $db = getDB();
        $isSubOwner = ($ownerUser['ownerType'] ?? '') === 'sub';
        $allowedShopIds = $isSubOwner ? getOwnerShopIds($ownerUser['id'], 'sub') : [];

        if ($isSubOwner && !empty($allowedShopIds)) {
            $placeholders = implode(',', array_fill(0, count($allowedShopIds), '?'));
            $stmt = $db->prepare(
                "SELECT u.id, u.username, u.fullName, u.email, u.phone, u.role, u.ownerType,
                        u.shopId, u.suspended, u.permissions, u.createdAt,
                        s.id AS shop_id, s.name AS shop_name, s.category AS shop_category, s.status AS shop_status
                 FROM User u LEFT JOIN Shop s ON u.shopId = s.id
                 WHERE u.role != 'owner'
                   AND (u.shopId IN ({$placeholders}) OR u.id IN (SELECT userId FROM ShopUser WHERE shopId IN ({$placeholders})))
                 ORDER BY u.createdAt DESC"
            );
            $stmt->execute(array_merge($allowedShopIds, $allowedShopIds));
        } else {
            $stmt = $db->prepare(
                "SELECT u.id, u.username, u.fullName, u.email, u.phone, u.role, u.ownerType,
                        u.shopId, u.suspended, u.permissions, u.createdAt,
                        s.id AS shop_id, s.name AS shop_name, s.category AS shop_category, s.status AS shop_status
                 FROM User u LEFT JOIN Shop s ON u.shopId = s.id
                 WHERE u.role != 'owner' ORDER BY u.createdAt DESC"
            );
            $stmt->execute();
        }
        $users = $stmt->fetchAll();

        $userShopLinks = [];
        foreach ($users as $u) {
            $stmt = $db->prepare("SELECT sh.id, sh.name FROM ShopUser su JOIN Shop sh ON su.shopId = sh.id WHERE su.userId = ?");
            $stmt->execute([$u['id']]);
            $userShopLinks[$u['id']] = $stmt->fetchAll();
        }

        if ($isSubOwner && !empty($allowedShopIds)) {
            $placeholders = implode(',', array_fill(0, count($allowedShopIds), '?'));
            $stmt = $db->prepare("SELECT id, name, category FROM Shop WHERE id IN ({$placeholders}) ORDER BY name ASC");
            $stmt->execute($allowedShopIds);
        } else {
            $stmt = $db->prepare("SELECT id, name, category FROM Shop ORDER BY name ASC");
            $stmt->execute();
        }
        $shops = $stmt->fetchAll();

        $result = [];
        foreach ($users as $u) {
            $result[] = [
                'id' => $u['id'],
                'username' => $u['username'],
                'fullName' => $u['fullName'],
                'email' => $u['email'],
                'phone' => $u['phone'],
                'role' => $u['role'],
                'ownerType' => $u['role'] === 'owner' ? ($u['ownerType'] ?: 'full') : null,
                'shopId' => $u['shopId'],
                'suspended' => (bool) $u['suspended'],
                'permissions' => json_decode($u['permissions'] ?: '{}', true) ?: [],
                'shop' => $u['shop_id'] ? [
                    'id' => $u['shop_id'], 'name' => $u['shop_name'],
                    'category' => $u['shop_category'], 'status' => $u['shop_status'],
                ] : null,
                'assignedShops' => $userShopLinks[$u['id']] ?: [],
                'createdAt' => formatDateFromDB($u['createdAt']),
            ];
        }

        jsonSuccess(['users' => $result, 'shops' => $shops, 'isSubOwner' => $isSubOwner]);
    } catch (Throwable $e) {
        error_log("Fetch users error: {$e->getMessage()}");
        jsonError('Failed to fetch users', 500);
    }
}

// ══════════════════════════════════════════════════════════════
// POST — Create a user
// ══════════════════════════════════════════════════════════════
elseif ($method === 'POST') {
    try {
        $ownerUser = requireOwner();
        $db = getDB();
        $input = getJsonInput();
        $role = $input['role'] ?? '';
        $username = strtolower(trim($input['username'] ?? ''));
        $password = $input['password'] ?? '';
        $fullName = $input['fullName'] ?? '';
        $email = $input['email'] ?? '';
        $phone = $input['phone'] ?? '';
        $shopId = $input['shopId'] ?? '';
        $permissions = $input['permissions'] ?? null;

        if (($ownerUser['ownerType'] ?? '') === 'sub' && $role === 'owner') {
            jsonError('Sub owners cannot create other owners', 403);
        }

        if (!$username || !$password || !$fullName || !$role) {
            jsonError('Missing required fields: username, password, fullName, role');
        }

        $validRoles = ($ownerUser['ownerType'] ?? '') === 'sub'
            ? ['superadmin', 'admin', 'subadmin']
            : ['owner', 'superadmin', 'admin', 'subadmin'];

        if (!in_array($role, $validRoles)) {
            jsonError("Invalid role. Must be: " . implode(', ', $validRoles));
        }

        if ($role !== 'owner' && !$shopId) {
            jsonError('Missing required field: shopId (required for non-owner roles)');
        }

        if (($ownerUser['ownerType'] ?? '') === 'sub' && $shopId) {
            $allowedIds = getOwnerShopIds($ownerUser['id'], 'sub');
            if (!in_array($shopId, $allowedIds)) {
                jsonError('Cannot assign user to a shop you do not manage', 403);
            }
        }

        $stmt = $db->prepare("SELECT id FROM User WHERE username = ?");
        $stmt->execute([$username]);
        if ($stmt->fetch()) { jsonError('Username already exists', 409); }

        if ($role !== 'owner' && $shopId) {
            $stmt = $db->prepare("SELECT id FROM Shop WHERE id = ?");
            $stmt->execute([$shopId]);
            if (!$stmt->fetch()) { jsonError('Shop not found', 404); }
        }

        // Build permissions
        if ($permissions !== null) {
            $userPermissions = is_string($permissions) ? $permissions : json_encode($permissions);
        } elseif ($shopId) {
            $stmt = $db->prepare("SELECT moduleName FROM ShopModule WHERE shopId = ? AND enabled = 1");
            $stmt->execute([$shopId]);
            $enabledModules = array_column($stmt->fetchAll(), 'moduleName');
            $userPermissions = json_encode(getPermissionsForModulesPhp($enabledModules, $role));
        } else {
            $userPermissions = json_encode(getDefaultPermissions($role));
        }

        $hashedPassword = hashPassword($password);
        $newUserId = generateId();

        $stmt = $db->prepare("INSERT INTO User (id, username, passwordHash, fullName, email, phone, role, permissions, shopId, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())");
        $stmt->execute([$newUserId, $username, $hashedPassword, $fullName, $email ?: '', $phone ?: '', $role, $userPermissions, $role === 'owner' ? null : $shopId]);

        if ($role !== 'owner' && $shopId) {
            $stmt = $db->prepare("INSERT INTO ShopUser (id, userId, shopId, createdAt) VALUES (?, ?, ?, NOW())");
            $stmt->execute([generateId(), $newUserId, $shopId]);
        }

        logActivity($db, $ownerUser['shopId'], $ownerUser['id'], 'create_user', "Owner user \"{$username}\" created with role {$role}");

        jsonSuccess([
            'id' => $newUserId,
            'username' => $username,
            'fullName' => $fullName,
            'email' => $email ?: '',
            'phone' => $phone ?: '',
            'role' => $role,
            'shopId' => $role === 'owner' ? null : $shopId,
            'suspended' => false,
            'permissions' => json_decode($userPermissions, true) ?: [],
        ], 201);
    } catch (Throwable $e) {
        error_log("Create user error: {$e->getMessage()}");
        jsonError('Failed to create user', 500);
    }
} else {
    jsonError('Method not allowed', 405);
}
