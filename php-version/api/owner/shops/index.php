<?php
/**
 * GET  /api/owner/shops — List all shops with assigned users.
 * POST /api/owner/shops — Register a new shop.
 */
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];

// ── Constants ──
$SHOP_MODULES = [
    ['id' => 'sales', 'defaultEnabled' => true],
    ['id' => 'stock', 'defaultEnabled' => true],
    ['id' => 'item_credit', 'defaultEnabled' => false],
    ['id' => 'cash_credit', 'defaultEnabled' => false],
    ['id' => 'suppliers', 'defaultEnabled' => false],
    ['id' => 'expenses', 'defaultEnabled' => true],
    ['id' => 'reports', 'defaultEnabled' => true],
    ['id' => 'admin', 'defaultEnabled' => true],
    ['id' => 'shop_settings', 'defaultEnabled' => true],
    ['id' => 'admin_settings', 'defaultEnabled' => true],
];

function getDefaultModuleIds(): array {
    return ['sales', 'stock', 'expenses', 'reports', 'admin', 'shop_settings', 'admin_settings'];
}

function getValidModuleNames(): array {
    return ['sales', 'stock', 'item_credit', 'cash_credit', 'suppliers', 'expenses', 'reports', 'admin', 'shop_settings', 'admin_settings'];
}

function getPermissionsForShopModules(array $modules, string $role): string {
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
        $all['view_others_sales'] = 0; $all['edit_others_sales'] = 0;
        $all['view_others_expenses'] = 0; $all['edit_others_expenses'] = 0;
        $all['generate_net_profit_report'] = 0; $all['generate_all_reports_net'] = 0;
        $all['create_admin'] = 0; $all['edit_admin'] = 0; $all['delete_admin'] = 0;
        $all['reset_passwords'] = 0; $all['edit_permissions'] = 0; $all['suspend_user'] = 0;
        $all['view_others_work'] = 0; $all['edit_others_work'] = 0;
        $all['change_shop_details'] = 0; $all['change_currency'] = 0; $all['customize_receipt'] = 0;
        $all['set_low_stock_threshold'] = 0; $all['backup_database'] = 0;
    }
    if ($role === 'subadmin') {
        $all = array_map(fn() => 0, $all);
        $all['create_sale'] = 1; $all['view_daily_summary'] = 1;
        $all['create_item_credit'] = 1;
    }

    // Filter by enabled modules
    $moduleSet = array_flip($modules);
    $moduleMap = [
        'create_sale' => 'sales', 'edit_sale' => 'sales', 'delete_sale' => 'sales',
        'view_all_sales' => 'sales', 'view_others_sales' => 'sales', 'edit_others_sales' => 'sales',
        'add_product' => 'stock', 'edit_product' => 'stock', 'delete_product' => 'stock',
        'receive_stock' => 'stock', 'view_low_stock' => 'stock',
        'create_item_credit' => 'item_credit', 'edit_item_credit' => 'item_credit', 'delete_item_credit' => 'item_credit',
        'record_item_credit_payment' => 'item_credit', 'view_item_credit_balances' => 'item_credit',
        'create_cash_credit' => 'cash_credit', 'edit_cash_credit' => 'cash_credit', 'delete_cash_credit' => 'cash_credit',
        'record_cash_credit_payment' => 'cash_credit', 'view_cash_credit_balances' => 'cash_credit',
        'add_supplier' => 'suppliers', 'edit_supplier' => 'suppliers', 'delete_supplier' => 'suppliers',
        'record_supplier_payment' => 'suppliers', 'view_supplier_balances' => 'suppliers',
        'add_expense' => 'expenses', 'edit_expense' => 'expenses', 'delete_expense' => 'expenses',
        'view_expense_report' => 'expenses', 'view_others_expenses' => 'expenses', 'edit_others_expenses' => 'expenses',
        'view_daily_summary' => 'reports', 'view_sales_report' => 'reports', 'view_stock_report' => 'reports',
        'view_credit_report' => 'reports', 'view_supplier_report' => 'reports',
        'generate_report' => 'reports', 'generate_net_profit_report' => 'reports', 'generate_all_reports_net' => 'reports',
    ];

    $filtered = [];
    foreach ($all as $permId => $value) {
        if (in_array($permId, ['create_sub_admin', 'edit_sub_admin', 'delete_sub_admin',
            'create_admin', 'edit_admin', 'delete_admin', 'reset_passwords', 'edit_permissions',
            'suspend_user', 'view_others_work', 'edit_others_work',
            'change_shop_details', 'change_currency', 'customize_receipt', 'set_low_stock_threshold',
            'backup_database', 'access_recovery_bin', 'access_reminders', 'account_settings'])) {
            $filtered[$permId] = $value;
            continue;
        }
        $mod = $moduleMap[$permId] ?? null;
        if ($mod === null || isset($moduleSet[$mod])) {
            $filtered[$permId] = $value;
        }
    }
    return json_encode($filtered);
}

