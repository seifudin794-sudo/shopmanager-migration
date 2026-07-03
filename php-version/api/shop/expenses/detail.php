<?php
/**
 * /api/shop/expenses/detail.php — PUT/DELETE single expense by ID (from URL path)
 * Source: src/app/api/shop/expenses/[id]/route.ts
 *
 * Usage: Pass ?id=<expenseId> in the query string.
 */
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];
$id = getQueryParam('id');

if (!$id) jsonError('Expense ID is required', 400);

// ═══════════════════════════════════════
// PUT — Edit expense by ID
// ═══════════════════════════════════════
if ($method === 'PUT') {
    $user = authenticate();
    if (!$user) jsonError('Unauthorized', 401);

    try {
        if (!hasPermission($user, 'edit_expense') && $user['role'] !== 'owner' && $user['role'] !== 'superadmin') {
            jsonError('Permission denied: cannot edit expenses', 403);
        }

        $input = getJsonInput();
        $db = getDB();

        $stmt = $db->prepare("SELECT * FROM Expense WHERE id = :id");
        $stmt->execute([':id' => $id]);
        $existing = $stmt->fetch();
        if (!$existing) jsonError('Expense not found', 404);

        if (!userHasShopAccess($user, $existing['shopId'])) jsonError('Access denied', 403);

        $setParts = [];
        $setParams = [':id' => $id];

        $fields = [
            'expenseType'  => 'et',
            'person'       => 'person',
            'authorizedBy' => 'ab',
            'reason'       => 'reason',
            'amount'       => 'amt',
            'paidFrom'     => 'pf',
        ];
        foreach ($fields as $key => $param) {
            if (isset($input[$key])) {
                $setParts[] = "{$key} = :{$param}";
                $setParams[":{$param}"] = $key === 'amount' ? (float)$input[$key] : $input[$key];
            }
        }

        if (empty($setParts)) jsonError('No fields to update');

        $setParts[] = 'updatedAt = NOW()';
        $sql = "UPDATE Expense SET " . implode(', ', $setParts) . " WHERE id = :id";
        $db->prepare($sql)->execute($setParams);

        logActivity($db, $existing['shopId'], $user['id'], 'edit_expense', "Edited expense: {$existing['reason']}");

        // Fetch updated
        $stmt = $db->prepare("SELECT * FROM Expense WHERE id = :id");
        $stmt->execute([':id' => $id]);
        $expense = $stmt->fetch();

        jsonSuccess([
            'id'           => $expense['id'],
            'expenseType'  => $expense['expenseType'],
            'person'       => $expense['person'] ?? '',
            'authorizedBy' => $expense['authorizedBy'] ?? '',
            'reason'       => $expense['reason'],
            'amount'       => (float)$expense['amount'],
            'paidFrom'     => $expense['paidFrom'] ?? 'cash',
            'date'         => formatDateFromDB($expense['date']),
            'updatedAt'    => formatDateFromDB($expense['updatedAt'] ?? $expense['date']),
        ]);
    } catch (Throwable $e) {
        error_log("Update expense error: {$e->getMessage()}");
        jsonError('Internal server error', 500);
    }

// ═══════════════════════════════════════
// DELETE — Delete expense by ID (snapshot + delete, no refund)
// ═══════════════════════════════════════
} elseif ($method === 'DELETE') {
    $user = authenticate();
    if (!$user) jsonError('Unauthorized', 401);

    try {
        if (!hasPermission($user, 'delete_expense') && $user['role'] !== 'owner' && $user['role'] !== 'superadmin') {
            jsonError('Permission denied: cannot delete expenses', 403);
        }

        $db = getDB();
        $stmt = $db->prepare("SELECT * FROM Expense WHERE id = :id");
        $stmt->execute([':id' => $id]);
        $existing = $stmt->fetch();
        if (!$existing) jsonError('Expense not found', 404);

        if (!userHasShopAccess($user, $existing['shopId'])) jsonError('Access denied', 403);

        // Snapshot for Recovery Bin
        try {
            $snapshotData = [
                'id'           => $existing['id'],
                'shopId'       => $existing['shopId'],
                'expenseType'  => $existing['expenseType'],
                'person'       => $existing['person'] ?? '',
                'authorizedBy' => $existing['authorizedBy'] ?? '',
                'reason'       => $existing['reason'],
                'amount'       => (float)$existing['amount'],
                'paidFrom'     => $existing['paidFrom'],
                'date'         => formatDateFromDB($existing['date']),
                'postedBy'     => $existing['postedBy'],
                'postedByName' => $existing['postedByName'] ?? '',
                'saveAsUsual'  => (bool)($existing['saveAsUsual'] ?? false),
                'updatedAt'    => formatDateFromDB($existing['updatedAt'] ?? $existing['date']),
            ];
            snapshotForRecovery($db, $existing['shopId'], 'expense', $id, $snapshotData, $user['id'], $user['fullName'] ?: $user['username']);
        } catch (Throwable $snapErr) {
            error_log("Failed to snapshot expense for recovery: {$snapErr->getMessage()}");
        }

        $db->prepare("DELETE FROM Expense WHERE id = :id")->execute([':id' => $id]);

        logActivity($db, $existing['shopId'], $user['id'], 'delete_expense', "Deleted expense: {$existing['reason']}");

        jsonSuccess(['message' => 'Expense deleted successfully']);
    } catch (Throwable $e) {
        error_log("Delete expense error: {$e->getMessage()}");
        jsonError('Internal server error', 500);
    }

} else {
    jsonError('Method not allowed', 405);
}