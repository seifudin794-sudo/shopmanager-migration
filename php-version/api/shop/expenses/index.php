<?php
/**
 * /api/shop/expenses — Expense CRUD (GET, POST, PUT, DELETE)
 * Source: src/app/api/shop/expenses/route.ts
 */
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];

// ═══════════════════════════════════════
// GET — List expenses with filters + pagination
// ═══════════════════════════════════════
if ($method === 'GET') {
    $user = authenticate();
    if (!$user) jsonError('Unauthorized', 401);

    try {
        $shopId       = getQueryParam('shopId');
        $dateFrom     = getQueryParam('dateFrom');
        $dateTo       = getQueryParam('dateTo');
        $expenseType  = getQueryParam('expenseType');
        $authorizedBy = getQueryParam('authorizedBy');
        $postedBy     = getQueryParam('postedBy');

        if (!$shopId) jsonError('shopId is required');
        if (!userHasShopAccess($user, $shopId)) jsonError('Access denied to this shop', 403);

        // Permission: add_expense OR view_expense_report OR owner
        if (!hasPermission($user, 'add_expense') && !hasPermission($user, 'view_expense_report') && $user['role'] !== 'owner') {
            jsonError('No permission to view expenses', 403);
        }

        $db = getDB();
        $conditions = ['e.shopId = :shopId'];
        $params     = [':shopId' => $shopId];

        // If user doesn't have view_others_expenses, filter to only their own
        if (!hasPermission($user, 'view_others_expenses') && $user['role'] !== 'owner') {
            $conditions[] = 'e.postedBy = :postedBy';
            $params[':postedBy'] = $user['id'];
        }

        if ($dateFrom) {
            $conditions[] = 'e.date >= :dateFrom';
            $params[':dateFrom'] = $dateFrom;
        }
        if ($dateTo) {
            $conditions[] = 'e.date <= :dateTo';
            $params[':dateTo'] = $dateTo;
        }
        if ($expenseType) {
            $conditions[] = 'e.expenseType = :expenseType';
            $params[':expenseType'] = $expenseType;
        }
        if ($authorizedBy) {
            $conditions[] = 'e.authorizedBy LIKE :authorizedBy';
            $params[':authorizedBy'] = "%{$authorizedBy}%";
        }
        if ($postedBy && (hasPermission($user, 'view_others_expenses') || $user['role'] === 'owner')) {
            $conditions[] = 'e.postedBy = :postedByFilter';
            $params[':postedByFilter'] = $postedBy;
        }

        $where = implode(' AND ', $conditions);

        $page  = max(1, (int)(getQueryParam('page') ?? '1'));
        $limit = min((int)(getQueryParam('limit') ?? '500'), 1000);
        $skip  = ($page - 1) * $limit;

        $stmt = $db->prepare(
            "SELECT e.* FROM Expense e
             WHERE {$where}
             ORDER BY e.date DESC
             LIMIT :limit OFFSET :skip"
        );
        $stmt->bindValue(':limit', $limit, PDO::PARAM_INT);
        $stmt->bindValue(':skip', $skip, PDO::PARAM_INT);
        foreach ($params as $k => $v) $stmt->bindValue($k, $v);
        $stmt->execute();
        $expenses = $stmt->fetchAll();

        $data = array_map(function ($e) {
            return [
                'id'           => $e['id'],
                'shopId'       => $e['shopId'],
                'expenseType'  => $e['expenseType'],
                'person'       => $e['person'] ?? '',
                'authorizedBy' => $e['authorizedBy'] ?? '',
                'reason'       => $e['reason'],
                'amount'       => (float)$e['amount'],
                'paidFrom'     => $e['paidFrom'] ?? 'cash',
                'date'         => formatDateFromDB($e['date']),
                'postedBy'     => $e['postedBy'],
                'postedByName' => $e['postedByName'] ?? '',
                'saveAsUsual'  => (bool)($e['saveAsUsual'] ?? false),
                'updatedAt'    => formatDateFromDB($e['updatedAt'] ?? $e['date']),
            ];
        }, $expenses);

        jsonSuccess($data);
    } catch (Throwable $e) {
        error_log("Get expenses error: {$e->getMessage()}");
        jsonError('Internal server error', 500);
    }

// ═══════════════════════════════════════
// POST — Create expense
// ═══════════════════════════════════════
} elseif ($method === 'POST') {
    $user = authenticate();
    if (!$user) jsonError('Unauthorized', 401);

    try {
        if (!hasPermission($user, 'add_expense') && $user['role'] !== 'owner') {
            jsonError('No permission to add expenses', 403);
        }

        $input = getJsonInput();
        requireParams($input, ['shopId', 'reason', 'amount', 'postedBy']);

        $shopId           = $input['shopId'];
        $expenseType      = $input['expenseType'] ?? 'daily';
        $person           = $input['person'] ?? '';
        $authorizedBy     = $input['authorizedBy'] ?? '';
        $reason           = $input['reason'];
        $amount           = (float)$input['amount'];
        $saveAsUsual      = (bool)($input['saveAsUsual'] ?? false);
        $postedBy         = $input['postedBy'];
        $postedByName     = $input['postedByName'] ?? '';
        $paidFrom         = $input['paidFrom'] ?? 'cash';
        $dailySalesSource = $input['dailySalesSource'] ?? null;

        if (!userHasShopAccess($user, $shopId)) jsonError('Access denied to this shop', 403);

        $db = getDB();
        $db->beginTransaction();
        try {
            $expId = generateId();
            $now = nowDb();

            $stmt = $db->prepare(
                "INSERT INTO Expense
                    (id, shopId, expenseType, person, authorizedBy, reason, amount, paidFrom, postedBy, postedByName, saveAsUsual, date, updatedAt)
                 VALUES
                    (:id, :shopId, :et, :person, :ab, :reason, :amt, :pf, :pb, :pbn, :sau, NOW(), NOW())"
            );
            $stmt->execute([
                ':id'     => $expId,
                ':shopId' => $shopId,
                ':et'     => $expenseType,
                ':person' => $person,
                ':ab'     => $authorizedBy,
                ':reason' => $reason,
                ':amt'    => $amount,
                ':pf'     => $paidFrom,
                ':pb'     => $postedBy,
                ':pbn'    => $postedByName,
                ':sau'    => $saveAsUsual ? 1 : 0,
            ]);

            // If saveAsUsual, also create UsualExpense entry
            if ($saveAsUsual) {
                $stmt = $db->prepare(
                    "INSERT INTO UsualExpense (id, shopId, name, expenseType, person, authorizedBy, amount, createdAt, updatedAt)
                     VALUES (:id, :shopId, :name, :et, :person, :ab, :amt, NOW(), NOW())"
                );
                $stmt->execute([
                    ':id'     => generateId(),
                    ':shopId' => $shopId,
                    ':name'   => $reason,
                    ':et'     => $expenseType,
                    ':person' => $person,
                    ':ab'     => $authorizedBy,
                    ':amt'    => $amount,
                ]);
            }

            // Deduct from account balance
            $paymentAccount = ($paidFrom === 'daily_sales' && $dailySalesSource) ? $dailySalesSource : $paidFrom;
            $accField = accountField($paymentAccount);
            $account = getOrCreateAccountBalance($db, $shopId);
            $currentBal = (float)$account[$accField];
            $newBal = max(0, $currentBal - $amount);
            updateAccountBalance($db, $shopId, $accField, $newBal);

            // Create account transaction
            createAccountTransaction($db, [
                'shopId'           => $shopId,
                'accountBalanceId' => $account['id'],
                'type'             => 'expense_payment',
                'fromAccount'      => $paymentAccount,
                'toAccount'        => 'external',
                'amount'           => $amount,
                'description'      => "Expense: {$reason}",
                'referenceId'      => $expId,
                'recordedBy'       => $user['id'],
                'recordedByName'   => $user['fullName'] ?: $user['username'],
            ]);

            $db->commit();

            logActivity($db, $shopId, $user['id'], 'add_expense', "Added expense: {$reason} - {$amount}");

            http_response_code(201);
            jsonSuccess([
                'id'           => $expId,
                'shopId'       => $shopId,
                'expenseType'  => $expenseType,
                'person'       => $person,
                'authorizedBy' => $authorizedBy,
                'reason'       => $reason,
                'amount'       => $amount,
                'paidFrom'     => $paidFrom,
                'date'         => gmdate('Y-m-d\TH:i:s\Z'),
                'postedBy'     => $postedBy,
                'postedByName' => $postedByName,
                'saveAsUsual'  => $saveAsUsual,
            ]);
        } catch (Throwable $e) {
            if ($db->inTransaction()) $db->rollBack();
            throw $e;
        }
    } catch (Throwable $e) {
        error_log("Create expense error: {$e->getMessage()}");
        jsonError('Internal server error', 500);
    }

// ═══════════════════════════════════════
// PUT — Edit expense
// ═══════════════════════════════════════
} elseif ($method === 'PUT') {
    $user = authenticate();
    if (!$user) jsonError('Unauthorized', 401);

    try {
        if (!hasPermission($user, 'edit_expense') && $user['role'] !== 'owner') {
            jsonError('No permission to edit expenses', 403);
        }

        $input = getJsonInput();
        $id = $input['id'] ?? '';
        $shopId = $input['shopId'] ?? '';

        if (!$id || !$shopId) jsonError('Missing required fields: id, shopId');
        if (!userHasShopAccess($user, $shopId)) jsonError('Access denied to this shop', 403);

        $db = getDB();
        $stmt = $db->prepare("SELECT * FROM Expense WHERE id = :id AND shopId = :shopId");
        $stmt->execute([':id' => $id, ':shopId' => $shopId]);
        $existing = $stmt->fetch();
        if (!$existing) jsonError('Expense not found', 404);

        // If user doesn't have edit_others_expenses, they can only edit their own
        if (!hasPermission($user, 'edit_others_expenses') && $user['role'] !== 'owner') {
            if ($existing['postedBy'] !== $user['id']) {
                jsonError("No permission to edit other users' expenses", 403);
            }
        }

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

        logActivity($db, $shopId, $user['id'], 'edit_expense', "Expense edited: {$existing['reason']} - " . ($input['amount'] ?? $existing['amount']));

        // Fetch updated
        $stmt = $db->prepare("SELECT * FROM Expense WHERE id = :id");
        $stmt->execute([':id' => $id]);
        $updated = $stmt->fetch();

        jsonSuccess([
            'id'           => $updated['id'],
            'shopId'       => $updated['shopId'],
            'expenseType'  => $updated['expenseType'],
            'person'       => $updated['person'] ?? '',
            'authorizedBy' => $updated['authorizedBy'] ?? '',
            'reason'       => $updated['reason'],
            'amount'       => (float)$updated['amount'],
            'paidFrom'     => $updated['paidFrom'] ?? 'cash',
            'date'         => formatDateFromDB($updated['date']),
            'postedBy'     => $updated['postedBy'],
            'postedByName' => $updated['postedByName'] ?? '',
            'saveAsUsual'  => (bool)($updated['saveAsUsual'] ?? false),
            'updatedAt'    => formatDateFromDB($updated['updatedAt'] ?? $updated['date']),
        ]);
    } catch (Throwable $e) {
        error_log("Edit expense error: {$e->getMessage()}");
        jsonError('Internal server error', 500);
    }

// ═══════════════════════════════════════
// DELETE — Delete expense (refund + snapshot)
// ═══════════════════════════════════════
} elseif ($method === 'DELETE') {
    $user = authenticate();
    if (!$user) jsonError('Unauthorized', 401);

    try {
        if (!hasPermission($user, 'delete_expense') && $user['role'] !== 'owner') {
            jsonError('No permission to delete expenses', 403);
        }

        $id     = getQueryParam('id');
        $shopId = getQueryParam('shopId');
        if (!$id || !$shopId) jsonError('Missing required fields: id, shopId');
        if (!userHasShopAccess($user, $shopId)) jsonError('Access denied to this shop', 403);

        $db = getDB();
        $stmt = $db->prepare("SELECT * FROM Expense WHERE id = :id AND shopId = :shopId");
        $stmt->execute([':id' => $id, ':shopId' => $shopId]);
        $existing = $stmt->fetch();
        if (!$existing) jsonError('Expense not found', 404);

        // If user doesn't have edit_others_expenses, they can only delete their own
        if (!hasPermission($user, 'edit_others_expenses') && $user['role'] !== 'owner') {
            if ($existing['postedBy'] !== $user['id']) {
                jsonError("No permission to delete other users' expenses", 403);
            }
        }

        $db->beginTransaction();
        try {
            // Refund to account balance
            $paymentAccount = $existing['paidFrom'] ?: 'cash';
            $accField = accountField($paymentAccount);

            $account = getOrCreateAccountBalance($db, $shopId);
            $currentBal = (float)$account[$accField];
            $newBal = $currentBal + (float)$existing['amount'];
            updateAccountBalance($db, $shopId, $accField, $newBal);

            createAccountTransaction($db, [
                'shopId'           => $shopId,
                'accountBalanceId' => $account['id'],
                'type'             => 'expense_payment',
                'fromAccount'      => 'external',
                'toAccount'        => $paymentAccount,
                'amount'           => (float)$existing['amount'],
                'description'      => "Expense deleted (refund): {$existing['reason']}",
                'referenceId'      => $existing['id'],
                'recordedBy'       => $user['id'],
                'recordedByName'   => $user['fullName'] ?: $user['username'],
            ]);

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
                snapshotForRecovery($db, $shopId, 'expense', $id, $snapshotData, $user['id'], $user['fullName'] ?: $user['username']);
            } catch (Throwable $snapErr) {
                error_log("Failed to snapshot expense for recovery: {$snapErr->getMessage()}");
            }

            $db->prepare("DELETE FROM Expense WHERE id = :id")->execute([':id' => $id]);
            $db->commit();

            logActivity($db, $shopId, $user['id'], 'delete_expense', "Expense deleted: {$existing['reason']} - {$existing['amount']}");

            jsonSuccess(['message' => 'Expense deleted']);
        } catch (Throwable $e) {
            if ($db->inTransaction()) $db->rollBack();
            throw $e;
        }
    } catch (Throwable $e) {
        error_log("Delete expense error: {$e->getMessage()}");
        jsonError('Internal server error', 500);
    }

} else {
    jsonError('Method not allowed', 405);
}