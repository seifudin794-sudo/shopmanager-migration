<?php
/**
 * GET /api/cron/purge-recovery-bin — Delete DeletedItem records older than 7 days
 *     Authenticated via x-cron-secret header (no JWT)
 */
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];

if ($method !== 'GET' && $method !== 'POST') jsonError('Method not allowed', 405);

// Authenticate via cron secret
$secret = $_SERVER['HTTP_X_CRON_SECRET'] ?? '';
$cronSecret = getenv('CRON_SECRET') ?: '';
if (!$secret || $secret !== $cronSecret) {
    jsonError('Unauthorized', 401);
}

try {
    $db = getDB();

    // Find DeletedItems older than 7 days that are NOT yet permanently deleted
    $sevenDaysAgo = (new DateTime())->modify('-7 days')->format('Y-m-d H:i:s');

    $stmt = $db->prepare(
        "SELECT id, shopId, recordType, deletedBy, deletedByName
         FROM DeletedItem
         WHERE permanentlyDeleted = 0 AND deletedAt < ?"
    );
    $stmt->execute([$sevenDaysAgo]);
    $items = $stmt->fetchAll();

    $count = 0;
    foreach ($items as $item) {
        $stmt = $db->prepare(
            "UPDATE DeletedItem
             SET permanentlyDeleted = 1, permanentlyDeletedAt = NOW(),
                 permanentlyDeletedBy = 'cron', permanentlyDeletedByName = 'Cron Job'
             WHERE id = ?"
        );
        $stmt->execute([$item['id']]);
        $count++;
    }

    jsonSuccess([
        'purged'      => $count,
        'totalChecked'=> count($items),
        'message'     => "Purged {$count} expired recovery bin items",
    ]);
} catch (Throwable $e) {
    error_log('Cron purge-recovery-bin error: ' . $e->getMessage());
    jsonError('Internal server error', 500);
}