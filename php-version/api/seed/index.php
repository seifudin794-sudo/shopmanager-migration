<?php
/**
 * GET/POST /api/seed — Initialize the database with owner account and seed data.
 * Protected by AUTH_SECRET to prevent unauthorized access.
 */
require_once __DIR__ . '/../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];

if ($method !== 'GET' && $method !== 'POST') {
    jsonError('Method not allowed', 405);
}

try {
    // Determine secret from query param or POST body
    $secret = null;
    if ($method === 'POST') {
        $input = getJsonInput();
        $secret = $input['secret'] ?? null;
    }
    if (!$secret) {
        $secret = getQueryParam('secret');
    }

    // Simple protection — must match AUTH_SECRET
    if ($secret !== AUTH_SECRET) {
        jsonError('Unauthorized', 401);
    }

    $db = getDB();

    // Check if already seeded
    $stmt = $db->prepare("SELECT id FROM User WHERE username = ? LIMIT 1");
    $stmt->execute(['owner']);
    if ($stmt->fetch()) {
        // Return without jsonSuccess to match TS shape
        echo json_encode(['message' => 'Database already has an owner. Skipping seed.']);
        exit;
    }

    // ─── Create owner user ───
    $ownerId = generateId();
    $ownerHash = hashPassword('owner123');
    $stmt = $db->prepare(
        "INSERT INTO User (id, username, passwordHash, fullName, role, email, phone, permissions, createdAt, updatedAt)
         VALUES (?, 'owner', ?, 'System Owner', 'owner', 'owner@missanpro.com', '+254 700 000000', '{}', NOW(), NOW())"
    );
    $stmt->execute([$ownerId, $ownerHash]);

    // ─── Create subscription plans ───
    $plans = [
        ['One Month',   30,  500],
        ['Three Months', 90,  1200],
        ['Four Months', 120, 1500],
        ['Six Months',  180, 2000],
        ['One Year',    365, 3500],
    ];
    $planIds = [];
    $stmt = $db->prepare(
        "INSERT INTO SubscriptionPlan (id, name, durationDays, price, createdAt, updatedAt)
         VALUES (?, ?, ?, ?, NOW(), NOW())"
    );
    foreach ($plans as $plan) {
        $id = generateId();
        $stmt->execute([$id, $plan[0], $plan[1], $plan[2]]);
        $planIds[$plan[0]] = $id;
    }

    // ─── Create demo shop ───
    $shopId = generateId();
    $oneMonthPlanId = $planIds['One Month'] ?? null;
    $subEnd = date('Y-m-d H:i:s', time() + 30 * 24 * 60 * 60);
    $stmt = $db->prepare(
        "INSERT INTO Shop (id, name, location, phone, email, currency, subscriptionPlanId, subscriptionStart, subscriptionEnd, status, createdAt, updatedAt)
         VALUES (?, 'Demo Shop', 'Nairobi CBD', '+254 712 345678', 'demo@missanpro.com', 'KSh', ?, NOW(), ?, 'active', NOW(), NOW())"
    );
    $stmt->execute([$shopId, $oneMonthPlanId, $subEnd]);

    // ─── Create demo admin ───
    $adminId = generateId();
    $adminHash = hashPassword('admin123');
    $adminPerms = json_encode([
        'create_sale' => 1, 'edit_sale' => 1, 'delete_sale' => 1, 'view_all_sales' => 1,
        'add_product' => 1, 'edit_product' => 1, 'delete_product' => 1, 'view_low_stock' => 1, 'receive_stock' => 1,
        'create_credit_sale' => 1, 'edit_credit_record' => 1, 'delete_credit_record' => 1, 'record_credit_payment' => 1, 'view_credit_balances' => 1,
        'add_supplier' => 1, 'edit_supplier' => 1, 'delete_supplier' => 1, 'record_supplier_payment' => 1, 'view_supplier_balances' => 1,
        'add_expense' => 1, 'edit_expense' => 1, 'delete_expense' => 1, 'view_expense_report' => 1,
        'view_dashboard' => 1, 'view_daily_summary' => 1, 'view_sales_report' => 1, 'view_stock_report' => 1, 'view_credit_report' => 1, 'view_supplier_report' => 1, 'generate_report' => 1, 'generate_profit_loss_report' => 1,
        'create_sub_admin' => 1, 'edit_sub_admin' => 1, 'delete_sub_admin' => 1, 'create_admin' => 1, 'edit_admin' => 1, 'delete_admin' => 1, 'reset_passwords' => 1, 'edit_permissions' => 1, 'suspend_user' => 1,
        'change_shop_details' => 1, 'change_currency' => 1, 'customize_receipt' => 1, 'set_low_stock_threshold' => 1, 'backup_database' => 1,
    ]);
    $stmt = $db->prepare(
        "INSERT INTO User (id, username, passwordHash, fullName, role, shopId, permissions, createdAt, updatedAt)
         VALUES (?, 'admin', ?, 'Demo Admin', 'superadmin', ?, ?, NOW(), NOW())"
    );
    $stmt->execute([$adminId, $adminHash, $shopId, $adminPerms]);

    // ─── Create shop modules ───
    $modules = ['sales', 'stock', 'credit', 'suppliers', 'expenses', 'reports'];
    $stmt = $db->prepare(
        "INSERT INTO ShopModule (id, shopId, moduleName, enabled, createdAt, updatedAt)
         VALUES (?, ?, ?, 1, NOW(), NOW())"
    );
    foreach ($modules as $mod) {
        $stmt->execute([generateId(), $shopId, $mod]);
    }

    // ─── Add demo stock ───
    $stockItems = [
        ['Rice (2kg)',            150, 200, 50, 5],
        ['Sugar (1kg)',           120, 160, 30, 5],
        ['Cooking Oil (1L)',      180, 230, 25, 5],
        ['Maize Flour (2kg)',     100, 140, 40, 5],
        ['Bread',                  45,  60, 15, 5],
    ];
    $stmt = $db->prepare(
        "INSERT INTO Stock (id, shopId, name, buyingPrice, sellingPrice, quantity, threshold, createdAt, updatedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, NOW(), NOW())"
    );
    foreach ($stockItems as $item) {
        $stmt->execute([generateId(), $shopId, $item[0], $item[1], $item[2], $item[3], $item[4]]);
    }

    // Log credentials server-side only — never return in response
    error_log('[SEED] Database seeded. Owner: owner / owner123, Admin: admin / admin123');

    jsonSuccess(null, 200);
} catch (Throwable $e) {
    $msg = $e->getMessage();
    error_log("Seed error: {$msg}");
    http_response_code(500);
    echo json_encode(['error' => $msg]);
    exit;
}