function findOrCreatePlan(PDO $db, string $planName): array {
    $stmt = $db->prepare("SELECT id, name, durationDays, price FROM SubscriptionPlan WHERE name = ?");
    $stmt->execute([$planName]);
    $plan = $stmt->fetch();
    if ($plan) return $plan;

    $plans = ['One Month' => 30, 'Three Months' => 90, 'Four Months' => 120, 'Six Months' => 180, 'One Year' => 365];
    $duration = $plans[$planName] ?? 30;
    $planId = generateId();
    $stmt = $db->prepare("INSERT INTO SubscriptionPlan (id, name, durationDays, price, createdAt, updatedAt) VALUES (?, ?, ?, 0, NOW(), NOW())");
    $stmt->execute([$planId, $planName, $duration]);
    return ['id' => $planId, 'name' => $planName, 'durationDays' => $duration, 'price' => 0];
}

function createShopUser(PDO $db, string $username, string $password, string $fullName, string $role, string $shopId, array $validModules): ?string {
    $stmt = $db->prepare("SELECT id FROM User WHERE username = ?");
    $stmt->execute([$username]);
    if ($stmt->fetch()) return null;

    $userId = generateId();
    $hashedPassword = hashPassword($password);
    $permissions = getPermissionsForShopModules($validModules, $role);

    $stmt = $db->prepare("INSERT INTO User (id, username, passwordHash, fullName, role, permissions, shopId, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, NOW(), NOW())");
    $stmt->execute([$userId, $username, $hashedPassword, $fullName, $role, $permissions, $shopId]);

    $stmt = $db->prepare("INSERT INTO ShopUser (id, userId, shopId, createdAt) VALUES (?, ?, ?, NOW())");
    $stmt->execute([generateId(), $userId, $shopId]);
    return $userId;
}

