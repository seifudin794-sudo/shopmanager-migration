<?php
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];
$user = authenticate();

if (!$user) {
    jsonError('Unauthorized', 401);
}

$db = getDB();

/**
 * Calculate expiry reminder date from expiry date and reminder setting
 */
function computeReminderDate(?string $expiryDate, ?string $expiryReminder, ?string $expiryReminderDate): ?string {
    if (!$expiryDate || !$expiryReminder) return null;

    $reminderMs = [
        '1_week'   => 7 * 24 * 60 * 60,
        '2_weeks'  => 14 * 24 * 60 * 60,
        '3_weeks'  => 21 * 24 * 60 * 60,
        '1_month'  => 30 * 24 * 60 * 60,
        '3_months' => 90 * 24 * 60 * 60,
    ];

    if ($expiryReminder === 'custom' && $expiryReminderDate) {
        return $expiryReminderDate;
    }

    if (isset($reminderMs[$expiryReminder])) {
        $expTs = strtotime($expiryDate);
        return date('Y-m-d H:i:s', $expTs - $reminderMs[$expiryReminder]);
    }

    return null;
}

try {
    // ════════════════════════════════════════════════════════════════════
    // GET: List stock items for shop
    // ════════════════════════════════════════════════════════════════════
    if ($method === 'GET') {
        $shopId = getQueryParam('shopId');
        $search = getQueryParam('search');

        $page = max(1, (int)(getQueryParam('page') ?: '1'));
        $limit = min(1000, (int)(getQueryParam('limit') ?: '500'));
        $offset = ($page - 1) * $limit;

        if (!$shopId) {
            jsonError('shopId is required');
        }

        if (!userHasShopAccess($user, $shopId)) {
            jsonError('Access denied to this shop', 403);
        }

        $where = ['shopId = ?'];
        $params = [$shopId];

        if ($search) {
            $where[] = 'name LIKE ?';
            $params[] = "%{$search}%";
        }

        $whereClause = implode(' AND ', $where);
        $params[] = $limit;
        $params[] = $offset;

        $sql = "SELECT * FROM Stock WHERE {$whereClause} ORDER BY dateAdded DESC LIMIT ? OFFSET ?";
        $stmt = $db->prepare($sql);
        $stmt->execute($params);
        $stock = $stmt->fetchAll();

        $data = array_map(function ($s) {
            return [
                'id' => $s['id'],
                'shopId' => $s['shopId'],
                'name' => $s['name'],
                'buyingPrice' => (float)$s['buyingPrice'],
                'sellingPrice' => (float)$s['sellingPrice'],
                'quantity' => (float)$s['quantity'],
                'threshold' => (float)$s['threshold'],
                'expiryDate' => $s['expiryDate'] ? formatDateFromDB($s['expiryDate']) : null,
                'expiryReminder' => $s['expiryReminder'] ?? '',
                'expiryReminderDate' => $s['expiryReminderDate'] ? formatDateFromDB($s['expiryReminderDate']) : null,
                'dateAdded' => formatDateFromDB($s['dateAdded']),
                'updatedAt' => formatDateFromDB($s['updatedAt']),
            ];
        }, $stock);

        jsonSuccess($data);
    }

    // ════════════════════════════════════════════════════════════════════
    // POST: Create stock item
    // ════════════════════════════════════════════════════════════════════
    if ($method === 'POST') {
        $input = getJsonInput();
        $shopId = $input['shopId'] ?? '';
        $name = $input['name'] ?? '';
        $buyingPrice = $input['buyingPrice'] ?? null;
        $sellingPrice = $input['sellingPrice'] ?? null;
        $quantity = $input['quantity'] ?? null;
        $threshold = $input['threshold'] ?? 5;
        $expiryDate = $input['expiryDate'] ?? null;
        $expiryReminder = $input['expiryReminder'] ?? '';
        $expiryReminderDate = $input['expiryReminderDate'] ?? null;

        if (!$shopId || !$name || $buyingPrice === null || $sellingPrice === null || $quantity === null) {
            jsonError('Missing required fields');
        }

        if (!userHasShopAccess($user, $shopId)) {
            jsonError('Access denied to this shop', 403);
        }

        if (!hasPermission($user, 'add_product') && $user['role'] !== 'owner') {
            jsonError('Permission denied', 403);
        }

        // Calculate expiry reminder date
        $computedReminderDate = computeReminderDate($expiryDate, $expiryReminder, $expiryReminderDate);

        $stockId = generateId();
        $stmt = $db->prepare(
            "INSERT INTO Stock (id, shopId, name, buyingPrice, sellingPrice, quantity, threshold, expiryDate, expiryReminder, expiryReminderDate, dateAdded, createdAt, updatedAt)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW(), NOW())"
        );
        $stmt->execute([
            $stockId, $shopId, $name, (float)$buyingPrice, (float)$sellingPrice,
            (float)$quantity, (float)$threshold, $expiryDate ?: null,
            $expiryReminder, $computedReminderDate,
        ]);

        // Create stock history "addition" entry
        $stmt = $db->prepare(
            "INSERT INTO StockHistory (id, shopId, stockId, action, quantity, previousValues, details, date)
             VALUES (?, ?, ?, 'addition', ?, '', ?, NOW())"
        );
        $expiryNote = $expiryDate ? ", expires: " . (new DateTime($expiryDate))->format('M j, Y') : '';
        $stmt->execute([
            generateId(),
            $shopId,
            $stockId,
            (float)$quantity,
            "Added {$quantity} units of {$name} at buying price {$buyingPrice}{$expiryNote}",
        ]);

        logActivity($db, $shopId, $user['id'], 'add_product',
            "Added stock item: {$name} (qty: {$quantity})");

        jsonSuccess([
            'id' => $stockId,
            'shopId' => $shopId,
            'name' => $name,
            'buyingPrice' => (float)$buyingPrice,
            'sellingPrice' => (float)$sellingPrice,
            'quantity' => (float)$quantity,
            'threshold' => (float)$threshold,
            'expiryDate' => $expiryDate ? formatDateFromDB($expiryDate) : null,
            'expiryReminder' => $expiryReminder,
            'expiryReminderDate' => $computedReminderDate ? formatDateFromDB($computedReminderDate) : null,
            'dateAdded' => (new DateTime('now', new DateTimeZone('UTC')))->format('c'),
        ], 201);
    }

} catch (Throwable $error) {
    error_log('Stock endpoint error: ' . $error->getMessage());
    jsonError('Internal server error', 500);
}