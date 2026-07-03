<?php
/**
 * GET   /api/shop/management — Get shop details + modules
 * PUT   /api/shop/management — Update shop details
 * PATCH /api/shop/management — Reset receipt counter
 */
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];

// ═══════════════════════════════════════════════════════════════════════════
// GET — Shop details + enabled modules
// ═══════════════════════════════════════════════════════════════════════════
if ($method === 'GET') {
    $user = authenticate();
    if (!$user) jsonError('Unauthorized', 401);

    $shopId = getQueryParam('shopId');
    if (!$shopId) jsonError('shopId is required');
    if (!userHasShopAccess($user, $shopId)) jsonError('Access denied to this shop', 403);

    try {
        $db = getDB();

        $stmt = $db->prepare("SELECT * FROM Shop WHERE id = ?");
        $stmt->execute([$shopId]);
        $shop = $stmt->fetch();
        if (!$shop) jsonError('Shop not found', 404);

        // Fetch modules
        $stmt = $db->prepare("SELECT id, moduleName, enabled FROM ShopModule WHERE shopId = ?");
        $stmt->execute([$shopId]);
        $modules = $stmt->fetchAll();

        // Fetch receipt counter (may not exist)
        $receiptPrefix = '';
        $receiptCounter = 0;
        try {
            $stmt = $db->prepare("SELECT prefix, counter FROM ReceiptCounter WHERE shopId = ?");
            $stmt->execute([$shopId]);
            $rc = $stmt->fetch();
            if ($rc) {
                $receiptPrefix = $rc['prefix'];
                $receiptCounter = (int)$rc['counter'];
            }
        } catch (Throwable $e) { /* table may not exist */ }

        // Fetch plan
        $plan = null;
        if ($shop['subscriptionPlanId']) {
            $stmt = $db->prepare("SELECT name, durationDays FROM SubscriptionPlan WHERE id = ?");
            $stmt->execute([$shop['subscriptionPlanId']]);
            $planRow = $stmt->fetch();
            if ($planRow) {
                $plan = ['name' => $planRow['name'], 'durationDays' => (int)$planRow['durationDays']];
            }
        }

        jsonSuccess([
            'id'                => $shop['id'],
            'name'              => $shop['name'],
            'country'           => $shop['country'] ?? '',
            'city'              => $shop['city'] ?? '',
            'location'          => $shop['location'] ?? '',
            'subLocation'       => $shop['subLocation'] ?? '',
            'category'          => $shop['category'] ?? '',
            'phone'             => $shop['phone'] ?? '',
            'email'             => $shop['email'] ?? '',
            'currency'          => $shop['currency'] ?? 'KSh',
            'receiptFooter'     => $shop['receiptFooter'] ?? '',
            'receiptFormat'     => $shop['receiptFormat'] ?? '',
            'receiptHeader'     => $shop['receiptHeader'] ?? '',
            'receiptMessage'    => $shop['receiptMessage'] ?? '',
            'showPhoneOnReceipt'=> (bool)$shop['showPhoneOnReceipt'],
            'showEmailOnReceipt'=> (bool)$shop['showEmailOnReceipt'],
            'logoUrl'           => $shop['logoUrl'] ?? '',
            'lowStockThreshold' => (int)$shop['lowStockThreshold'],
            'status'            => $shop['status'],
            'subscriptionPlanId'=> $shop['subscriptionPlanId'],
            'subscriptionStart' => formatDateFromDB($shop['subscriptionStart']),
            'subscriptionEnd'   => formatDateFromDB($shop['subscriptionEnd']),
            'subscriptionGraceEnd' => formatDateFromDB($shop['subscriptionGraceEnd']),
            'plan'              => $plan,
            'modules'           => $modules,
            'createdAt'         => formatDateFromDB($shop['createdAt']),
            'updatedAt'         => formatDateFromDB($shop['updatedAt']),
            'receiptPrefix'     => $receiptPrefix,
            'receiptCounter'    => $receiptCounter,
        ]);
    } catch (Throwable $e) {
        error_log('Get shop error: ' . $e->getMessage());
        jsonError('Internal server error', 500);
    }
    exit;
}

