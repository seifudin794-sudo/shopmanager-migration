<?php
/**
 * GET /api/shop/management/backup/download — Download a backup file
 *     ?shopId=xxx&backupId=xxx
 */
require_once __DIR__ . '/../../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];

if ($method !== 'GET') jsonError('Method not allowed', 405);

$user = authenticate();
if (!$user) jsonError('Unauthorized', 401);

$shopId = getQueryParam('shopId');
if (!$shopId) jsonError('shopId required');
if (!userHasShopAccess($user, $shopId)) jsonError('Forbidden', 403);

$backupId = getQueryParam('backupId');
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

    $fileContent = file_get_contents($filePath);
    $fileSize = strlen($fileContent);

    $performedByName = $user['fullName'] ?: $user['username'];

    // Record download activity
    $stmt = $db->prepare(
        "INSERT INTO BackupActivity (id, shopId, backupId, action, performedBy, performedByName, date)
         VALUES (?, ?, ?, 'download', ?, ?, NOW())"
    );
    $stmt->execute([generateId(), $shopId, $backupId, $user['id'] ?? '', $performedByName]);

    logActivity($db, $shopId, $user['id'] ?? '', 'backup_downloaded',
        "Downloaded backup: {$backup['filename']}");

    // Send file as download
    header('Content-Type: application/json');
    header('Content-Disposition: attachment; filename="' . $backup['filename'] . '"');
    header('Content-Length: ' . $fileSize);
    header('X-Content-Type-Options: nosniff');
    http_response_code(200);
    echo $fileContent;
    exit;
} catch (Throwable $e) {
    error_log('Download backup error: ' . $e->getMessage());
    jsonError('Failed to download backup', 500);
}