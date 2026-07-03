<?php
require_once __DIR__ . '/../../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];
$user = authenticate();
if (!$user) jsonError('Unauthorized', 401);

$db = getDB();

// Extract ID from path
$id = getQueryParam('id');

// ═══════════════════════════════════════════════════
// GET - Fetch single supplier
// ═══════════════════════════════════════════════════
if ($method === 'GET') {
    if (!$id) jsonError('id is required');

    $stmt = $db->prepare("SELECT * FROM Supplier WHERE id = ?");
    $stmt->execute([$id]);
    $s = $stmt->fetch();
    if (!$s) jsonError('Supplier not found', 404);

    if (!userHasShopAccess($user, $s['shopId'])) jsonError('Access denied', 403);

    // Fetch payments
    $pStmt = $db->prepare("SELECT id, amount, deductFromSales, date FROM SupplierPayment WHERE supplierId = ? ORDER BY date DESC");
    $pStmt->execute([$id]);
    $payments = $pStmt->fetchAll();

    jsonSuccess([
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
    ]);
}

// ═══════════════════════════════════════════════════
// PUT - Update supplier
// ═══════════════════════════════════════════════════
if ($method === 'PUT') {
    if (!hasPermission($user, 'edit_supplier') && $user['role'] !== 'owner' && $user['role'] !== 'superadmin') {
        jsonError('Permission denied: cannot edit suppliers', 403);
    }

    if (!$id) jsonError('id is required');

    $body = getJsonInput();
    $supplierName = $body['supplierName'] ?? null;
    $itemSource = $body['itemSource'] ?? null;
    $itemName = $body['itemName'] ?? null;
    $quantity = $body['quantity'] ?? null;
    $costPerUnit = $body['costPerUnit'] ?? null;
    $totalCost = $body['totalCost'] ?? null;
    $amountPaid = $body['amountPaid'] ?? null;

    $stmt = $db->prepare("SELECT * FROM Supplier WHERE id = ?");
    $stmt->execute([$id]);
    $existing = $stmt->fetch();
    if (!$existing) jsonError('Supplier not found', 404);

    if (!userHasShopAccess($user, $existing['shopId'])) jsonError('Access denied', 403);

    // Calculate cost and paid
    $cost = $totalCost !== null ? (float)$totalCost : (float)$existing['totalCost'];
    $paid = $amountPaid !== null ? (float)$amountPaid : (float)$existing['amountPaid'];

    $sets = [];
    $updateParams = [];

    if ($supplierName !== null) { $sets[] = "supplierName = ?"; $updateParams[] = $supplierName; }
    if ($itemSource !== null) { $sets[] = "itemSource = ?"; $updateParams[] = $itemSource; }
    if ($itemName !== null) { $sets[] = "itemName = ?"; $updateParams[] = $itemName; }
    if ($quantity !== null) { $sets[] = "quantity = ?"; $updateParams[] = (float)$quantity; }
    if ($costPerUnit !== null) { $sets[] = "costPerUnit = ?"; $updateParams[] = (float)$costPerUnit; }
    if ($totalCost !== null) { $sets[] = "totalCost = ?"; $updateParams[] = $cost; }
    if ($amountPaid !== null) { $sets[] = "amountPaid = ?"; $updateParams[] = $paid; }
    $sets[] = "balance = ?";
    $updateParams[] = $cost - $paid;
    $sets[] = "updatedAt = NOW()";

    $sql = "UPDATE Supplier SET " . implode(', ', $sets) . " WHERE id = ?";
    $updateParams[] = $id;
    $db->prepare($sql)->execute($updateParams);

    logActivity($db, $existing['shopId'], $user['id'], 'edit_supplier',
        "Updated supplier: " . ($supplierName ?? $existing['supplierName']));

    // Fetch updated record
    $stmt = $db->prepare("SELECT * FROM Supplier WHERE id = ?");
    $stmt->execute([$id]);
    $s = $stmt->fetch();

    jsonSuccess([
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
    ]);
}

// ═══════════════════════════════════════════════════
// DELETE - Delete supplier
// ═══════════════════════════════════════════════════
if ($method === 'DELETE') {
    if (!hasPermission($user, 'delete_supplier') && $user['role'] !== 'owner') {
        jsonError('No permission to delete suppliers', 403);
    }

    $shopId = getQueryParam('shopId');

    if (!$id || !$shopId) jsonError('Missing required fields: id, shopId');
    if (!userHasShopAccess($user, $shopId)) jsonError('Access denied to this shop', 403);

    $stmt = $db->prepare("SELECT * FROM Supplier WHERE id = ? AND shopId = ?");
    $stmt->execute([$id, $shopId]);
    $existing = $stmt->fetch();
    if (!$existing) jsonError('Supplier not found', 404);

    // Reverse stock if itemSource=stock
    if ($existing['itemSource'] === 'stock') {
        $sStmt = $db->prepare("SELECT id, quantity FROM Stock WHERE shopId = ? AND name = ? LIMIT 1");
        $sStmt->execute([$shopId, $existing['itemName']]);
        $stockItem = $sStmt->fetch();
        if ($stockItem) {
            $newQty = max(0, (float)$stockItem['quantity'] - (float)$existing['quantity']);
            $db->prepare("UPDATE Stock SET quantity = ? WHERE id = ?")->execute([$newQty, $stockItem['id']]);
        }
    }

    // Snapshot for Recovery Bin
    try {
        $pStmt = $db->prepare("SELECT * FROM SupplierPayment WHERE supplierId = ?");
        $pStmt->execute([$id]);
        $payments = $pStmt->fetchAll();

        $snapshotData = [
            'id' => $existing['id'],
            'shopId' => $existing['shopId'],
            'supplierName' => $existing['supplierName'],
            'itemSource' => $existing['itemSource'],
            'itemName' => $existing['itemName'],
            'quantity' => (float)$existing['quantity'],
            'costPerUnit' => (float)$existing['costPerUnit'],
            'totalCost' => (float)$existing['totalCost'],
            'amountPaid' => (float)$existing['amountPaid'],
            'balance' => (float)$existing['balance'],
            'date' => (new DateTime($existing['date']))->format('c'),
            'updatedAt' => (new DateTime($existing['updatedAt']))->format('c'),
            'payments' => array_map(function ($p) {
                return [
                    'id' => $p['id'], 'shopId' => $p['shopId'],
                    'supplierId' => $p['supplierId'], 'amount' => (float)$p['amount'],
                    'paymentMode' => $p['paymentMode'],
                    'deductFromSales' => (bool)$p['deductFromSales'],
                    'recordedBy' => $p['recordedBy'],
                    'recordedByName' => $p['recordedByName'],
                    'date' => (new DateTime($p['date']))->format('c'),
                ];
            }, $payments),
        ];

        snapshotForRecovery($db, $shopId, 'supplier', $id, $snapshotData, $user['id'], $user['fullName'] ?: $user['username']);
    } catch (Throwable $err) {
        error_log('Failed to snapshot supplier for recovery: ' . $err->getMessage());
    }

    // Delete related payments first
    $db->prepare("DELETE FROM SupplierPayment WHERE supplierId = ?")->execute([$id]);
    $db->prepare("DELETE FROM Supplier WHERE id = ?")->execute([$id]);

    logActivity($db, $shopId, $user['id'], 'delete_supplier',
        "Supplier deleted: {$existing['supplierName']} - {$existing['itemName']}");

    jsonSuccess(['message' => 'Supplier deleted']);
}

jsonError('Method not allowed', 405);