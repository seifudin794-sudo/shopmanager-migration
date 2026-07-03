<?php
/**
 * /api/shop/reports/expenses — Expenses report with type breakdown, trends, comparison
 * Source: src/app/api/shop/reports/expenses/route.ts
 */
require_once __DIR__ . '/../../../config/helpers.php';

if ($_SERVER['REQUEST_METHOD'] !== 'GET') jsonError('Method not allowed', 405);

$user = authenticate();
if (!$user) jsonError('Unauthorized', 401);

try {
    $shopId = getQueryParam('shopId');
    $dateFrom = getQueryParam('dateFrom');
    $dateTo = getQueryParam('dateTo');

    // Comparison params (optional)
    $cmpDateFrom1 = getQueryParam('cmpDateFrom1');
    $cmpDateTo1 = getQueryParam('cmpDateTo1');
    $cmpType1 = getQueryParam('cmpType1') ?? 'all';
    $cmpDateFrom2 = getQueryParam('cmpDateFrom2');
    $cmpDateTo2 = getQueryParam('cmpDateTo2');
    $cmpType2 = getQueryParam('cmpType2') ?? 'all';

    if (!$shopId) jsonError('shopId is required');
    if (!userHasShopAccess($user, $shopId)) jsonError('Access denied to this shop', 403);

    $db = getDB();
    $utcOffsetMinutes = (int)(getQueryParam('utcOffset') ?? '0');

    // Helper to build date filter clauses
    $buildDateClauses = function ($from, $to) use ($utcOffsetMinutes) {
        $clauses = ''; $params = [];
        if ($from) {
            $df = (new DateTime($from . 'T00:00:00.000Z', new DateTimeZone('UTC')))
                ->modify("-{$utcOffsetMinutes} minutes")->format('Y-m-d H:i:s');
            $clauses .= " AND date >= :df";
            $params[':df'] = $df;
        }
        if ($to) {
            $dt = (new DateTime($to . 'T23:59:59.999Z', new DateTimeZone('UTC')))
                ->modify("-{$utcOffsetMinutes} minutes")->format('Y-m-d H:i:s');
            $clauses .= " AND date <= :dt";
            $params[':dt'] = $dt;
        }
        return [$clauses, $params];
    };

    $buildWhere = function ($dateClauses, $typeFilter = null) use ($shopId) {
        $typeClause = '';
        $typeParams = [];
        if ($typeFilter && $typeFilter !== 'all') {
            $typeClause = " AND expenseType = :et";
            $typeParams[':et'] = $typeFilter;
        }
        return [$dateClauses . $typeClause, $typeParams];
    };

    // Main query
    list($dateClauses, $dateParams) = $buildDateClauses($dateFrom, $dateTo);
    list($whereClauses, $whereExtraParams) = $buildWhere($dateClauses);
    $mainParams = array_merge([':shopId' => $shopId], $dateParams, $whereExtraParams);

    $stmt = $db->prepare("SELECT * FROM Expense WHERE shopId = :shopId {$whereClauses} ORDER BY date DESC LIMIT 50000");
    foreach ($mainParams as $k => $v) $stmt->bindValue($k, $v);
    $stmt->execute();
    $expenses = $stmt->fetchAll();

    // Summary
    $totalExpenses = 0; $dailyTotal = 0; $monthlyTotal = 0; $yearlyTotal = 0; $oneTimeTotal = 0;
    foreach ($expenses as $e) {
        $amt = (float)$e['amount'];
        $totalExpenses += $amt;
        $et = $e['expenseType'];
        if ($et === 'daily') $dailyTotal += $amt;
        elseif ($et === 'monthly') $monthlyTotal += $amt;
        elseif ($et === 'yearly') $yearlyTotal += $amt;
        elseif ($et === 'one_time') $oneTimeTotal += $amt;
    }

    // Expense type breakdown (for chart)
    $expenseTypeMap = [];
    foreach ($expenses as $e) {
        $et = $e['expenseType'];
        if (!isset($expenseTypeMap[$et])) {
            $expenseTypeMap[$et] = ['type' => $et, 'total' => 0, 'count' => 0];
        }
        $expenseTypeMap[$et]['total'] += (float)$e['amount'];
        $expenseTypeMap[$et]['count']++;
    }

    // Expenses by date (for chart)
    $expensesByDate = [];
    foreach ($expenses as $e) {
        $localDate = (new DateTime($e['date']))->modify("+{$utcOffsetMinutes} minutes");
        $dateKey = $localDate->format('Y-m-d');
        if (!isset($expensesByDate[$dateKey])) {
            $expensesByDate[$dateKey] = ['date' => $dateKey, 'total' => 0, 'count' => 0];
        }
        $expensesByDate[$dateKey]['total'] += (float)$e['amount'];
        $expensesByDate[$dateKey]['count']++;
    }
    $expenseTrendData = array_values($expensesByDate);
    usort($expenseTrendData, fn($a, $b) => $a['date'] <=> $b['date']);

    // Comparison (if params provided)
    $comparison = null;
    if ($cmpDateFrom1 && $cmpDateTo1 && $cmpDateFrom2 && $cmpDateTo2) {
        $sumPeriod = function ($from, $to, $type) use ($db, $shopId, $buildDateClauses, $buildWhere) {
            list($dc, $dp) = $buildDateClauses($from, $to);
            list($wc, $wp) = $buildWhere($dc, $type);
            $params = array_merge([':shopId' => $shopId], $dp, $wp);
            $stmt = $db->prepare("SELECT * FROM Expense WHERE shopId = :shopId {$wc} LIMIT 50000");
            foreach ($params as $k => $v) $stmt->bindValue($k, $v);
            $stmt->execute();
            $list = $stmt->fetchAll();

            $total = 0; $daily = 0; $monthly = 0; $yearly = 0; $oneTime = 0;
            foreach ($list as $e) {
                $amt = (float)$e['amount'];
                $total += $amt;
                $et = $e['expenseType'];
                if ($et === 'daily') $daily += $amt;
                elseif ($et === 'monthly') $monthly += $amt;
                elseif ($et === 'yearly') $yearly += $amt;
                elseif ($et === 'one_time') $oneTime += $amt;
            }
            return ['total' => $total, 'count' => count($list), 'dailyTotal' => $daily, 'monthlyTotal' => $monthly, 'yearlyTotal' => $yearly, 'oneTimeTotal' => $oneTime];
        };

        $p1 = $sumPeriod($cmpDateFrom1, $cmpDateTo1, $cmpType1);
        $p2 = $sumPeriod($cmpDateFrom2, $cmpDateTo2, $cmpType2);
        $difference = $p2['total'] - $p1['total'];
        $percentChange = $p1['total'] > 0 ? (($p2['total'] - $p1['total']) / $p1['total']) * 100 : 0;

        $comparison = [
            'period1'      => $p1,
            'period2'      => $p2,
            'difference'   => $difference,
            'percentChange' => $percentChange,
        ];
    }

    $mappedExpenses = array_map(function ($e) {
        return [
            'id'            => $e['id'],
            'expenseType'   => $e['expenseType'],
            'person'        => $e['person'] ?? '',
            'authorizedBy'  => $e['authorizedBy'] ?? '',
            'reason'        => $e['reason'],
            'amount'        => (float)$e['amount'],
            'paidFrom'      => $e['paidFrom'] ?? 'daily_sales',
            'date'          => formatDateFromDB($e['date']),
            'postedByName'  => $e['postedByName'] ?? '',
        ];
    }, $expenses);

    jsonSuccess([
        'expenses'            => $mappedExpenses,
        'summary'             => [
            'totalExpenses' => $totalExpenses,
            'totalEntries'  => count($expenses),
            'dailyTotal'    => $dailyTotal,
            'monthlyTotal'  => $monthlyTotal,
            'yearlyTotal'   => $yearlyTotal,
            'oneTimeTotal'  => $oneTimeTotal,
        ],
        'expenseTypeBreakdown' => array_values($expenseTypeMap),
        'expenseTrendData'    => $expenseTrendData,
        'comparison'          => $comparison,
    ]);
} catch (Throwable $e) {
    error_log('Expenses report error: ' . $e->getMessage());
    jsonError('Internal server error', 500);
}