<?php
/**
 * GET   /api/shop/management/backup — List backups for a shop
 * POST  /api/shop/management/backup — Create a new JSON backup
 * PATCH /api/shop/management/backup — Restore from a backup
 */
require_once __DIR__ . '/../../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];

// ═══════════════════════════════════════════════════════════════════════════
// GET — List backups
// ═══════════════════════════════════════════════════════════════════════════
if ($method === 'GET') {
    $user = authenticate();
    if (!$user) jsonError('Unauthorized', 401);

    $shopId = getQueryParam('shopId');
    if (!$shopId) jsonError('shopId required');
    if (!userHasShopAccess($user, $shopId)) jsonError('Forbidden', 403);

    $includeAll = getQueryParam('all') === 'true';
    $mode = getQueryParam('mode');

    try {
        $db = getDB();

        // Activity mode — fetch backup activity log
        if ($mode === 'activity') {
            $sevenDaysAgo = (new DateTime())->modify('-7 days')->format('Y-m-d H:i:s');

            // Recent backups
            $stmt = $db->prepare(
                "SELECT * FROM Backup WHERE shopId = ? AND date >= ? ORDER BY date DESC"
            );
            $stmt->execute([$shopId, $sevenDaysAgo]);
            $recentBackups = $stmt->fetchAll();

            // Backup activities
            $stmt = $db->prepare(
                "SELECT ba.*, b.filename, b.fileSize, b.date AS backupDate, b.type
                 FROM BackupActivity ba
                 LEFT JOIN Backup b ON ba.backupId = b.id
                 WHERE ba.shopId = ? AND ba.date >= ?
                 ORDER BY ba.date DESC"
            );
            $stmt->execute([$shopId, $sevenDaysAgo]);
            $activities = $stmt->fetchAll();

            $combined = [];
            foreach ($recentBackups as $b) {
                $combined[] = [
                    'id'            => 'create-' . $b['id'],
                    'action'        => 'create',
                    'filename'      => $b['filename'],
                    'fileSize'      => $b['fileSize'],
                    'type'          => $b['type'] ?? 'manual',
                    'backupDate'    => formatDateFromDB($b['date']),
                    'performedBy'   => $b['createdBy'] ?? '',
                    'performedByName'=> $b['createdByName'] ?? 'System',
                    'date'          => formatDateFromDB($b['date']),
                ];
            }
            foreach ($activities as $a) {
                $combined[] = [
                    'id'             => $a['id'],
                    'action'         => $a['action'],
                    'filename'       => $a['filename'] ?? '',
                    'fileSize'       => $a['fileSize'] ?? '',
                    'type'           => $a['type'] ?? 'manual',
                    'backupDate'     => formatDateFromDB($a['backupDate']),
                    'performedBy'    => $a['performedBy'] ?? '',
                    'performedByName'=> $a['performedByName'] ?? 'Unknown',
                    'date'           => formatDateFromDB($a['date']),
                ];
            }

            usort($combined, fn($a, $b) => strtotime($b['date']) - strtotime($a['date']));

            // Group by day
            $grouped = [];
            foreach ($combined as $act) {
                $dayKey = (new DateTime($act['date']))->format('Y-m-d');
                $grouped[$dayKey][] = $act;
            }

            jsonSuccess(['data' => $combined, 'grouped' => $grouped]);
            exit;
        }

        // Normal list mode
        if ($includeAll) {
            $stmt = $db->prepare("SELECT * FROM Backup WHERE shopId = ? ORDER BY date DESC");
            $stmt->execute([$shopId]);
        } else {
            $sevenDaysAgo = (new DateTime())->modify('-7 days')->format('Y-m-d H:i:s');
            $stmt = $db->prepare("SELECT * FROM Backup WHERE shopId = ? AND date >= ? ORDER BY date DESC");
            $stmt->execute([$shopId, $sevenDaysAgo]);
        }
        $backups = $stmt->fetchAll();

        $result = array_map(function ($b) {
            return [
                'id'            => $b['id'],
                'filename'      => $b['filename'],
                'fileSize'      => $b['fileSize'],
                'type'          => $b['type'] ?? 'manual',
                'date'          => formatDateFromDB($b['date']),
                'createdByName' => $b['createdByName'] ?? null,
            ];
        }, $backups);

        jsonSuccess($result);
    } catch (Throwable $e) {
        error_log('List backups error: ' . $e->getMessage());
        jsonError('Failed to list backups', 500);
    }
    exit;
}

