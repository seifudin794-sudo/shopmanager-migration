<?php
/**
 * POST /api/shop/profile/password — Change user password
 *     (The TS source uses PUT, but task description says POST)
 */
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];

if ($method !== 'POST' && $method !== 'PUT') jsonError('Method not allowed', 405);

$user = authenticate();
if (!$user) jsonError('Unauthorized', 401);

$input = getJsonInput();

$currentPassword = $input['currentPassword'] ?? '';
$newPassword     = $input['newPassword'] ?? '';

if (!$currentPassword) jsonError('Current password is required');
if (strlen($newPassword) < 6) jsonError('Password must be at least 6 characters');
if (strlen($newPassword) > 200) jsonError('Password too long');

try {
    $db = getDB();

    $stmt = $db->prepare("SELECT passwordHash FROM User WHERE id = ?");
    $stmt->execute([$user['id']]);
    $dbUser = $stmt->fetch();
    if (!$dbUser) jsonError('User not found', 404);

    if (!verifyPassword($currentPassword, $dbUser['passwordHash'])) {
        jsonError('Current password is incorrect', 401);
    }

    // Update password
    $newHash = hashPassword($newPassword);
    $stmt = $db->prepare("UPDATE User SET passwordHash = ?, updatedAt = NOW() WHERE id = ?");
    $stmt->execute([$newHash, $user['id']]);

    // Revoke all existing tokens (tokenIat = 0)
    try {
        $stmt = $db->prepare(
            "INSERT INTO TokenRevocation (id, userId, tokenIat, reason, createdAt)
             VALUES (?, ?, 0, 'password_change', NOW())"
        );
        $stmt->execute([generateId(), $user['id']]);
    } catch (Throwable $e) { /* TokenRevocation table may not exist yet */ }

    logActivity($db, $user['shopId'] ?? '', $user['id'], 'change_password', 'Changed account password');

    jsonSuccess(['message' => 'Password changed successfully']);
} catch (Throwable $e) {
    error_log('Change password error: ' . $e->getMessage());
    jsonError('Failed to change password', 500);
}