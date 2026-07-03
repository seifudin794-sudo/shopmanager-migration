<?php
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];
$user = authenticate();
if (!$user) jsonError('Unauthorized', 401);

if ($method !== 'GET') jsonError('Method not allowed', 405);

$db = getDB();

$shopId = getQueryParam('shopId');
$type = getQueryParam('type'); // credit | cash | supplier | stock_purchase

if (!$shopId) jsonError('shopId is required');
if (!userHasShopAccess($user, $shopId)) jsonError('Access denied to this shop', 403);

$page = max(1, (int)getQueryParam('page', '1'));
$limit = min(1000, (int)getQueryParam('limit', '500'));
$offset = ($page - 1) * $limit;

$result = [];

// Credit payments
if (!$type || $type === 'credit') {
    $stmt = $db->prepare(
        "SELECT cp.id, cp.creditSaleId, cp.amount, cp.date, cs.creditorName, cs.itemName
         FROM CreditPayment cp
         JOIN CreditSale cs ON cp.creditSaleId = cs.id
         WHERE cp.shopId = ?
         ORDER BY cp.date DESC LIMIT ? OFFSET ?"
    );
    $stmt->execute([$shopId, $limit, $offset]);
    $result['credit'] = array_map(function ($p) {
        return [
            'id' => $p['id'],
            'creditSaleId' => $p['creditSaleId'],
            'creditorName' => $p['creditorName'],
            'itemName' => $p['itemName'],
            'amount' => (float)$p['amount'],
            'date' => formatDateFromDB($p['date']),
        ];
    }, $stmt->fetchAll());
}

// Cash payments
if (!$type || $type === 'cash') {
    $stmt = $db->prepare(
        "SELECT cp.id, cp.cashCreditId, cp.amount, cp.date, cc.creditorName
         FROM CashPayment cp
         JOIN CashCredit cc ON cp.cashCreditId = cc.id
         WHERE cp.shopId = ?
         ORDER BY cp.date DESC LIMIT ? OFFSET ?"
    );
    $stmt->execute([$shopId, $limit, $offset]);
    $result['cash'] = array_map(function ($p) {
        return [
            'id' => $p['id'],
            'cashCreditId' => $p['cashCreditId'],
            'creditorName' => $p['creditorName'],
            'amount' => (float)$p['amount'],
            'date' => formatDateFromDB($p['date']),
        ];
    }, $stmt->fetchAll());
}

// Supplier payments
if (!$type || $type === 'supplier') {
    $stmt = $db->prepare(
        "SELECT sp.id, sp.supplierId, sp.amount, sp.deductFromSales, sp.date, s.supplierName, s.itemName
         FROM SupplierPayment sp
         JOIN Supplier s ON sp.supplierId = s.id
         WHERE sp.shopId = ?
         ORDER BY sp.date DESC LIMIT ? OFFSET ?"
    );
    $stmt->execute([$shopId, $limit, $offset]);
    $result['supplier'] = array_map(function ($p) {
        return [
            'id' => $p['id'],
            'supplierId' => $p['supplierId'],
            'supplierName' => $p['supplierName'],
            'itemName' => $p['itemName'],
            'amount' => (float)$p['amount'],
            'deductFromSales' => (bool)$p['deductFromSales'],
            'date' => formatDateFromDB($p['date']),
        ];
    }, $stmt->fetchAll());
}

// Stock purchase payments
if (!$type || $type === 'stock_purchase') {
    $stmt = $db->prepare(
        "SELECT sp.id, sp.stockPurchaseId, sp.paymentType, sp.amount, sp.paymentMode, sp.date
         FROM StockPurchasePayment sp
         WHERE sp.shopId = ?
         ORDER BY sp.date DESC LIMIT ? OFFSET ?"
    );
    $stmt->execute([$shopId, $limit, $offset]);
    $result['stock_purchase'] = array_map(function ($p) {
        return [
            'id' => $p['id'],
            'stockPurchaseId' => $p['stockPurchaseId'],
            'paymentType' => $p['paymentType'],
            'amount' => (float)$p['amount'],
            'paymentMode' => $p['paymentMode'],
            'date' => formatDateFromDB($p['date']),
        ];
    }, $stmt->fetchAll());
}

jsonSuccess($result);