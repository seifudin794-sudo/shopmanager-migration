<?php
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];
$user = authenticate();

if (!$user) {
    jsonError('Unauthorized', 401);
}

$db = getDB();

/**
 * Convert a YYYY-MM-DD date string to UTC midnight start of that day
 */
function parseDateStart(string $dateStr): string {
    return $dateStr . ' 00:00:00';
}

/**
 * Convert a YYYY-MM-DD date string to UTC end of that day (23:59:59)
 */
function parseDateEnd(string $dateStr): string {
    return $dateStr . ' 23:59:59';
}

try {
    // ════════════════════════════════════════════════════════════════════
    // GET: Payment summary for date range
    // ════════════════════════════════════════════════════════════════════
    if ($method === 'GET') {
        $shopId = getQueryParam('shopId');
        $dateFrom = getQueryParam('dateFrom');
        $dateTo = getQueryParam('dateTo');

        if (!$shopId) {
            jsonError('shopId is required');
        }

        if (!userHasShopAccess($user, $shopId)) {
            jsonError('Access denied', 403);
        }

        if (!$dateFrom || !$dateTo) {
            jsonError('dateFrom and dateTo are required');
        }

        $dayStart = parseDateStart($dateFrom);
        $dayEnd = parseDateEnd($dateTo);

        // Try to find existing correction for this date range
        $stmt = $db->prepare(
            "SELECT * FROM PaymentSummaryCorrection WHERE shopId = ? AND dateFrom = ? AND dateTo = ? LIMIT 1"
        );
        $stmt->execute([$shopId, $dayStart, $dayEnd]);
        $correction = $stmt->fetch();

        if ($correction) {
            jsonSuccess([
                'cashTotal' => (float)$correction['cashTotal'],
                'mpesaTotal' => (float)$correction['mpesaTotal'],
                'bankTotal' => (float)$correction['bankTotal'],
                'total' => (float)$correction['cashTotal'] + (float)$correction['mpesaTotal'] + (float)$correction['bankTotal'],
                'corrected' => true,
                'correctedBy' => $correction['correctedByName'],
                'correctedAt' => formatDateFromDB($correction['updatedAt']),
            ]);
        }

        // No correction found — return raw totals from sales
        $stmt = $db->prepare(
            "SELECT paymentMode, totalPrice FROM Sale
             WHERE shopId = ? AND date >= ? AND date < DATE_ADD(?, INTERVAL 1 SECOND)
             LIMIT 50000"
        );
        $stmt->execute([$shopId, $dayStart, $dayEnd]);
        $sales = $stmt->fetchAll();

        $cashTotal = 0;
        $mpesaTotal = 0;
        $bankTotal = 0;

        foreach ($sales as $s) {
            $amt = (float)$s['totalPrice'];
            switch ($s['paymentMode']) {
                case 'cash': $cashTotal += $amt; break;
                case 'mpesa': $mpesaTotal += $amt; break;
                case 'bank': $bankTotal += $amt; break;
            }
        }

        jsonSuccess([
            'cashTotal' => $cashTotal,
            'mpesaTotal' => $mpesaTotal,
            'bankTotal' => $bankTotal,
            'total' => $cashTotal + $mpesaTotal + $bankTotal,
            'corrected' => false,
        ]);
    }

    // ════════════════════════════════════════════════════════════════════
    // POST: Save/override payment summary correction
    // ════════════════════════════════════════════════════════════════════
    if ($method === 'POST') {
        if (!hasPermission($user, 'edit_sale') && $user['role'] !== 'owner') {
            jsonError('No permission to adjust payments', 403);
        }

        $input = getJsonInput();
        $shopId = $input['shopId'] ?? '';
        $dateFrom = $input['dateFrom'] ?? '';
        $dateTo = $input['dateTo'] ?? '';
        $newCashTotal = $input['newCashTotal'] ?? 0;
        $newMpesaTotal = $input['newMpesaTotal'] ?? 0;
        $newBankTotal = $input['newBankTotal'] ?? 0;

        if (!$shopId || !$dateFrom || !$dateTo) {
            jsonError('shopId, dateFrom, and dateTo are required');
        }

        if (!userHasShopAccess($user, $shopId)) {
            jsonError('Access denied', 403);
        }

        $dayStart = parseDateStart($dateFrom);
        $dayEnd = parseDateEnd($dateTo);

        $cashTotal = (float)$newCashTotal;
        $mpesaTotal = (float)$newMpesaTotal;
        $bankTotal = (float)$newBankTotal;

        // ─── Enforce "no addition/subtraction" rule ───
        $stmt = $db->prepare(
            "SELECT paymentMode, totalPrice FROM Sale
             WHERE shopId = ? AND date >= ? AND date < DATE_ADD(?, INTERVAL 1 SECOND)
             LIMIT 50000"
        );
        $stmt->execute([$shopId, $dayStart, $dayEnd]);
        $sales = $stmt->fetchAll();

        $rawCashTotal = 0;
        $rawMpesaTotal = 0;
        $rawBankTotal = 0;

        foreach ($sales as $s) {
            $amt = (float)$s['totalPrice'];
            switch ($s['paymentMode']) {
                case 'cash': $rawCashTotal += $amt; break;
                case 'mpesa': $rawMpesaTotal += $amt; break;
                case 'bank': $rawBankTotal += $amt; break;
            }
        }

        $rawTotal = $rawCashTotal + $rawMpesaTotal + $rawBankTotal;
        $newTotal = $cashTotal + $mpesaTotal + $bankTotal;

        if (abs($rawTotal - $newTotal) > 0.01) {
            $discrepancy = abs($rawTotal - $newTotal);
            jsonError(round($discrepancy) . " missing. You cannot add or remove total money — only redistribute between payment methods.");
        }

        // ─── Check for existing correction to calculate diffs ───
        $stmt = $db->prepare(
            "SELECT * FROM PaymentSummaryCorrection WHERE shopId = ? AND dateFrom = ? AND dateTo = ? LIMIT 1"
        );
        $stmt->execute([$shopId, $dayStart, $dayEnd]);
        $existingCorrection = $stmt->fetch();

        $prevCash = $existingCorrection ? (float)$existingCorrection['cashTotal'] : $rawCashTotal;
        $prevMpesa = $existingCorrection ? (float)$existingCorrection['mpesaTotal'] : $rawMpesaTotal;
        $prevBank = $existingCorrection ? (float)$existingCorrection['bankTotal'] : $rawBankTotal;

        // Calculate the net adjustment needed for account balances
        $cashDiff = $cashTotal - $prevCash;
        $mpesaDiff = $mpesaTotal - $prevMpesa;
        $bankDiff = $bankTotal - $prevBank;

        // ─── Adjust account balances ───
        $account = getOrCreateAccountBalance($db, $shopId);

        if ($cashDiff !== 0 || $mpesaDiff !== 0 || $bankDiff !== 0) {
            $newCashBal = (float)$account['cashBalance'] + $cashDiff;
            $newMpesaBal = (float)$account['mpesaBalance'] + $mpesaDiff;
            $newBankBal = (float)$account['bankBalance'] + $bankDiff;

            $stmt = $db->prepare("UPDATE AccountBalance SET cashBalance = ?, mpesaBalance = ?, bankBalance = ? WHERE shopId = ?");
            $stmt->execute([$newCashBal, $newMpesaBal, $newBankBal, $shopId]);

            $userName = $user['fullName'] ?? $user['username'];

            if ($cashDiff !== 0) {
                createAccountTransaction($db, [
                    'shopId' => $shopId,
                    'accountBalanceId' => $account['id'],
                    'type' => 'payment_correction',
                    'fromAccount' => $cashDiff > 0 ? 'external' : 'cash',
                    'toAccount' => $cashDiff > 0 ? 'cash' : 'external',
                    'amount' => abs($cashDiff),
                    'description' => "Payment correction: Cash " . ($cashDiff > 0 ? '+' : '') . formatCurrency($cashDiff) . " ({$dateFrom} to {$dateTo}) — by {$userName}",
                    'recordedBy' => $user['id'],
                    'recordedByName' => $userName,
                ]);
            }

            if ($mpesaDiff !== 0) {
                createAccountTransaction($db, [
                    'shopId' => $shopId,
                    'accountBalanceId' => $account['id'],
                    'type' => 'payment_correction',
                    'fromAccount' => $mpesaDiff > 0 ? 'external' : 'mpesa',
                    'toAccount' => $mpesaDiff > 0 ? 'mpesa' : 'external',
                    'amount' => abs($mpesaDiff),
                    'description' => "Payment correction: M-Pesa " . ($mpesaDiff > 0 ? '+' : '') . formatCurrency($mpesaDiff) . " ({$dateFrom} to {$dateTo}) — by {$userName}",
                    'recordedBy' => $user['id'],
                    'recordedByName' => $userName,
                ]);
            }

            if ($bankDiff !== 0) {
                createAccountTransaction($db, [
                    'shopId' => $shopId,
                    'accountBalanceId' => $account['id'],
                    'type' => 'payment_correction',
                    'fromAccount' => $bankDiff > 0 ? 'external' : 'bank',
                    'toAccount' => $bankDiff > 0 ? 'bank' : 'external',
                    'amount' => abs($bankDiff),
                    'description' => "Payment correction: Bank " . ($bankDiff > 0 ? '+' : '') . formatCurrency($bankDiff) . " ({$dateFrom} to {$dateTo}) — by {$userName}",
                    'recordedBy' => $user['id'],
                    'recordedByName' => $userName,
                ]);
            }
        }

        // ─── Upsert the correction record ───
        if ($existingCorrection) {
            $stmt = $db->prepare(
                "UPDATE PaymentSummaryCorrection SET cashTotal = ?, mpesaTotal = ?, bankTotal = ?, correctedBy = ?, correctedByName = ?, updatedAt = NOW()
                 WHERE id = ?"
            );
            $stmt->execute([$cashTotal, $mpesaTotal, $bankTotal, $user['id'], $user['fullName'] ?? $user['username'], $existingCorrection['id']]);
        } else {
            $stmt = $db->prepare(
                "INSERT INTO PaymentSummaryCorrection (id, shopId, dateFrom, dateTo, cashTotal, mpesaTotal, bankTotal, correctedBy, correctedByName, createdAt, updatedAt)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())"
            );
            $stmt->execute([generateId(), $shopId, $dayStart, $dayEnd, $cashTotal, $mpesaTotal, $bankTotal, $user['id'], $user['fullName'] ?? $user['username']]);
        }

        // Log activity
        logActivity($db, $shopId, $user['id'], 'edit_payment_summary',
            "Payment summary corrected ({$dateFrom} to {$dateTo}): Cash " . formatCurrency($cashTotal) . ", M-Pesa " . formatCurrency($mpesaTotal) . ", Bank " . formatCurrency($bankTotal));

        jsonSuccess([
            'cashTotal' => $cashTotal,
            'mpesaTotal' => $mpesaTotal,
            'bankTotal' => $bankTotal,
            'total' => $cashTotal + $mpesaTotal + $bankTotal,
        ]);
    }

} catch (Throwable $error) {
    error_log('Payment summary endpoint error: ' . $error->getMessage());
    jsonError('Internal server error', 500);
}