// ═══════════════════════════════════════════════════════════════════════════
// PUT — Update shop details
// ═══════════════════════════════════════════════════════════════════════════
if ($method === 'PUT') {
    $user = authenticate();
    if (!$user) jsonError('Unauthorized', 401);

    if (!hasPermission($user, 'change_shop_details') && $user['role'] !== 'owner') {
        jsonError('No permission to change shop details', 403);
    }

    $input = getJsonInput();
    $shopId = $input['shopId'] ?? '';
    if (!$shopId) jsonError('shopId is required');
    if (!userHasShopAccess($user, $shopId)) jsonError('Access denied to this shop', 403);

    $db = getDB();

    $stmt = $db->prepare("SELECT * FROM Shop WHERE id = ?");
    $stmt->execute([$shopId]);
    $shop = $stmt->fetch();
    if (!$shop) jsonError('Shop not found', 404);

    $updateFields = [];
    $params = [];
    $changedKeys = [];

    $simpleFields = ['name', 'country', 'city', 'location', 'subLocation', 'category', 'phone', 'email', 'logoUrl'];
    foreach ($simpleFields as $field) {
        if (isset($input[$field])) {
            $updateFields[] = "`{$field}` = ?";
            $params[] = $input[$field];
            $changedKeys[] = $field;
        }
    }

    // Currency — special permission
    if (isset($input['currency'])) {
        if (!hasPermission($user, 'change_currency') && $user['role'] !== 'owner') {
            jsonError('No permission to change currency', 403);
        }
        $updateFields[] = '`currency` = ?';
        $params[] = $input['currency'];
        $changedKeys[] = 'currency';
    }

    // Receipt fields — customize_receipt permission
    $receiptFields = ['receiptFooter', 'receiptFormat', 'receiptHeader', 'receiptMessage'];
    foreach ($receiptFields as $field) {
        if (isset($input[$field])) {
            if (!hasPermission($user, 'customize_receipt') && $user['role'] !== 'owner') {
                jsonError('No permission to customize receipt', 403);
            }
            $updateFields[] = "`{$field}` = ?";
            $params[] = $input[$field];
            $changedKeys[] = $field;
        }
    }

    // Low stock threshold — special permission
    if (isset($input['lowStockThreshold'])) {
        if (!hasPermission($user, 'set_low_stock_threshold') && $user['role'] !== 'owner') {
            jsonError('No permission to set low stock threshold', 403);
        }
        $updateFields[] = '`lowStockThreshold` = ?';
        $params[] = (int)$input['lowStockThreshold'];
        $changedKeys[] = 'lowStockThreshold';
    }

    // Boolean fields
    if (isset($input['showPhoneOnReceipt'])) {
        $updateFields[] = '`showPhoneOnReceipt` = ?';
        $params[] = (int)(bool)$input['showPhoneOnReceipt'];
        $changedKeys[] = 'showPhoneOnReceipt';
    }
    if (isset($input['showEmailOnReceipt'])) {
        $updateFields[] = '`showEmailOnReceipt` = ?';
        $params[] = (int)(bool)$input['showEmailOnReceipt'];
        $changedKeys[] = 'showEmailOnReceipt';
    }

    if (empty($updateFields)) jsonError('No changes provided');

    $updateFields[] = '`updatedAt` = NOW()';
    $params[] = $shopId;

    $stmt = $db->prepare("UPDATE Shop SET " . implode(', ', $updateFields) . " WHERE id = ?");
    $stmt->execute($params);

    // Handle modules array
    if (isset($input['modules']) && is_array($input['modules'])) {
        foreach ($input['modules'] as $mod) {
            $moduleName = $mod['moduleName'] ?? $mod;
            $enabled = (int)(bool)($mod['enabled'] ?? true);

            $stmt = $db->prepare(
                "INSERT INTO ShopModule (id, shopId, moduleName, enabled, createdAt, updatedAt)
                 VALUES (?, ?, ?, ?, NOW(), NOW())
                 ON DUPLICATE KEY UPDATE enabled = VALUES(enabled), updatedAt = NOW()"
            );
            $stmt->execute([generateId(), $shopId, $moduleName, $enabled]);
        }
    }

    // Save receipt prefix to ReceiptCounter
    if (isset($input['receiptPrefix'])) {
        try {
            $stmt = $db->prepare(
                "INSERT INTO ReceiptCounter (id, shopId, prefix, counter, lastReset, createdAt, updatedAt)
                 VALUES (?, ?, ?, 0, NOW(), NOW(), NOW())
                 ON DUPLICATE KEY UPDATE prefix = VALUES(prefix), updatedAt = NOW()"
            );
            $stmt->execute([generateId(), $shopId, (string)$input['receiptPrefix']]);
        } catch (Throwable $e) { /* table may not exist */ }
    }

    // Re-fetch updated shop
    $stmt = $db->prepare("SELECT * FROM Shop WHERE id = ?");
    $stmt->execute([$shopId]);
    $updated = $stmt->fetch();

    logActivity($db, $shopId, $user['id'], 'change_shop_details',
        "Updated shop details: " . implode(', ', $changedKeys));

    jsonSuccess([
        'id'                => $updated['id'],
        'name'              => $updated['name'],
        'country'           => $updated['country'] ?? '',
        'city'              => $updated['city'] ?? '',
        'location'          => $updated['location'] ?? '',
        'subLocation'       => $updated['subLocation'] ?? '',
        'category'          => $updated['category'] ?? '',
        'phone'             => $updated['phone'] ?? '',
        'email'             => $updated['email'] ?? '',
        'currency'          => $updated['currency'] ?? 'KSh',
        'receiptFooter'     => $updated['receiptFooter'] ?? '',
        'receiptFormat'     => $updated['receiptFormat'] ?? '',
        'receiptHeader'     => $updated['receiptHeader'] ?? '',
        'receiptMessage'    => $updated['receiptMessage'] ?? '',
        'showPhoneOnReceipt'=> (bool)$updated['showPhoneOnReceipt'],
        'showEmailOnReceipt'=> (bool)$updated['showEmailOnReceipt'],
        'logoUrl'           => $updated['logoUrl'] ?? '',
        'lowStockThreshold' => (int)$updated['lowStockThreshold'],
        'status'            => $updated['status'],
        'updatedAt'         => formatDateFromDB($updated['updatedAt']),
    ]);
    exit;
}

