<?php
/**
 * GET /api/download — Serve the source code zip file (owner only).
 */
require_once __DIR__ . '/../../config/helpers.php';

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    jsonError('Method not allowed', 405);
}

try {
    $user = authenticate();
    if (!$user) {
        jsonError('Unauthorized', 401);
    }

    // Only owners can download source code
    if ($user['role'] !== 'owner') {
        jsonError('Forbidden: Owner access required', 403);
    }

    $filePath = API_DIR . '/download/missanpro-source.txt.zip';

    if (!file_exists($filePath)) {
        jsonError('File not found', 404);
    }

    $fileSize = filesize($filePath);

    // Override content-type for file download
    header('Content-Type: application/zip');
    header('Content-Disposition: attachment; filename="missanpro-source.zip"');
    header('Content-Length: ' . $fileSize);
    header('Cache-Control: no-cache');

    readfile($filePath);
    exit;
} catch (Throwable $e) {
    error_log("Download error: {$e->getMessage()}");
    jsonError('Download failed', 500);
}