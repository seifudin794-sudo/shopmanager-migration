<?php
/**
 * /api/shop/dashboard — Today's dashboard data
 * Source: src/app/api/shop/dashboard/route.ts
 */
require_once __DIR__ . '/../../../config/helpers.php';

if ($_SERVER['REQUEST_METHOD'] !== 'GET') jsonError('Method not allowed', 405);

$user = authenticate();
if (!$user) jsonError('Unauthorized', 401);

try {
    $shopId = getQueryParam('shopId');
    if (!$shopId) jsonError('shopId is required');
    if (!userHasShopAccess($user, $shopId)) jsonError('Access denied to this shop', 403);

    $db = getDB();

    // Get today's date range (server-local time)
    $todayStart = (new DateTime('today', new DateTimeZone(date_default_timezone_get())))->format('Y-m-d H:i:s');
    $todayEnd = (new DateTime('tomorrow', new DateTimeZone(date_default_timezone_get())))->format('Y-m-d H:i:s');

    // Fetch today's sales
    $stmt = $db->prepare("SELECT * FROM Sale WHERE shopId = ? AND date >= ? AND date < ?");
    $stmt->execute([$shopId, $todayStart, $todayEnd]);
    $todaySales = $stmt->fetchAll();

    // Fetch today's expenses
    $stmt = $db->prepare("SELECT * FROM Expense WHERE shopId = ? AND date >= ? AND date < ?");
    $stmt->execute([$shopId, $todayStart, $todayEnd]);
    $todayExpenses = $stmt->fetchAll();

    // Fetch credit items (unpaid/partial)
    $stmt = $db->prepare("SELECT * FROM CreditSale WHERE shopId = ? AND status IN ('unpaid', 'partial')");
    $stmt->execute([$shopId]);
    $creditItems = $stmt->fetchAll();

    // Fetch cash credits (unpaid/partial)
    $stmt = $db->prepare("SELECT * FROM CashCredit WHERE shopId = ? AND status IN ('unpaid', 'partial')");
    $stmt->execute([$shopId]);
    $cashCredits = $stmt->fetchAll();

    // Get shop's low stock threshold
    $stmt = $db->prepare("SELECT lowStockThreshold FROM Shop WHERE id = ?");
    $stmt->execute([$shopId]);
    $shopRow = $stmt->fetch();
    $threshold = $shopRow ? (int)$shopRow['lowStockThreshold'] : 5;
    if ($threshold <= 0) $threshold = 5;

    // Fetch low stock items
    $stmt = $db->prepare("SELECT COUNT(*) AS cnt FROM Stock WHERE shopId = ? AND quantity <= ?");
    $stmt->execute([$shopId, $threshold]);
    $lowStockCount = (int)$stmt->fetchColumn();

    // Fetch recent sales (last 10)
    $stmt = $db->prepare(
        "SELECT id, itemName, quantity, totalPrice, paymentMode, soldByName, receiptNo, date
         FROM Sale WHERE shopId = ? ORDER BY date DESC LIMIT 10"
    );
    $stmt->execute([$shopId]);
    $recentSales = $stmt->fetchAll();

    // Calculate totals
    $todaySalesTotal = 0; $cashSales = 0; $mpesaSales = 0; $bankSales = 0;
    foreach ($todaySales as $s) {
        $total = (float)$s['totalPrice'];
        $todaySalesTotal += $total;
        $mode = $s['paymentMode'];
        if ($mode === 'cash') $cashSales += $total;
        elseif ($mode === 'mpesa') $mpesaSales += $total;
        elseif ($mode === 'bank') $bankSales += $total;
    }

    $totalExpenses = array_sum(array_map(fn($e) => (float)$e['amount'], $todayExpenses));
    $netSales = $todaySalesTotal - $totalExpenses;
    $creditItemsCount = count($creditItems);
    $creditCashTotal = array_sum(array_map(fn($c) => (float)$c['balance'], $cashCredits));
    $itemCreditTotal = array_sum(array_map(fn($c) => (float)$c['balance'], $creditItems));

    // Fetch or create account balances
    $account = getOrCreateAccountBalance($db, $shopId);

    // Format recent sales
    $mappedRecent = [];
    foreach ($recentSales as $s) {
        $mappedRecent[] = [
            'id'          => $s['id'],
            'itemName'    => $s['itemName'],
            'quantity'    => (float)$s['quantity'],
            'totalPrice'  => (float)$s['totalPrice'],
            'paymentMode' => $s['paymentMode'],
            'soldByName'  => $s['soldByName'] ?? '',
            'receiptNo'   => $s['receiptNo'] ?? '',
            'date'        => formatDateFromDB($s['date']),
        ];
    }

    jsonSuccess([
        'today_sales'     => $todaySalesTotal,
        'cash_sales'      => $cashSales,
        'mpesa_sales'     => $mpesaSales,
        'bank_sales'      => $bankSales,
        'total_expenses'  => $totalExpenses,
        'net_sales'       => $netSales,
        'credit_items'    => $creditItemsCount,
        'credit_cash'     => $creditCashTotal,
        'item_credit_total' => $itemCreditTotal,
        'low_stock_count' => $lowStockCount,
        'account_balance' => [
            'cash'  => (float)$account['cashBalance'],
            'mpesa' => (float)$account['mpesaBalance'],
            'bank'  => (float)$account['bankBalance'],
        ],
        'recent_sales'    => $mappedRecent,
    ]);
} catch (Throwable $error) {
    error_log('Dashboard error: ' . $error->getMessage());
    jsonError('Internal server error', 500);
}