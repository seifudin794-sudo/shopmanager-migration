<?php
/**
 * GET  /api/owner/owners — List all owners (full & sub). Only full owners can access.
 * POST /api/owner/owners — Create a new owner (full or sub).
 */
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];

// ══════════════════════════════════════════════════════════════
// GET — List owners
// ══════════════════════════════════════════════════════════════
if ($method === 'GET') {
    try {
        $user = requireOwner();
        if (($user['ownerType'] ?? '') !== 'full') {
            jsonError('Forbidden: Only full owners can manage owners', 403);
        }

        $db = getDB();

        $stmt = $db->prepare(
            "SELECT u.id, u.username, u.fullName, u.email, u.phone, u.ownerType, u.suspended, u.shopId, u.createdAt
             FROM User u WHERE u.role = 'owner' ORDER BY u.createdAt DESC"
        );
        $stmt->execute();
        $owners = $stmt->fetchAll();

        $result = [];
        foreach ($owners as $o) {
            $stmt = $db->prepare("SELECT s.id, s.name, s.status FROM ShopUser su JOIN Shop s ON su.shopId = s.id WHERE su.userId = ?");
            $stmt->execute([$o['id']]);
            $shops = $stmt->fetchAll();

            $result[] = [
                'id' => $o['id'],
                'username' => $o['username'],
                'fullName' => $o['fullName'],
                'email' => $o['email'],
                'phone' => $o['phone'],
                'ownerType' => $o['ownerType'] ?: 'full',
                'suspended' => (bool) $o['suspended'],
                'shopId' => $o['shopId'],
                'shopCount' => count($shops),
                'shops' => $shops,
                'createdAt' => formatDateFromDB($o['createdAt']),
            ];
        }

        jsonSuccess($result);
    } catch (Throwable $e) {
        error_log("Fetch owners error: {$e->getMessage()}");
        jsonError('Failed to fetch owners', 500);
    }
}

// ══════════════════════════════════════════════════════════════
// POST — Create owner
// ══════════════════════════════════════════════════════════════
elseif ($method === 'POST') {
    try {
        $actingUser = requireOwner();
        if (($actingUser['ownerType'] ?? '') !== 'full') {
            jsonError('Forbidden: Only full owners can create owners', 403);
        }

        $db = getDB();
        $input = getJsonInput();

        $username = strtolower(trim($input['username'] ?? ''));
        $password = $input['password'] ?? '';
        $fullName = trim($input['fullName'] ?? '');
        $email = $input['email'] ?? '';
        $phone = $input['phone'] ?? '';
        $ownerType = $input['ownerType'] ?? 'full';
        $shopIds = $input['shopIds'] ?? [];

        if (!$username || strlen($username) < 1 || strlen($username) > 50) {
            jsonError('Username is required (1-50 characters)');
        }
        if (strlen($password) < 6) {
            jsonError('Password must be at least 6 characters');
        }
        if (!$fullName) {
            jsonError('Full name is required');
        }
        if (!in_array($ownerType, ['full', 'sub'])) {
            jsonError('ownerType must be "full" or "sub"');
        }

        $stmt = $db->prepare("SELECT id FROM User WHERE username = ?");
        $stmt->execute([$username]);
        if ($stmt->fetch()) { jsonError('Username already exists', 409); }

        $validatedShopIds = [];
        if (is_array($shopIds) && count($shopIds) > 0) {
            if ($ownerType !== 'sub') {
                jsonError('Shop assignment is only available for sub owners');
            }
            $placeholders = implode(',', array_fill(0, count($shopIds), '?'));
            $stmt = $db->prepare("SELECT id FROM Shop WHERE id IN ({$placeholders})");
            $stmt->execute(array_values($shopIds));
            $validatedShopIds = array_column($stmt->fetchAll(), 'id');
        }

        $hashedPassword = hashPassword($password);
        $userId = generateId();

        // Default owner permissions (all enabled)
        $ownerPerms = json_encode([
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
        ]);

        $stmt = $db->prepare("INSERT INTO User (id, username, passwordHash, fullName, email, phone, role, ownerType, permissions, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, 'owner', ?, ?, NOW(), NOW())");
        $stmt->execute([$userId, $username, $hashedPassword, $fullName, $email ?: '', $phone ?: '', $ownerType, $ownerPerms]);

        if (!empty($validatedShopIds)) {
            $stmt = $db->prepare("INSERT INTO ShopUser (id, userId, shopId, createdAt) VALUES (?, ?, ?, NOW())");
            foreach ($validatedShopIds as $sid) {
                $stmt->execute([generateId(), $userId, $sid]);
            }
            $stmt = $db->prepare("UPDATE User SET shopId = ?, updatedAt = NOW() WHERE id = ?");
            $stmt->execute([$validatedShopIds[0], $userId]);
        }

        logActivity($db, null, $actingUser['id'], 'create_owner',
            "Created {$ownerType} owner \"{$username}\" ({$fullName}) with " . count($validatedShopIds) . " shop(s) assigned");

        jsonSuccess([
            'id' => $userId, 'username' => $username, 'fullName' => $fullName,
            'email' => $email ?: '', 'phone' => $phone ?: '',
            'ownerType' => $ownerType, 'shopCount' => count($validatedShopIds),
        ], 201);
    } catch (Throwable $e) {
        error_log("Create owner error: {$e->getMessage()}");
        jsonError('Failed to create owner', 500);
    }
} else {
    jsonError('Method not allowed', 405);
}
