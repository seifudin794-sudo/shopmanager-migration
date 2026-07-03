<?php
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];
$user = authenticate();
if (!$user) jsonError('Unauthorized', 401);

$db = getDB();

// ═══════════════════════════════════════════════════
// GET - List suppliers
// ═══════════════════════════════════════════════════
if ($method === 'GET') {
    $shopId = getQueryParam('shopId');

    if (!$shopId) jsonError('shopId is required');
    if (!userHasShopAccess($user, $shopId)) jsonError('Access denied to this shop', 403);
    if (!hasPermission($user, 'view_supplier_balances') && $user['role'] !== 'owner') {
        jsonError('No permission to view supplier records', 403);
    }

    $page = max(1, (int)getQueryParam('page', '1'));
    $limit = min(1000, (int)getQueryParam('limit', '500'));
    $offset = ($page - 1) * $limit;

    $stmt = $db->prepare("SELECT * FROM Supplier WHERE shopId = ? ORDER BY date DESC LIMIT ? OFFSET ?");
    $stmt->execute([$shopId, $limit, $offset]);
    $suppliers = $stmt->fetchAll();

    $data = [];
    foreach ($suppliers as $s) {
        $pStmt = $db->prepare("SELECT id, amount, deductFromSales, date FROM SupplierPayment WHERE supplierId = ? ORDER BY date DESC");
        $pStmt->execute([$s['id']]);
        $payments = $pStmt->fetchAll();

        $data[] = [
            'id' => $s['id'],
            'shopId' => $s['shopId'],
            'supplierName' => $s['supplierName'],
            'itemSource' => $s['itemSource'],
            'itemName' => $s['itemName'],
            'quantity' => (float)$s['quantity'],
            'costPerUnit' => (float)$s['costPerUnit'],
            'totalCost' => (float)$s['totalCost'],
            'amountPaid' => (float)$s['amountPaid'],
            'balance' => (float)$s['balance'],
            'date' => formatDateFromDB($s['date']),
            'updatedAt' => formatDateFromDB($s['updatedAt']),
            'payments' => array_map(function ($p) {
                return [
                    'id' => $p['id'],
                    'amount' => (float)$p['amount'],
                    'deductFromSales' => (bool)$p['deductFromSales'],
                    'date' => formatDateFromDB($p['date']),
                ];
            }, $payments),
        ];
    }

    jsonSuccess($data);
}

// ═══════════════════════════════════════════════════
// POST - Create supplier
// ═══════════════════════════════════════════════════
if ($method === 'POST') {
    if (!hasPermission($user, 'add_supplier') && $user['role'] !== 'owner') {
        jsonError('No permission to add suppliers', 403);
    }

    $body = getJsonInput();
    requireParams($body, ['shopId', 'supplierName', 'itemName', 'totalCost']);

    $shopId = $body['shopId'];
    $supplierName = $body['supplierName'];
    $itemSource = $body['itemSource'] ?? 'stock';
    $itemName = $body['itemName'];
    $quantity = (float)($body['quantity'] ?? 1);
    $costPerUnit = (float)($body['costPerUnit'] ?? 0);
    $totalCost = (float)$body['totalCost'];
    $amountPaid = (float)($body['amountPaid'] ?? 0);
    $balance = $totalCost - $amountPaid;

    if (!userHasShopAccess($user, $shopId)) jsonError('Access denied to this shop', 403);

    $id = generateId();
    $stmt = $db->prepare(
        "INSERT INTO Supplier (id, shopId, supplierName, itemSource, itemName, quantity, costPerUnit, totalCost, amountPaid, balance)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    );
    $stmt->execute([$id, $shopId, $supplierName, $itemSource, $itemName, $quantity, $costPerUnit, $totalCost, $amountPaid, $balance]);

    // If itemSource=stock, add stock quantity and create StockHistory
    if ($itemSource === 'stock') {
        // Check if stock item already exists for this item name in the shop
        $sStmt = $db->prepare("SELECT id, quantity FROM Stock WHERE shopId = ? AND name = ? LIMIT 1");
        $sStmt->execute([$shopId, $itemName]);
        $existingStock = $sStmt->fetch();

        if ($existingStock) {
            $newQty = (float)$existingStock['quantity'] + $quantity;
            $db->prepare("UPDATE Stock SET quantity = ? WHERE id = ?")->execute([$newQty, $existingStock['id']]);
            // Create stock history
            $histId = generateId();
            $db->prepare(
                "INSERT INTO StockHistory (id, stockId, shopId, type, quantity, previousQuantity, newQuantity, description, recordedBy, recordedByName)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
            )->execute([
                $histId, $existingStock['id'], $shopId, 'supplier_add',
                $quantity, (float)$existingStock['quantity'], $newQty,
                "Supplier: {$supplierName}", $user['id'], $user['fullName'] ?: $user['username'],
            ]);
        }
    }

    logActivity($db, $shopId, $user['id'], 'add_supplier',
        "Added supplier: {$supplierName} - {$itemName} (cost: {$totalCost})");

    jsonSuccess([
        'id' => $id,
        'shopId' => $shopId,
        'supplierName' => $supplierName,
        'itemSource' => $itemSource,
        'itemName' => $itemName,
        'quantity' => $quantity,
        'costPerUnit' => $costPerUnit,
        'totalCost' => $totalCost,
        'amountPaid' => $amountPaid,
        'balance' => $balance,
        'date' => (new DateTime())->format('c'),
    ], 201);
}

jsonError('Method not allowed', 405);