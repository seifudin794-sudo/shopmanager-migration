<?php
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];
$user = authenticate();

if (!$user) {
    jsonError('Unauthorized', 401);
}

$id = getQueryParam('id');

if (!$id) {
    jsonError('id is required');
}

$db = getDB();

/**
 * Calculate expiry reminder date from expiry date and reminder setting
 */
function computeReminderDateDetail(?string $expiryDate, ?string $expiryReminder, ?string $expiryReminderDate): ?string {
    if (!$expiryDate || !$expiryReminder) return null;

    $reminderSecs = [
        '1_week'   => 7 * 24 * 60 * 60,
        '2_weeks'  => 14 * 24 * 60 * 60,
        '3_weeks'  => 21 * 24 * 60 * 60,
        '1_month'  => 30 * 24 * 60 * 60,
        '3_months' => 90 * 24 * 60 * 60,
    ];

    if ($expiryReminder === 'custom' && $expiryReminderDate) {
        return $expiryReminderDate;
    }

    if (isset($reminderSecs[$expiryReminder])) {
        $expTs = strtotime($expiryDate);
        return date('Y-m-d H:i:s', $expTs - $reminderSecs[$expiryReminder]);
    }

    return null;
}

try {
    // ════════════════════════════════════════════════════════════════════
    // PUT: Update stock item (action=add or action=edit)
    // ════════════════════════════════════════════════════════════════════
    if ($method === 'PUT') {
        $input = getJsonInput();
        $action = $input['action'] ?? '';

        $stmt = $db->prepare("SELECT * FROM Stock WHERE id = ?");
        $stmt->execute([$id]);
        $existingStock = $stmt->fetch();

        if (!$existingStock) {
            jsonError('Stock item not found', 404);
        }

        if (!userHasShopAccess($user, $existingStock['shopId'])) {
            jsonError('Access denied', 403);
        }

        // ─── Action: Add quantity ───
        if ($action === 'add') {
            if (!hasPermission($user, 'receive_stock') && $user['role'] !== 'owner') {
                jsonError('Permission denied', 403);
            }

            $quantity = $input['quantity'] ?? null;
            if ($quantity === null || $quantity <= 0) {
                jsonError('Valid quantity is required for addition');
            }

            $previousQty = (float)$existingStock['quantity'];
            $newQty = $previousQty + (float)$quantity;

            $stmt = $db->prepare("UPDATE Stock SET quantity = ?, updatedAt = NOW() WHERE id = ?");
            $stmt->execute([$newQty, $id]);

            // Stock history entry
            $stmt = $db->prepare(
                "INSERT INTO StockHistory (id, shopId, stockId, action, quantity, previousValues, details, editedBy, editedByName, date)
                 VALUES (?, ?, ?, 'addition', ?, ?, ?, ?, ?, NOW())"
            );
            $stmt->execute([
                generateId(),
                $existingStock['shopId'],
                $id,
                (float)$quantity,
                json_encode(['quantity' => $previousQty]),
                "Added {$quantity} units to {$existingStock['name']}",
                $user['id'],
                $user['fullName'] ?? $user['username'],
            ]);

            logActivity($db, $existingStock['shopId'], $user['id'], 'receive_stock',
                "Received {$quantity} units of {$existingStock['name']}");

            $stmt = $db->prepare("SELECT * FROM Stock WHERE id = ?");
            $stmt->execute([$id]);
            $updated = $stmt->fetch();

            jsonSuccess([
                'id' => $updated['id'],
                'name' => $updated['name'],
                'buyingPrice' => (float)$updated['buyingPrice'],
                'sellingPrice' => (float)$updated['sellingPrice'],
                'quantity' => (float)$updated['quantity'],
                'threshold' => (float)$updated['threshold'],
                'updatedAt' => formatDateFromDB($updated['updatedAt']),
            ]);
        }

        // ─── Action: Edit stock item fields ───
        if ($action === 'edit') {
            if (!hasPermission($user, 'edit_product') && $user['role'] !== 'owner') {
                jsonError('Permission denied', 403);
            }

            $name = $input['name'] ?? null;
            $buyingPrice = $input['buyingPrice'] ?? null;
            $sellingPrice = $input['sellingPrice'] ?? null;
            $quantity = $input['quantity'] ?? null;
            $threshold = $input['threshold'] ?? null;
            $expiryDate = $input['expiryDate'] ?? null; // null means explicitly clear it
            $expiryReminder = $input['expiryReminder'] ?? null;
            $expiryReminderDate = $input['expiryReminderDate'] ?? null;

            // Save previous values for history
            $previousValues = [
                'name' => $existingStock['name'],
                'buyingPrice' => (float)$existingStock['buyingPrice'],
                'sellingPrice' => (float)$existingStock['sellingPrice'],
                'quantity' => (float)$existingStock['quantity'],
                'threshold' => (float)$existingStock['threshold'],
                'expiryDate' => $existingStock['expiryDate'] ? formatDateFromDB($existingStock['expiryDate']) : null,
                'expiryReminder' => $existingStock['expiryReminder'] ?? '',
            ];

            $updateFields = [];
            $updateParams = [];

            if ($name !== null) { $updateFields[] = 'name = ?'; $updateParams[] = $name; }
            if ($buyingPrice !== null) { $updateFields[] = 'buyingPrice = ?'; $updateParams[] = (float)$buyingPrice; }
            if ($sellingPrice !== null) { $updateFields[] = 'sellingPrice = ?'; $updateParams[] = (float)$sellingPrice; }
            if ($quantity !== null) { $updateFields[] = 'quantity = ?'; $updateParams[] = (float)$quantity; }
            if ($threshold !== null) { $updateFields[] = 'threshold = ?'; $updateParams[] = (float)$threshold; }
            if (array_key_exists('expiryDate', $input)) { $updateFields[] = 'expiryDate = ?'; $updateParams[] = $expiryDate ?: null; }
            if ($expiryReminder !== null) { $updateFields[] = 'expiryReminder = ?'; $updateParams[] = $expiryReminder; }

            // Calculate expiry reminder date
            $effectiveExpiryDate = array_key_exists('expiryDate', $input) ? $expiryDate : $existingStock['expiryDate'];
            $effectiveExpiryReminder = $expiryReminder ?? $existingStock['expiryReminder'];
            $effectiveReminderDate = $expiryReminderDate ?? $existingStock['expiryReminderDate'];

            if ($effectiveExpiryDate && $effectiveExpiryReminder) {
                $computed = computeReminderDateDetail($effectiveExpiryDate, $effectiveExpiryReminder, $effectiveReminderDate);
                $updateFields[] = 'expiryReminderDate = ?';
                $updateParams[] = $computed;
            } elseif ($expiryDate === null) {
                $updateFields[] = 'expiryReminderDate = ?';
                $updateParams[] = null;
                // Also clear expiryReminder if expiryDate is being cleared
                $updateFields[] = 'expiryReminder = ?';
                $updateParams[] = '';
            }

            $updateFields[] = 'updatedAt = NOW()';

            if (empty($updateParams)) {
                // Only updatedAt was added, no real changes
                jsonError('No fields to update');
            }

            $updateParams[] = $id;
            $sql = "UPDATE Stock SET " . implode(', ', $updateFields) . " WHERE id = ?";
            $stmt = $db->prepare($sql);
            $stmt->execute($updateParams);

            // Build change descriptions
            $changes = [];
            if ($name && $name !== $existingStock['name']) $changes[] = "name: {$existingStock['name']} → {$name}";
            if ($buyingPrice !== null && (float)$buyingPrice !== (float)$existingStock['buyingPrice']) $changes[] = "buying: {$existingStock['buyingPrice']} → {$buyingPrice}";
            if ($sellingPrice !== null && (float)$sellingPrice !== (float)$existingStock['sellingPrice']) $changes[] = "selling: {$existingStock['sellingPrice']} → {$sellingPrice}";
            if ($quantity !== null && (float)$quantity !== (float)$existingStock['quantity']) $changes[] = "quantity: {$existingStock['quantity']} → {$quantity}";
            if ($threshold !== null && (float)$threshold !== (float)$existingStock['threshold']) $changes[] = "threshold: {$existingStock['threshold']} → {$threshold}";

            $details = count($changes) > 0 ? 'Edited: ' . implode(', ', $changes) : "Edited {$existingStock['name']}";

            $stmt = $db->prepare(
                "INSERT INTO StockHistory (id, shopId, stockId, action, quantity, previousValues, details, editedBy, editedByName, date)
                 VALUES (?, ?, ?, 'edit', ?, ?, ?, ?, ?, NOW())"
            );
            $stmt->execute([
                generateId(),
                $existingStock['shopId'],
                $id,
                (float)$existingStock['quantity'],
                json_encode($previousValues),
                $details,
                $user['id'],
                $user['fullName'] ?? $user['username'],
            ]);

            logActivity($db, $existingStock['shopId'], $user['id'], 'edit_product',
                "Edited stock item: {$existingStock['name']}");

            $stmt = $db->prepare("SELECT * FROM Stock WHERE id = ?");
            $stmt->execute([$id]);
            $updated = $stmt->fetch();

            jsonSuccess([
                'id' => $updated['id'],
                'name' => $updated['name'],
                'buyingPrice' => (float)$updated['buyingPrice'],
                'sellingPrice' => (float)$updated['sellingPrice'],
                'quantity' => (float)$updated['quantity'],
                'threshold' => (float)$updated['threshold'],
                'expiryDate' => $updated['expiryDate'] ? formatDateFromDB($updated['expiryDate']) : null,
                'expiryReminder' => $updated['expiryReminder'] ?? '',
                'expiryReminderDate' => $updated['expiryReminderDate'] ? formatDateFromDB($updated['expiryReminderDate']) : null,
                'updatedAt' => formatDateFromDB($updated['updatedAt']),
            ]);
        }

        jsonError('Invalid action. Use "add" or "edit"');
    }

    // ════════════════════════════════════════════════════════════════════
    // DELETE: Delete stock item
    // ════════════════════════════════════════════════════════════════════
    if ($method === 'DELETE') {
        $stmt = $db->prepare("SELECT * FROM Stock WHERE id = ?");
        $stmt->execute([$id]);
        $existingStock = $stmt->fetch();

        if (!$existingStock) {
            jsonError('Stock item not found', 404);
        }

        if (!userHasShopAccess($user, $existingStock['shopId'])) {
            jsonError('Access denied', 403);
        }

        if (!hasPermission($user, 'delete_product') && $user['role'] !== 'owner') {
            jsonError('Permission denied', 403);
        }

        // Create history entry for deletion
        $stmt = $db->prepare(
            "INSERT INTO StockHistory (id, shopId, stockId, action, quantity, previousValues, details, date)
             VALUES (?, ?, ?, 'edit', ?, ?, ?, NOW())"
        );
        $stmt->execute([
            generateId(),
            $existingStock['shopId'],
            $id,
            (float)$existingStock['quantity'],
            json_encode([
                'name' => $existingStock['name'],
                'buyingPrice' => (float)$existingStock['buyingPrice'],
                'sellingPrice' => (float)$existingStock['sellingPrice'],
                'quantity' => (float)$existingStock['quantity'],
                'threshold' => (float)$existingStock['threshold'],
            ]),
            "Deleted stock item: {$existingStock['name']} (had {$existingStock['quantity']} units)",
        ]);

        logActivity($db, $existingStock['shopId'], $user['id'], 'delete_product',
            "Deleted stock item: {$existingStock['name']}");

        // ─── Snapshot for Recovery Bin ───
        try {
            $stmt = $db->prepare("SELECT * FROM StockHistory WHERE stockId = ?");
            $stmt->execute([$id]);
            $stockHistory = $stmt->fetchAll();

            $snapshotData = [
                'id' => $existingStock['id'],
                'shopId' => $existingStock['shopId'],
                'name' => $existingStock['name'],
                'buyingPrice' => (float)$existingStock['buyingPrice'],
                'sellingPrice' => (float)$existingStock['sellingPrice'],
                'quantity' => (float)$existingStock['quantity'],
                'threshold' => (float)$existingStock['threshold'],
                'expiryDate' => $existingStock['expiryDate'] ? formatDateFromDB($existingStock['expiryDate']) : null,
                'expiryReminder' => $existingStock['expiryReminder'] ?? '',
                'expiryReminderDate' => $existingStock['expiryReminderDate'] ? formatDateFromDB($existingStock['expiryReminderDate']) : null,
                'dateAdded' => $existingStock['dateAdded'] ? formatDateFromDB($existingStock['dateAdded']) : null,
                'updatedAt' => formatDateFromDB($existingStock['updatedAt']),
                'stockHistory' => array_map(function ($h) {
                    return [
                        'id' => $h['id'],
                        'shopId' => $h['shopId'],
                        'stockId' => $h['stockId'],
                        'action' => $h['action'],
                        'quantity' => (float)$h['quantity'],
                        'previousValues' => $h['previousValues'] ?? '',
                        'details' => $h['details'],
                        'editedBy' => $h['editedBy'] ?? '',
                        'editedByName' => $h['editedByName'] ?? '',
                        'date' => formatDateFromDB($h['date']),
                    ];
                }, $stockHistory),
            ];

            snapshotForRecovery($db, $existingStock['shopId'], 'stock', $id, $snapshotData,
                $user['id'], $user['fullName'] ?? $user['username']);
        } catch (Throwable $snapErr) {
            error_log('Failed to snapshot stock for recovery: ' . $snapErr->getMessage());
        }

        // Delete stock history entries first (foreign key constraint)
        $stmt = $db->prepare("DELETE FROM StockHistory WHERE stockId = ?");
        $stmt->execute([$id]);

        // Set stockId to null on related sales
        $stmt = $db->prepare("UPDATE Sale SET stockId = NULL WHERE stockId = ?");
        $stmt->execute([$id]);

        // Delete the stock item
        $stmt = $db->prepare("DELETE FROM Stock WHERE id = ?");
        $stmt->execute([$id]);

        jsonSuccess(['message' => "Deleted {$existingStock['name']}"]);
    }

} catch (Throwable $error) {
    error_log('Stock detail endpoint error: ' . $error->getMessage());
    jsonError('Internal server error', 500);
}