// ══════════════════════════════════════════════════════════════
// GET — List shops
// ══════════════════════════════════════════════════════════════
if ($method === 'GET') {
    try {
        $ownerUser = requireOwner();
        $db = getDB();

        $includeSuperadmins = getQueryParam('includeSuperadmins') === 'true';
        $isSubOwner = ($ownerUser['ownerType'] ?? '') === 'sub';

        $shopFilterSql = '';
        $shopFilterParams = [];
        if ($isSubOwner) {
            $allowedShopIds = getOwnerShopIds($ownerUser['id'], 'sub');
            if (!empty($allowedShopIds)) {
                $placeholders = implode(',', array_fill(0, count($allowedShopIds), '?'));
                $shopFilterSql = "WHERE s.id IN ({$placeholders})";
                $shopFilterParams = $allowedShopIds;
            }
        }

        $sql = "SELECT s.*, p.name AS plan_name, p.durationDays AS plan_duration
                FROM Shop s LEFT JOIN SubscriptionPlan p ON s.subscriptionPlanId = p.id
                {$shopFilterSql} ORDER BY s.createdAt DESC";
        $stmt = $db->prepare($sql);
        $stmt->execute($shopFilterParams);
        $shops = $stmt->fetchAll();

        $result = [];
        foreach ($shops as $shop) {
            $stmt = $db->prepare("SELECT moduleName, enabled FROM ShopModule WHERE shopId = ?");
            $stmt->execute([$shop['id']]);
            $modules = $stmt->fetchAll();

            $stmt = $db->prepare("SELECT u.id, u.username, u.fullName, u.email, u.phone, u.role, u.suspended FROM ShopUser su JOIN User u ON su.userId = u.id WHERE su.shopId = ?");
            $stmt->execute([$shop['id']]);
            $assignedUsers = $stmt->fetchAll();

            $result[] = [
                'id' => $shop['id'],
                'name' => $shop['name'],
                'country' => $shop['country'],
                'city' => $shop['city'],
                'location' => $shop['location'],
                'subLocation' => $shop['subLocation'],
                'category' => $shop['category'],
                'phone' => $shop['phone'],
                'email' => $shop['email'],
                'currency' => $shop['currency'],
                'status' => $shop['status'],
                'customPrice' => (float) ($shop['customPrice'] ?: 0),
                'subscriptionEnd' => formatDateFromDB($shop['subscriptionEnd']),
                'subscriptionStart' => formatDateFromDB($shop['subscriptionStart']),
                'subscriptionGraceEnd' => formatDateFromDB($shop['subscriptionGraceEnd']),
                'plan' => $shop['plan_name'] ? ['name' => $shop['plan_name'], 'durationDays' => (int) $shop['plan_duration']] : null,
                'modules' => array_map(fn($m) => ['moduleName' => $m['moduleName'], 'enabled' => (bool) $m['enabled']], $modules),
                'assignedUsers' => $assignedUsers,
                'createdAt' => formatDateFromDB($shop['createdAt']),
            ];
        }

        $response = $result;
        if ($includeSuperadmins && !$isSubOwner) {
            $stmt = $db->prepare("SELECT u.id, u.username, u.fullName, u.email, u.phone, u.suspended, (SELECT COUNT(*) FROM ShopUser WHERE userId = u.id) AS shopCount FROM User u WHERE u.role = 'superadmin' ORDER BY u.createdAt DESC");
            $stmt->execute();
            $superadmins = $stmt->fetchAll();

            $saResult = [];
            foreach ($superadmins as $sa) {
                $stmt = $db->prepare("SELECT s.id, s.name FROM ShopUser su JOIN Shop s ON su.shopId = s.id WHERE su.userId = ?");
                $stmt->execute([$sa['id']]);
                $saShops = $stmt->fetchAll();
                $saResult[] = [
                    'id' => $sa['id'], 'username' => $sa['username'], 'fullName' => $sa['fullName'],
                    'email' => $sa['email'], 'phone' => $sa['phone'], 'suspended' => (bool) $sa['suspended'],
                    'shopCount' => (int) $sa['shopCount'], 'shops' => $saShops,
                ];
            }
            jsonSuccess(['shops' => $response, 'superadmins' => $saResult]);
            return;
        }

        jsonSuccess($response);
    } catch (Throwable $e) {
        error_log("Fetch shops error: {$e->getMessage()}");
        jsonError('Failed to fetch shops', 500);
    }
}

