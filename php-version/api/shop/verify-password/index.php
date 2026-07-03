<?php
/**
 * POST /api/shop/verify-password — Verify user's current password
 */
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];

if ($method !== 'POST') jsonError('Method not allowed', 405);

$user = authenticate();
if (!$user) jsonError('Unauthorized', 401);

$input = getJsonInput();
$password = $input['password'] ?? '';
if (!$password) jsonError('Password is required');

try {
    $db = getDB();

    $stmt = $db->prepare("SELECT passwordHash FROM User WHERE id = ?");
    $stmt->execute([$user['id']]);
    $dbUser = $stmt->fetch();
    if (!$dbUser) jsonError('User not found', 404);

    if (!verifyPassword($password, $dbUser['passwordHash'])) {
        jsonError('Incorrect password', 401);
    }

    jsonSuccess(null, 200);
} catch (Throwable $e) {
    error_log('Verify password error: ' . $e->getMessage());
    jsonError('Verification failed', 500);
}