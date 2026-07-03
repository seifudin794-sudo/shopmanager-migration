<?php
/**
 * /api/shop/usual-expenses — Usual expenses list + create from usual
 * Source: src/app/api/shop/usual-expenses/route.ts
 */
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];

// ═══════════════════════════════════════
// GET — List usual expenses
// ═══════════════════════════════════════
if ($method === 'GET') {
    $user = authenticate();
    if (!$user) jsonError('Unauthorized', 401);

    try {
        $shopId = getQueryParam('shopId');
        if (!$shopId) jsonError('shopId is required');
        if (!userHasShopAccess($user, $shopId)) jsonError('Access denied to this shop', 403);

        $page  = max(1, (int)(getQueryParam('page') ?? '1'));
        $limit = min((int)(getQueryParam('limit') ?? '500'), 1000);
        $skip  = ($page - 1) * $limit;

        $db = getDB();
        $stmt = $db->prepare(
            "SELECT * FROM UsualExpense WHERE shopId = :shopId
             ORDER BY createdAt DESC
             LIMIT :limit OFFSET :skip"
        );
        $stmt->bindValue(':shopId', $shopId);
        $stmt->bindValue(':limit', $limit, PDO::PARAM_INT);
        $stmt->bindValue(':skip', $skip, PDO::PARAM_INT);
        $stmt->execute();
        $rows = $stmt->fetchAll();

        $data = array_map(function ($e) {
            return [
                'id'           => $e['id'],
                'shopId'       => $e['shopId'],
                'name'         => $e['name'],
                'expenseType'  => $e['expenseType'],
                'person'       => $e['person'] ?? '',
                'authorizedBy' => $e['authorizedBy'] ?? '',
                'amount'       => (float)$e['amount'],
                'createdAt'    => formatDateFromDB($e['createdAt'] ?? $e['updatedAt']),
                'updatedAt'    => formatDateFromDB($e['updatedAt']),
            ];
        }, $rows);

        jsonSuccess($data);
    } catch (Throwable $e) {
        error_log("Get usual expenses error: {$e->getMessage()}");
        jsonError('Internal server error', 500);
    }

// ═══════════════════════════════════════
// POST — Create expense from a usual expense template
// ═══════════════════════════════════════
} elseif ($method === 'POST') {
    $user = authenticate();
    if (!$user) jsonError('Unauthorized', 401);

    try {
        $input = getJsonInput();
        requireParams($input, ['shopId', 'usualExpenseId', 'postedBy']);

        $shopId         = $input['shopId'];
        $usualExpenseId = $input['usualExpenseId'];
        $postedBy       = $input['postedBy'];
        $postedByName   = $input['postedByName'] ?? '';

        if (!userHasShopAccess($user, $shopId)) jsonError('Access denied to this shop', 403);

        $db = getDB();

        $stmt = $db->prepare("SELECT * FROM UsualExpense WHERE id = :id");
        $stmt->execute([':id' => $usualExpenseId]);
        $usual = $stmt->fetch();
        if (!$usual) jsonError('Usual expense not found', 404);

        if ($usual['shopId'] !== $shopId) jsonError('Usual expense does not belong to this shop', 403);

        // Create expense from usual (sets today's date)
        $expId = generateId();
        $stmt = $db->prepare(
            "INSERT INTO Expense
                (id, shopId, expenseType, person, authorizedBy, reason, amount, paidFrom, postedBy, postedByName, saveAsUsual, date, updatedAt)
             VALUES
                (:id, :shopId, :et, :person, :ab, :reason, :amt, 'cash', :pb, :pbn, 0, NOW(), NOW())"
        );
        $stmt->execute([
            ':id'     => $expId,
            ':shopId' => $shopId,
            ':et'     => $usual['expenseType'],
            ':person' => $usual['person'] ?? '',
            ':ab'     => $usual['authorizedBy'] ?? '',
            ':reason' => $usual['name'],
            ':amt'    => (float)$usual['amount'],
            ':pb'     => $postedBy,
            ':pbn'    => $postedByName,
        ]);

        logActivity($db, $shopId, $user['id'], 'add_expense', "Created expense from usual: {$usual['name']} - {$usual['amount']}");

        http_response_code(201);
        jsonSuccess([
            'id'           => $expId,
            'shopId'       => $shopId,
            'expenseType'  => $usual['expenseType'],
            'person'       => $usual['person'] ?? '',
            'authorizedBy' => $usual['authorizedBy'] ?? '',
            'reason'       => $usual['name'],
            'amount'       => (float)$usual['amount'],
            'date'         => gmdate('Y-m-d\TH:i:s\Z'),
            'postedBy'     => $postedBy,
            'postedByName' => $postedByName,
        ]);
    } catch (Throwable $e) {
        error_log("Create usual expense error: {$e->getMessage()}");
        jsonError('Internal server error', 500);
    }

} else {
    jsonError('Method not allowed', 405);
}