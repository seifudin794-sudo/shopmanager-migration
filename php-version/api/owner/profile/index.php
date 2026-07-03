<?php
/**
 * PUT /api/owner/profile — Update authenticated owner's profile or change password.
 */
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];

if ($method !== 'PUT') {
    jsonError('Method not allowed', 405);
}

try {
    $user = authenticate();
    if (!$user) { jsonError('Unauthorized', 401); }

    $db = getDB();
    $input = getJsonInput();
    $action = $input['action'] ?? '';

    // ── Update profile info ──
    if (!$action || $action === 'edit') {
        $updateFields = [];
        $updateValues = [];

        foreach (['fullName', 'email', 'phone'] as $field) {
            if (array_key_exists($field, $input)) {
                $updateFields[] = "{$field} = ?";
                $updateValues[] = $input[$field];
            }
        }

        if (!empty($updateFields)) {
            $sql = "UPDATE User SET " . implode(', ', $updateFields) . ", updatedAt = NOW() WHERE id = ?";
            $updateValues[] = $user['id'];
            $stmt = $db->prepare($sql);
            $stmt->execute($updateValues);
        }

        $stmt = $db->prepare("SELECT id, username, fullName, role, email, phone FROM User WHERE id = ?");
        $stmt->execute([$user['id']]);
        $updated = $stmt->fetch();

        jsonSuccess([
            'user' => [
                'id' => $updated['id'], 'username' => $updated['username'],
                'fullName' => $updated['fullName'], 'role' => $updated['role'],
                'email' => $updated['email'], 'phone' => $updated['phone'],
            ],
        ]);
    }

    // ── Change password ──
    if ($action === 'changePassword') {
        $currentPassword = $input['currentPassword'] ?? '';
        $newPassword = $input['newPassword'] ?? '';

        if (!$currentPassword || !$newPassword) {
            jsonError('Current and new passwords are required');
        }

        $stmt = $db->prepare("SELECT passwordHash FROM User WHERE id = ?");
        $stmt->execute([$user['id']]);
        $dbUser = $stmt->fetch();
        if (!$dbUser) { jsonError('User not found', 404); }

        if (!verifyPassword($currentPassword, $dbUser['passwordHash'])) {
            jsonError('Current password is incorrect', 401);
        }

        if (strlen($newPassword) < 6) {
            jsonError('Password must be at least 6 characters');
        }

        $newHash = hashPassword($newPassword);
        $stmt = $db->prepare("UPDATE User SET passwordHash = ?, updatedAt = NOW() WHERE id = ?");
        $stmt->execute([$newHash, $user['id']]);

        try {
            $stmt = $db->prepare("INSERT INTO TokenRevocation (id, userId, tokenIat, reason, createdAt) VALUES (?, ?, 0, 'password_change', NOW())");
            $stmt->execute([generateId(), $user['id']]);
        } catch (Throwable $e) {}

        logActivity($db, $user['shopId'], $user['id'], 'update', 'Password changed');

        jsonSuccess(['message' => 'Password changed successfully']);
    }

    jsonError('Invalid action');
} catch (Throwable $e) {
    error_log("Profile update error: {$e->getMessage()}");
    jsonError('Failed to update profile', 500);
}