// ══════════════════════════════════════════════════════════════
// POST — Register new shop
// ══════════════════════════════════════════════════════════════
elseif ($method === 'POST') {
    try {
        $ownerUser = requireOwner();
        $db = getDB();
        $input = getJsonInput();
        $isSubOwner = ($ownerUser['ownerType'] ?? '') === 'sub';

        $name = $input['name'] ?? '';
        $country = $input['country'] ?? 'Kenya';
        $city = $input['city'] ?? '';
        $location = $input['location'] ?? '';
        $subLocation = $input['subLocation'] ?? '';
        $category = $input['category'] ?? 'general';
        $phone = $input['phone'] ?? '';
        $email = $input['email'] ?? '';
        $currency = $input['currency'] ?? 'KSh';
        $planName = $input['planName'] ?? '';
        $customPrice = $input['customPrice'] ?? 0;
        $modules = $input['modules'] ?? [];
        $assignToUserId = $input['assignToUserId'] ?? '';

        $superAdminUsername = strtolower(trim($input['superAdminUsername'] ?? ''));
        $superAdminPassword = $input['superAdminPassword'] ?? '';
        $superAdminFullName = $input['superAdminFullName'] ?? '';
        $adminUsername = strtolower(trim($input['adminUsername'] ?? ''));
        $adminPassword = $input['adminPassword'] ?? '';
        $adminFullName = $input['adminFullName'] ?? '';
        $subAdminUsername = strtolower(trim($input['subAdminUsername'] ?? ''));
        $subAdminPassword = $input['subAdminPassword'] ?? '';
        $subAdminFullName = $input['subAdminFullName'] ?? '';

        $validModuleNames = getValidModuleNames();
        $selectedModules = (is_array($modules) && count($modules) > 0) ? $modules : getDefaultModuleIds();
        $validModules = array_values(array_filter($selectedModules, fn($m) => in_array($m, $validModuleNames)));

        // ── SUB-OWNER FLOW ──
        if ($isSubOwner) {
            if (!$name || !$planName) { jsonError('Missing required fields: name, planName'); }

            $plan = findOrCreatePlan($db, $planName);
            $shopId = generateId();
            $now = nowDb();
            $subEnd = date('Y-m-d H:i:s', strtotime($now) + $plan['durationDays'] * 86400);

            $stmt = $db->prepare("INSERT INTO Shop (id, name, country, city, location, subLocation, category, phone, email, currency, subscriptionPlanId, customPrice, subscriptionStart, subscriptionEnd, status, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', NOW(), NOW())");
            $stmt->execute([$shopId, $name, $country ?: 'Kenya', $city, $location, $subLocation, $category ?: 'general', $phone, $email, $currency ?: 'KSh', $plan['id'], $customPrice ?: 0, $now, $subEnd]);

            $stmt = $db->prepare("INSERT INTO ShopModule (id, shopId, moduleName, enabled, createdAt) VALUES (?, ?, ?, 1, NOW())");
            foreach ($validModules as $mod) { $stmt->execute([generateId(), $shopId, $mod]); }

            getOrCreateAccountBalance($db, $shopId);

            $stmt = $db->prepare("INSERT INTO ShopUser (id, userId, shopId, createdAt) VALUES (?, ?, ?, NOW())");
            $stmt->execute([generateId(), $ownerUser['id'], $shopId]);

            if (!$ownerUser['shopId']) {
                $stmt = $db->prepare("UPDATE User SET shopId = ?, updatedAt = NOW() WHERE id = ?");
                $stmt->execute([$shopId, $ownerUser['id']]);
            }

            if ($superAdminUsername && $superAdminPassword && $superAdminFullName) {
                createShopUser($db, $superAdminUsername, $superAdminPassword, $superAdminFullName, 'superadmin', $shopId, $validModules);
            }

            logActivity($db, $shopId, $ownerUser['id'], 'create', "Sub-owner registered shop \"{$name}\" with {$plan['name']} plan, modules: " . implode(', ', $validModules));

            jsonSuccess(['shopId' => $shopId, 'name' => $name], 201);
            return;
        }

        // ── FULL OWNER: ASSIGN TO EXISTING SUPERADMIN ──
        if ($assignToUserId) {
            if (!$name || !$planName) { jsonError('Missing required fields: name, planName'); }

            $stmt = $db->prepare("SELECT id, role, username, shopId FROM User WHERE id = ?");
            $stmt->execute([$assignToUserId]);
            $existingUser = $stmt->fetch();
            if (!$existingUser) jsonError('User not found', 404);
            if ($existingUser['role'] !== 'superadmin') jsonError('Can only assign to superadmin users');

            $plan = findOrCreatePlan($db, $planName);
            $shopId = generateId();
            $now = nowDb();
            $subEnd = date('Y-m-d H:i:s', strtotime($now) + $plan['durationDays'] * 86400);

            $stmt = $db->prepare("INSERT INTO Shop (id, name, country, city, location, subLocation, category, phone, email, currency, subscriptionPlanId, customPrice, subscriptionStart, subscriptionEnd, status, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', NOW(), NOW())");
            $stmt->execute([$shopId, $name, $country ?: 'Kenya', $city, $location, $subLocation, $category ?: 'general', $phone, $email, $currency ?: 'KSh', $plan['id'], $customPrice ?: 0, $now, $subEnd]);

            $stmt = $db->prepare("INSERT INTO ShopModule (id, shopId, moduleName, enabled, createdAt) VALUES (?, ?, ?, 1, NOW())");
            foreach ($validModules as $mod) { $stmt->execute([generateId(), $shopId, $mod]); }

            getOrCreateAccountBalance($db, $shopId);

            $stmt = $db->prepare("INSERT INTO ShopUser (id, userId, shopId, createdAt) VALUES (?, ?, ?, NOW())");
            $stmt->execute([generateId(), $existingUser['id'], $shopId]);

            if (!$existingUser['shopId']) {
                $stmt = $db->prepare("UPDATE User SET shopId = ?, updatedAt = NOW() WHERE id = ?");
                $stmt->execute([$shopId, $existingUser['id']]);
            }

            if ($adminUsername && $adminPassword && $adminFullName) {
                createShopUser($db, $adminUsername, $adminPassword, $adminFullName, 'admin', $shopId, $validModules);
            }
            if ($subAdminUsername && $subAdminPassword && $subAdminFullName) {
                createShopUser($db, $subAdminUsername, $subAdminPassword, $subAdminFullName, 'subadmin', $shopId, $validModules);
            }

            logActivity($db, $shopId, $ownerUser['id'], 'create', "Shop assigned to existing superadmin {$existingUser['username']} — \"{$name}\" registered with {$plan['name']} plan at {$customPrice}");

            jsonSuccess(['shopId' => $shopId, 'name' => $name], 201);
            return;
        }

        // ── FULL OWNER: CREATE NEW SUPERADMIN ──
        if (!$name || !$planName || !$superAdminUsername || !$superAdminPassword || !$superAdminFullName) {
            jsonError('Missing required fields: name, planName, superAdminUsername, superAdminPassword, superAdminFullName');
        }

        $stmt = $db->prepare("SELECT id FROM User WHERE username = ?");
        $stmt->execute([$superAdminUsername]);
        if ($stmt->fetch()) { jsonError('Username already exists', 409); }

        $plan = findOrCreatePlan($db, $planName);
        $shopId = generateId();
        $now = nowDb();
        $subEnd = date('Y-m-d H:i:s', strtotime($now) + $plan['durationDays'] * 86400);

        $stmt = $db->prepare("INSERT INTO Shop (id, name, country, city, location, subLocation, category, phone, email, currency, subscriptionPlanId, customPrice, subscriptionStart, subscriptionEnd, status, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', NOW(), NOW())");
        $stmt->execute([$shopId, $name, $country ?: 'Kenya', $city, $location, $subLocation, $category ?: 'general', $phone, $email, $currency ?: 'KSh', $plan['id'], $customPrice ?: 0, $now, $subEnd]);

        $stmt = $db->prepare("INSERT INTO ShopModule (id, shopId, moduleName, enabled, createdAt) VALUES (?, ?, ?, 1, NOW())");
        foreach ($validModules as $mod) { $stmt->execute([generateId(), $shopId, $mod]); }

        getOrCreateAccountBalance($db, $shopId);

        createShopUser($db, $superAdminUsername, $superAdminPassword, $superAdminFullName, 'superadmin', $shopId, $validModules);

        if ($adminUsername && $adminPassword && $adminFullName) {
            createShopUser($db, $adminUsername, $adminPassword, $adminFullName, 'admin', $shopId, $validModules);
        }
        if ($subAdminUsername && $subAdminPassword && $subAdminFullName) {
            createShopUser($db, $subAdminUsername, $subAdminPassword, $subAdminFullName, 'subadmin', $shopId, $validModules);
        }

        logActivity($db, $shopId, $ownerUser['id'], 'create', "Shop \"{$name}\" registered with {$plan['name']} plan at {$customPrice}");

        jsonSuccess(['shopId' => $shopId, 'name' => $name], 201);
    } catch (Throwable $e) {
        error_log("Register shop error: {$e->getMessage()}");
        jsonError('Failed to register shop', 500);
    }
} else {
    jsonError('Method not allowed', 405);
}
