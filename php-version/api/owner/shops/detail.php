<?php
/**
 * PUT /api/owner/shops/{id} — Edit, suspend, activate, or renew subscription for a shop.
 */
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];

if ($method !== 'PUT') {
    jsonError('Method not allowed', 405);
}

try {
    $ownerUser = requireOwner();
    $db = getDB();

    $id = getQueryParam('id', '');
    if (!$id) { jsonError('Shop ID is required'); }

    $input = getJsonInput();
    $action = $input['action'] ?? '';

    $stmt = $db->prepare("SELECT * FROM Shop WHERE id = ?");
    $stmt->execute([$id]);
    $shop = $stmt->fetch();
    if (!$shop) { jsonError('Shop not found', 404); }

    // ── Edit shop details ──
    if (!$action || $action === 'edit') {
        $updateFields = [];
        $updateValues = [];

        foreach (['name', 'country', 'city', 'location', 'subLocation', 'category', 'phone', 'email', 'currency'] as $field) {
            if (array_key_exists($field, $input)) {
                $updateFields[] = "{$field} = ?";
                $updateValues[] = $input[$field];
            }
        }

        if (!empty($updateFields)) {
            $sql = "UPDATE Shop SET " . implode(', ', $updateFields) . ", updatedAt = NOW() WHERE id = ?";
            $updateValues[] = $id;
            $stmt = $db->prepare($sql);
            $stmt->execute($updateValues);
        }

        // Update modules if provided
        $modules = $input['modules'] ?? null;
        if ($modules !== null && is_array($modules)) {
            $validModuleNames = ['sales', 'stock', 'item_credit', 'cash_credit', 'suppliers', 'expenses', 'reports', 'admin', 'shop_settings', 'admin_settings'];
            $validModules = array_values(array_filter($modules, fn($m) => in_array($m, $validModuleNames)));

            $stmt = $db->prepare("DELETE FROM ShopModule WHERE shopId = ?");
            $stmt->execute([$id]);

            $stmt = $db->prepare("INSERT INTO ShopModule (id, shopId, moduleName, enabled, createdAt) VALUES (?, ?, ?, 1, NOW())");
            foreach ($validModules as $mod) { $stmt->execute([generateId(), $id, $mod]); }

            // Re-sync permissions for ALL non-owner users
            $stmt = $db->prepare("SELECT su.userId, u.role FROM ShopUser su JOIN User u ON su.userId = u.id WHERE su.shopId = ? AND u.role != 'owner'");
            $stmt->execute([$id]);
            $shopUsers = $stmt->fetchAll();

            foreach ($shopUsers as $su) {
                $newPerms = getPermissionsForShopModulesSync($db, $validModules, $su['role']);
                $stmt = $db->prepare("UPDATE User SET permissions = ?, updatedAt = NOW() WHERE id = ?");
                $stmt->execute([$newPerms, $su['userId']]);
            }
        }

        logActivity($db, $id, $ownerUser['id'], 'update', "Shop \"{$shop['name']}\" details updated");

        // Fetch updated shop with modules and plan
        $stmt = $db->prepare("SELECT s.*, p.name AS plan_name, p.durationDays AS plan_duration FROM Shop s LEFT JOIN SubscriptionPlan p ON s.subscriptionPlanId = p.id WHERE s.id = ?");
        $stmt->execute([$id]);
        $updated = $stmt->fetch();

        $stmt = $db->prepare("SELECT moduleName, enabled FROM ShopModule WHERE shopId = ?");
        $stmt->execute([$id]);
        $modRows = $stmt->fetchAll();

        jsonSuccess([
            'id' => $updated['id'],
            'name' => $updated['name'],
            'country' => $updated['country'],
            'city' => $updated['city'],
            'location' => $updated['location'],
            'subLocation' => $updated['subLocation'],
            'category' => $updated['category'],
            'phone' => $updated['phone'],
            'email' => $updated['email'],
            'currency' => $updated['currency'],
            'status' => $updated['status'],
            'customPrice' => (float) ($updated['customPrice'] ?: 0),
            'subscriptionEnd' => formatDateFromDB($updated['subscriptionEnd']),
            'subscriptionStart' => formatDateFromDB($updated['subscriptionStart']),
            'subscriptionGraceEnd' => formatDateFromDB($updated['subscriptionGraceEnd']),
            'plan' => $updated['plan_name'] ? ['name' => $updated['plan_name'], 'durationDays' => (int) $updated['plan_duration']] : null,
            'modules' => array_map(fn($m) => ['moduleName' => $m['moduleName'], 'enabled' => (bool) $m['enabled']], $modRows),
        ]);
    }

    // ── Suspend shop ──
    if ($action === 'suspend') {
        $stmt = $db->prepare("UPDATE Shop SET status = 'suspended', updatedAt = NOW() WHERE id = ?");
        $stmt->execute([$id]);
        $stmt = $db->prepare("UPDATE User SET suspended = 1, updatedAt = NOW() WHERE shopId = ?");
        $stmt->execute([$id]);

        logActivity($db, $id, $ownerUser['id'], 'suspend', "Shop \"{$shop['name']}\" suspended (all users also suspended)");
        jsonSuccess(['id' => $id, 'name' => $shop['name'], 'status' => 'suspended']);
    }

    // ── Unsuspend/activate shop ──
    if ($action === 'unsuspend' || $action === 'activate') {
        $stmt = $db->prepare("UPDATE Shop SET status = 'active', updatedAt = NOW() WHERE id = ?");
        $stmt->execute([$id]);
        $stmt = $db->prepare("UPDATE User SET suspended = 0, updatedAt = NOW() WHERE shopId = ?");
        $stmt->execute([$id]);

        logActivity($db, $id, $ownerUser['id'], 'update', "Shop \"{$shop['name']}\" activated (users also unsuspended)");
        jsonSuccess(['id' => $id, 'name' => $shop['name'], 'status' => 'active']);
    }

    // ── Renew subscription ──
    if ($action === 'renew') {
        $planName = $input['planName'] ?? '';
        $startDate = $input['startDate'] ?? '';
        $customPrice = $input['customPrice'] ?? null;

        if (!$planName) { jsonError('Plan name is required'); }

        $plans = ['One Month' => 30, 'Three Months' => 90, 'Four Months' => 120, 'Six Months' => 180, 'One Year' => 365];
        $stmt = $db->prepare("SELECT id, name, durationDays FROM SubscriptionPlan WHERE name = ?");
        $stmt->execute([$planName]);
        $plan = $stmt->fetch();

        if (!$plan) {
            $duration = $plans[$planName] ?? 30;
            $planId = generateId();
            $stmt = $db->prepare("INSERT INTO SubscriptionPlan (id, name, durationDays, price, createdAt, updatedAt) VALUES (?, ?, ?, 0, NOW(), NOW())");
            $stmt->execute([$planId, $planName, $duration]);
            $plan = ['id' => $planId, 'name' => $planName, 'durationDays' => $duration];
        }

        $now = time();
        if ($startDate) {
            $start = strtotime($startDate);
        } elseif ($shop['subscriptionEnd'] && strtotime($shop['subscriptionEnd']) > $now) {
            $start = strtotime($shop['subscriptionEnd']);
        } else {
            $start = $now;
        }

        $end = $start + (int) $plan['durationDays'] * 86400;
        $graceEnd = $end + 10 * 86400;
        $newPrice = $customPrice !== null ? $customPrice : ((float) ($shop['customPrice'] ?: 0));

        $stmt = $db->prepare("UPDATE Shop SET subscriptionPlanId = ?, subscriptionStart = ?, subscriptionEnd = ?, subscriptionGraceEnd = ?, customPrice = ?, status = 'active', updatedAt = NOW() WHERE id = ?");
        $stmt->execute([$plan['id'], date('Y-m-d H:i:s', $start), date('Y-m-d H:i:s', $end), date('Y-m-d H:i:s', $graceEnd), $newPrice, $id]);

        if ($shop['status'] === 'suspended') {
            $stmt = $db->prepare("UPDATE User SET suspended = 0, updatedAt = NOW() WHERE shopId = ?");
            $stmt->execute([$id]);
        }

        logActivity($db, $id, $ownerUser['id'], 'update', "Shop \"{$shop['name']}\" subscription renewed with {$plan['name']} plan at {$newPrice}");

        jsonSuccess([
            'id' => $id, 'name' => $shop['name'], 'status' => 'active',
            'customPrice' => $newPrice,
            'subscriptionStart' => date('c', $start),
            'subscriptionEnd' => date('c', $end),
            'subscriptionGraceEnd' => date('c', $graceEnd),
            'plan' => ['name' => $plan['name'], 'durationDays' => (int) $plan['durationDays']],
        ]);
    }

    jsonError('Invalid action');
} catch (Throwable $e) {
    error_log("Update shop error: {$e->getMessage()}");
    jsonError('Failed to update shop', 500);
}

function getPermissionsForShopModulesSync(PDO $db, array $modules, string $role): string {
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
        $all['create_sale'] = 1; $all['view_daily_summary'] = 1; $all['create_item_credit'] = 1;
    }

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