// ═══════════════════════════════════════════════════════════════════════════
// PATCH — Reset receipt counter to 0
// ═══════════════════════════════════════════════════════════════════════════
if ($method === 'PATCH') {
    $user = authenticate();
    if (!$user) jsonError('Unauthorized', 401);

    $input = getJsonInput();
    $shopId = $input['shopId'] ?? '';
    if (!$shopId) jsonError('shopId is required');

    if (!hasPermission($user, 'change_shop_details') && $user['role'] !== 'owner') {
        jsonError('No permission', 403);
    }
    if (!userHasShopAccess($user, $shopId)) jsonError('Access denied', 403);

    try {
        $db = getDB();
        $prefix = '';
        try {
            $stmt = $db->prepare(
                "INSERT INTO ReceiptCounter (id, shopId, counter, lastReset, createdAt, updatedAt)
                 VALUES (?, ?, 0, NOW(), NOW(), NOW())
                 ON DUPLICATE KEY UPDATE counter = 0, lastReset = NOW(), updatedAt = NOW()"
            );
            $stmt->execute([generateId(), $shopId]);
            $stmt = $db->prepare("SELECT prefix, counter FROM ReceiptCounter WHERE shopId = ?");
            $stmt->execute([$shopId]);
            $rc = $stmt->fetch();
            if ($rc) $prefix = $rc['prefix'];
        } catch (Throwable $e) { /* table may not exist */ }

        jsonSuccess(['prefix' => $prefix, 'counter' => 0]);
    } catch (Throwable $e) {
        error_log('Reset counter error: ' . $e->getMessage());
        jsonError('Internal server error', 500);
    }
    exit;
}

jsonError('Method not allowed', 405);