// ═══════════════════════════════════════════════════════════════════════════
// POST — Create a new backup
// ═══════════════════════════════════════════════════════════════════════════
if ($method === 'POST') {
    $user = authenticate();
    if (!$user) jsonError('Unauthorized', 401);

    $shopId = getQueryParam('shopId');
    if (!$shopId) jsonError('shopId required');
    if (!userHasShopAccess($user, $shopId)) jsonError('Forbidden', 403);
    if (!hasPermission($user, 'backup_database') && $user['role'] !== 'owner') {
        jsonError('Forbidden: backup permission required', 403);
    }

    $input = getJsonInput();
    $recordedBy = $input['recordedBy'] ?? '';
    $recordedByName = $input['recordedByName'] ?? '';

    try {
        $db = getDB();

        // Collect all shop data for JSON backup
        $tables = [
            'Stock', 'Sale', 'SaleEditHistory', 'Expense', 'StockPurchase',
            'StockPurchaseEditHistory', 'StockPurchasePayment', 'CreditSale',
            'CreditSaleEditHistory', 'CreditPayment', 'CashCredit',
            'CashCreditEditHistory', 'CashPayment', 'AccountBalance',
            'AccountTransaction', 'Supplier', 'SupplierPayment', 'ActivityLog',
            'DeletedItem', 'UsualExpense', 'StockHistory',
        ];

        $backupData = ['shopId' => $shopId, 'exportedAt' => (new DateTime())->format('c'), 'tables' => []];
        $totalRecords = 0;

        foreach ($tables as $table) {
            try {
                $stmt = $db->prepare("SELECT * FROM `{$table}` WHERE shopId = ?");
                $stmt->execute([$shopId]);
                $rows = $stmt->fetchAll();
                $backupData['tables'][$table] = $rows;
                $totalRecords += count($rows);
            } catch (Throwable $e) {
                // Table may not exist
                $backupData['tables'][$table] = [];
            }
        }

        // Shop settings
        $stmt = $db->prepare("SELECT * FROM Shop WHERE id = ?");
        $stmt->execute([$shopId]);
        $backupData['shop'] = $stmt->fetch();

        $stmt = $db->prepare("SELECT * FROM ShopModule WHERE shopId = ?");
        $stmt->execute([$shopId]);
        $backupData['modules'] = $stmt->fetchAll();

        $backupData['stats'] = [
            'tables' => count(array_filter($backupData['tables'], fn($t) => count($t) > 0)),
            'totalRecords' => $totalRecords,
        ];

        // Save JSON backup file
        $backupsDir = API_DIR . '/backups/json';
        if (!is_dir($backupsDir)) mkdir($backupsDir, 0755, true);

        $filename = "backup_{$shopId}_" . date('Y-m-d_His') . ".json";
        $filePath = $backupsDir . '/' . $filename;
        $jsonContent = json_encode($backupData, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
        file_put_contents($filePath, $jsonContent);

        $fileSize = strlen($jsonContent);
        $fileSizeFormatted = $fileSize > 1024 * 1024
            ? round($fileSize / (1024 * 1024), 2) . ' MB'
            : round($fileSize / 1024, 1) . ' KB';

        // Save backup record
        $backupId = generateId();
        $stmt = $db->prepare(
            "INSERT INTO Backup (id, shopId, filename, fileSize, type, date, createdBy, createdByName)
             VALUES (?, ?, ?, ?, 'manual', NOW(), ?, ?)"
        );
        $stmt->execute([$backupId, $shopId, $filename, $fileSizeFormatted, $recordedBy, $recordedByName]);

        // Clean up old backups (older than 7 days)
        $sevenDaysAgo = (new DateTime())->modify('-7 days')->format('Y-m-d H:i:s');
        $stmt = $db->prepare("SELECT id, filename FROM Backup WHERE shopId = ? AND date < ?");
        $stmt->execute([$shopId, $sevenDaysAgo]);
        $oldBackups = $stmt->fetchAll();
        foreach ($oldBackups as $old) {
            $oldPath = $backupsDir . '/' . $old['filename'];
            if (file_exists($oldPath)) unlink($oldPath);
            $stmt = $db->prepare("DELETE FROM Backup WHERE id = ?");
            $stmt->execute([$old['id']]);
        }

        jsonSuccess([
            'id'      => $backupId,
            'filename'=> $filename,
            'fileSize'=> $fileSizeFormatted,
            'type'    => 'manual',
            'date'    => (new DateTime())->format('c'),
            'stats'   => $backupData['stats'],
        ], 201);
    } catch (Throwable $e) {
        error_log('Create backup error: ' . $e->getMessage());
        jsonError('Failed to create backup', 500);
    }
    exit;
}

// ═══════════════════════════════════════════════════════════════════════════
// PATCH — Restore from a backup
// ═══════════════════════════════════════════════════════════════════════════
if ($method === 'PATCH') {
    $user = authenticate();
    if (!$user) jsonError('Unauthorized', 401);

    if ($user['role'] !== 'owner') jsonError('Forbidden: owner access required for restore', 403);

    $shopId = getQueryParam('shopId');
    if (!$shopId) jsonError('shopId required');
    if (!userHasShopAccess($user, $shopId)) jsonError('Forbidden', 403);

    $input = getJsonInput();
    $backupId = $input['backupId'] ?? '';
    if (!$backupId) jsonError('backupId required');

    try {
        $db = getDB();

        $stmt = $db->prepare("SELECT * FROM Backup WHERE id = ?");
        $stmt->execute([$backupId]);
        $backup = $stmt->fetch();
        if (!$backup) jsonError('Backup not found', 404);
        if ($backup['shopId'] !== $shopId) jsonError('Backup does not belong to this shop', 403);

        // Find backup file
        $backupsDir = API_DIR . '/backups/json';
        $filePath = $backupsDir . '/' . $backup['filename'];
        if (!file_exists($filePath)) {
            $filePath = API_DIR . '/backups/' . $backup['filename'];
        }
        if (!file_exists($filePath)) jsonError('Backup file not found on disk', 404);

        $jsonContent = file_get_contents($filePath);
        $backupData = json_decode($jsonContent, true);
        if (!$backupData) jsonError('Invalid backup file');

        // Restore tables
        $insertableTables = [
            'Stock', 'Sale', 'SaleEditHistory', 'Expense', 'StockPurchase',
            'StockPurchaseEditHistory', 'StockPurchasePayment', 'CreditSale',
            'CreditSaleEditHistory', 'CreditPayment', 'CashCredit',
            'CashCreditEditHistory', 'CashPayment', 'AccountBalance',
            'AccountTransaction', 'Supplier', 'SupplierPayment',
            'UsualExpense', 'StockHistory',
        ];

        foreach ($insertableTables as $table) {
            $rows = $backupData['tables'][$table] ?? [];
            if (empty($rows)) continue;

            // Truncate existing data for this shop
            try {
                $stmt = $db->prepare("DELETE FROM `{$table}` WHERE shopId = ?");
                $stmt->execute([$shopId]);
            } catch (Throwable $e) { /* table may not exist */ }

            // Get column names from first row
            $columns = array_keys($rows[0]);
            $placeholders = implode(', ', array_fill(0, count($columns), '?'));
            $columnList = '`' . implode('`, `', $columns) . '`';
            $sql = "INSERT INTO `{$table}` ({$columnList}) VALUES ({$placeholders})";

            foreach ($rows as $row) {
                try {
                    $stmt = $db->prepare($sql);
                    $stmt->execute(array_values($row));
                } catch (Throwable $e) {
                    error_log("Restore error for {$table}: " . $e->getMessage());
                }
            }
        }

        $performedByName = $user['fullName'] ?: $user['username'];

        // Record restore activity
        $stmt = $db->prepare(
            "INSERT INTO BackupActivity (id, shopId, backupId, action, performedBy, performedByName, date)
             VALUES (?, ?, ?, 'restore', ?, ?, NOW())"
        );
        $stmt->execute([generateId(), $shopId, $backupId, $user['id'], $performedByName]);

        logActivity($db, $shopId, $user['id'] ?? '', 'backup_restored',
            "Restored backup from " . formatDateFromDB($backup['date']) . " (file: {$backup['filename']})");

        jsonSuccess(['message' => 'Backup restored successfully. The page will reload to apply changes.']);
    } catch (Throwable $e) {
        error_log('Restore backup error: ' . $e->getMessage());
        jsonError('Failed to restore backup', 500);
    }
    exit;
}

jsonError('Method not allowed', 405);