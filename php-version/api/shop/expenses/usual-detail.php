<?php
/**
 * /api/shop/expenses/usual-detail.php — Update/Delete a single UsualExpense
 * Source: src/app/api/shop/expenses/usual/[id]/route.ts
 *
 * Usage: Pass ?id=<usualExpenseId> in the query string.
 */
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];
$id = getQueryParam('id');

if (!$id) jsonError('Usual expense ID is required', 400);

// ═══════════════════════════════════════
// PUT — Update usual expense
// ═══════════════════════════════════════
if ($method === 'PUT') {
    $user = authenticate();
    if (!$user) jsonError('Unauthorized', 401);

    try {
        if (!hasPermission($user, 'edit_expense') && $user['role'] !== 'owner') {
            jsonError('No permission to edit', 403);
        }

        $input = getJsonInput();
        $shopId = $input['shopId'] ?? '';

        if (!$shopId) jsonError('Missing required fields');

        $db = getDB();

        $stmt = $db->prepare("SELECT * FROM UsualExpense WHERE id = :id");
        $stmt->execute([':id' => $id]);
        $existing = $stmt->fetch();
        if (!$existing) jsonError('Not found', 404);

        if ($existing['shopId'] !== $shopId && $user['role'] !== 'owner') {
            jsonError('Access denied', 403);
        }

        $setParts = [];
        $setParams = [':id' => $id];

        $fields = ['name' => 'name', 'person' => 'person', 'authorizedBy' => 'ab', 'amount' => 'amt'];
        foreach ($fields as $key => $param) {
            if (isset($input[$key])) {
                $col = $key;
                $setParts[] = "{$col} = :{$param}";
                $setParams[":{$param}"] = $key === 'amount' ? (float)$input[$key] : $input[$key];
            }
        }

        if (empty($setParts)) jsonError('No fields to update');

        $setParts[] = 'updatedAt = NOW()';
        $sql = "UPDATE UsualExpense SET " . implode(', ', $setParts) . " WHERE id = :id";
        $db->prepare($sql)->execute($setParams);

        // Fetch updated
        $stmt = $db->prepare("SELECT * FROM UsualExpense WHERE id = :id");
        $stmt->execute([':id' => $id]);
        $updated = $stmt->fetch();

        jsonSuccess([
            'id'           => $updated['id'],
            'name'         => $updated['name'],
            'expenseType'  => $updated['expenseType'],
            'person'       => $updated['person'] ?? '',
            'authorizedBy' => $updated['authorizedBy'] ?? '',
            'amount'       => (float)$updated['amount'],
        ]);
    } catch (Throwable $e) {
        error_log("Update usual expense error: {$e->getMessage()}");
        jsonError('Internal server error', 500);
    }

// ═══════════════════════════════════════
// DELETE — Delete usual expense
// ═══════════════════════════════════════
} elseif ($method === 'DELETE') {
    $user = authenticate();
    if (!$user) jsonError('Unauthorized', 401);

    try {
        if (!hasPermission($user, 'delete_expense') && $user['role'] !== 'owner') {
            jsonError('No permission to delete', 403);
        }

        $shopId = getQueryParam('shopId');
        if (!$shopId) jsonError('Missing required fields');

        $db = getDB();

        $stmt = $db->prepare("SELECT * FROM UsualExpense WHERE id = :id");
        $stmt->execute([':id' => $id]);
        $existing = $stmt->fetch();
        if (!$existing) jsonError('Not found', 404);

        if ($existing['shopId'] !== $shopId && $user['role'] !== 'owner') {
            jsonError('Access denied', 403);
        }

        $db->prepare("DELETE FROM UsualExpense WHERE id = :id")->execute([':id' => $id]);

        jsonSuccess(['message' => 'Usual expense deleted']);
    } catch (Throwable $e) {
        error_log("Delete usual expense error: {$e->getMessage()}");
        jsonError('Internal server error', 500);
    }

} else {
    jsonError('Method not allowed', 405);
}