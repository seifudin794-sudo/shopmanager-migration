<?php
/**
 * GET  /api/owner/system-status — System status (DB size, uptime, backups).
 * POST /api/owner/system-status — Trigger a database backup.
 */
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    try {
        $user = requireOwner();
        $db = getDB();

        // Get DB size
        $stmt = $db->prepare("SELECT ROUND(SUM(data_length + index_length) / 1024 / 1024, 2) AS size FROM information_schema.tables WHERE table_schema = ?");
        $stmt->execute([DB_NAME]);
        $dbSize = $stmt->fetchColumn() ?: '0';
        $dbSizeStr = is_numeric($dbSize) ? $dbSize . ' MB' : $dbSize;

        // Count tables
        $stmt = $db->prepare("SELECT COUNT(*) AS cnt FROM information_schema.tables WHERE table_schema = ?");
        $stmt->execute([DB_NAME]);
        $tableCount = (int) $stmt->fetchColumn();

        // Uptime
        $uptimeSeconds = time() - ($_SERVER['REQUEST_TIME'] ?? time());
        $days = floor($uptimeSeconds / 86400);
        $hours = floor(($uptimeSeconds % 86400) / 3600);
        $minutes = floor(($uptimeSeconds % 3600) / 60);
        $uptimeStr = "{$days}d {$hours}h {$minutes}m";

        // Backups
        try {
            $stmt = $db->prepare("SELECT b.id, b.filename, b.fileSize, b.date, b.createdBy, b.createdByName, s.name AS shop_name FROM Backup b LEFT JOIN Shop s ON b.shopId = s.id ORDER BY b.date DESC LIMIT 20");
            $stmt->execute();
            $backups = $stmt->fetchAll();

            $backupResult = [];
            foreach ($backups as $b) {
                $backupResult[] = [
                    'id' => $b['id'], 'filename' => $b['filename'], 'fileSize' => $b['fileSize'],
                    'date' => formatDateFromDB($b['date']), 'shopName' => $b['shop_name'] ?: '',
                    'createdBy' => $b['createdBy'] ?: '', 'createdByName' => $b['createdByName'] ?: 'System',
                ];
            }
            $lastBackup = !empty($backupResult) ? $backupResult[0]['date'] : null;
        } catch (Throwable $e) {
            $backupResult = [];
            $lastBackup = null;
        }

        jsonSuccess([
            'server' => ['status' => 'online', 'uptime' => $uptimeStr, 'version' => '1.0.0'],
            'database' => ['status' => 'online', 'size' => $dbSizeStr, 'tables' => $tableCount],
            'storage' => ['used' => (float) $dbSize, 'total' => 100, 'unit' => 'MB'],
            'backups' => $backupResult,
            'lastBackup' => $lastBackup,
        ]);
    } catch (Throwable $e) {
        error_log("System status error: {$e->getMessage()}");
        jsonError('Failed to fetch system status', 500);
    }
}

elseif ($method === 'POST') {
    try {
        $ownerUser = requireOwner();
        $db = getDB();

        $input = getJsonInput();
        $action = $input['action'] ?? '';

        if ($action !== 'backup') { jsonError('Invalid action'); }

        $stmt = $db->prepare("SELECT id, name FROM Shop LIMIT 1");
        $stmt->execute();
        $shop = $stmt->fetch();
        if (!$shop) { jsonError('No shops to backup'); }

        // Create backup using mysqldump
        $timestamp = date('Y-m-d_H-i-s');
        $filename = "backup-{$timestamp}.sql";
        $backupDir = UPLOADS_DIR . '/../backups';

        if (!is_dir($backupDir)) {
            mkdir($backupDir, 0755, true);
        }

        $backupPath = $backupDir . '/' . $filename;
        $dumpCmd = "mysqldump -h " . escapeshellarg(DB_HOST) .
                   " -u " . escapeshellarg(DB_USER) .
                   (DB_PASS ? " -p" . escapeshellarg(DB_PASS) : '') .
                   " " . escapeshellarg(DB_NAME) .
                   " > " . escapeshellarg($backupPath) . " 2>&1";

        exec($dumpCmd, $output, $returnCode);

        if ($returnCode !== 0 && !file_exists($backupPath)) {
            error_log("Backup dump error: " . implode("\n", $output));
            jsonError('Failed to create backup file', 500);
        }

        $fileSize = file_exists($backupPath) ? round(filesize($backupPath) / 1024, 2) . ' KB' : '0 KB';

        $backupId = generateId();
        $stmt = $db->prepare("INSERT INTO Backup (id, shopId, filename, fileSize, createdBy, createdByName, date) VALUES (?, ?, ?, ?, ?, ?, NOW())");
        $stmt->execute([$backupId, $shop['id'], $filename, $fileSize, $ownerUser['id'], $ownerUser['fullName'] ?: $ownerUser['username']]);

        logActivity($db, $shop['id'], $ownerUser['id'], 'backup', "Database backup created: {$filename}");

        jsonSuccess([
            'backup' => ['id' => $backupId, 'filename' => $filename, 'fileSize' => $fileSize, 'shopId' => $shop['id']],
            'message' => 'Backup created successfully',
        ]);
    } catch (Throwable $e) {
        error_log("Backup error: {$e->getMessage()}");
        jsonError('Backup operation failed', 500);
    }
} else {
    jsonError('Method not allowed', 405);
}
