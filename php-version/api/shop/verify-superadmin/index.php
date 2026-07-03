<?php
/**
 * POST /api/shop/verify-superadmin — Verify superadmin password for sensitive operations
 */
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];

if ($method !== 'POST') jsonError('Method not allowed', 405);

$user = authenticate();
if (!$user) jsonError('Unauthorized', 401);

$input = getJsonInput();
$password = $input['password'] ?? '';
$shopId  = $input['shopId'] ?? $user['shopId'] ?? '';

if (!$password) jsonError('Password is required');

try {
    $db = getDB();

    $stmt = $db->prepare("SELECT passwordHash FROM User WHERE shopId = ? AND role = 'superadmin' LIMIT 1");
    $stmt->execute([$shopId]);
    $superadmin = $stmt->fetch();

    if (!$superadmin) jsonError('No superadmin found for this shop', 404);

    if (!verifyPassword($password, $superadmin['passwordHash'])) {
        jsonError('Incorrect superadmin password', 401);
    }

    jsonSuccess(null, 200);
} catch (Throwable $e) {
    error_log('Verify superadmin password error: ' . $e->getMessage());
    jsonError('Verification failed', 500);
}