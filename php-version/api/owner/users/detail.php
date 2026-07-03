<?php
/**
 * PUT /api/owner/users/{id} — Edit, suspend, activate, reset password, or reset permissions.
 */
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];

if ($method !== 'PUT') {
    jsonError('Method not allowed', 405);
}

function getDefaultPermissionsForRole(string $role): array {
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

try {
    $ownerUser = requireOwner();
    $db = getDB();

    $id = getQueryParam('id', '');
    if (!$id) { jsonError('User ID is required'); }

    $input = getJsonInput();
    $action = $input['action'] ?? '';

    $stmt = $db->prepare("SELECT id, username, fullName, email, phone, role, ownerType, permissions, shopId, suspended FROM User WHERE id = ?");
    $stmt->execute([$id]);
    $targetUser = $stmt->fetch();
    if (!$targetUser) { jsonError('User not found', 404); }

    if ($targetUser['id'] === $ownerUser['id']) {
        jsonError('Cannot modify your own account through this panel. Use Profile settings.', 403);
    }

    // ── Edit user ──
    if (!$action || $action === 'edit') {
        $updateFields = [];
        $updateValues = [];

        foreach (['fullName', 'email', 'phone'] as $field) {
            if (array_key_exists($field, $input)) {
                $updateFields[] = "{$field} = ?";
                $updateValues[] = $input[$field];
            }
        }

        if (isset($input['role'])) {
            $validRoles = ['owner', 'superadmin', 'admin', 'subadmin'];
            if (!in_array($input['role'], $validRoles)) { jsonError('Invalid role'); }
            $updateFields[] = "role = ?";
            $updateValues[] = $input['role'];
        }

        if (array_key_exists('shopId', $input)) {
            $role = $input['role'] ?? $targetUser['role'];
            if ($role === 'owner') {
                $updateFields[] = "shopId = NULL";
            } else {
                $updateFields[] = "shopId = ?";
                $updateValues[] = $input['shopId'] ?: null;
            }
        }

        if (array_key_exists('permissions', $input)) {
            $updateFields[] = "permissions = ?";
            $updateValues[] = is_string($input['permissions']) ? $input['permissions'] : json_encode($input['permissions']);
        }

        if (!empty($updateFields)) {
            $sql = "UPDATE User SET " . implode(', ', $updateFields) . ", updatedAt = NOW() WHERE id = ?";
            $updateValues[] = $id;
            $stmt = $db->prepare($sql);
            $stmt->execute($updateValues);
        }

        $stmt = $db->prepare("SELECT id, username, fullName, email, phone, role, ownerType, permissions, shopId, suspended FROM User WHERE id = ?");
        $stmt->execute([$id]);
        $updated = $stmt->fetch();

        logActivity($db, $updated['shopId'], $ownerUser['id'], 'update', "User \"{$targetUser['username']}\" updated (role: {$updated['role']})");

        jsonSuccess([
            'id' => $updated['id'], 'username' => $updated['username'],
            'fullName' => $updated['fullName'], 'email' => $updated['email'],
            'phone' => $updated['phone'], 'role' => $updated['role'],
            'shopId' => $updated['shopId'], 'suspended' => (bool) $updated['suspended'],
            'permissions' => json_decode($updated['permissions'] ?: '{}', true) ?: [],
        ]);
    }

    // ── Suspend user ──
    if ($action === 'suspend') {
        $stmt = $db->prepare("UPDATE User SET suspended = 1, updatedAt = NOW() WHERE id = ?");
        $stmt->execute([$id]);
        logActivity($db, $targetUser['shopId'], $ownerUser['id'], 'suspend', "User \"{$targetUser['username']}\" suspended");
        jsonSuccess(['id' => $id, 'username' => $targetUser['username'], 'suspended' => true]);
    }

    // ── Activate user ──
    if ($action === 'activate' || $action === 'unsuspend') {
        $stmt = $db->prepare("UPDATE User SET suspended = 0, updatedAt = NOW() WHERE id = ?");
        $stmt->execute([$id]);
        logActivity($db, $targetUser['shopId'], $ownerUser['id'], 'update', "User \"{$targetUser['username']}\" activated");
        jsonSuccess(['id' => $id, 'username' => $targetUser['username'], 'suspended' => false]);
    }

    // ── Reset password ──
    if ($action === 'reset_password') {
        $newPassword = $input['newPassword'] ?? '';
        if (!$newPassword) { jsonError('New password is required'); }

        $hashedPassword = hashPassword($newPassword);
        $stmt = $db->prepare("UPDATE User SET passwordHash = ?, updatedAt = NOW() WHERE id = ?");
        $stmt->execute([$hashedPassword, $id]);

        try {
            $stmt = $db->prepare("INSERT INTO TokenRevocation (id, userId, tokenIat, reason, createdAt) VALUES (?, ?, 0, 'password_change', NOW())");
            $stmt->execute([generateId(), $id]);
        } catch (Throwable $e) {}

        logActivity($db, $targetUser['shopId'], $ownerUser['id'], 'reset_password', "Password reset for user \"{$targetUser['username']}\"");
        jsonSuccess(['message' => 'Password reset successfully']);
    }

    // ── Reset permissions ──
    if ($action === 'reset_permissions') {
        $defaultPerms = getDefaultPermissionsForRole($targetUser['role']);
        $permJson = json_encode($defaultPerms);
        $stmt = $db->prepare("UPDATE User SET permissions = ?, updatedAt = NOW() WHERE id = ?");
        $stmt->execute([$permJson, $id]);

        logActivity($db, $targetUser['shopId'], $ownerUser['id'], 'update', "Permissions reset to defaults for user \"{$targetUser['username']}\"");
        jsonSuccess(['id' => $id, 'username' => $targetUser['username'], 'permissions' => $defaultPerms]);
    }

    jsonError('Invalid action');
} catch (Throwable $e) {
    error_log("Update user error: {$e->getMessage()}");
    jsonError('Failed to update user', 500);
}
