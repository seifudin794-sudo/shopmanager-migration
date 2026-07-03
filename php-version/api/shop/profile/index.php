<?php
/**
 * GET /api/shop/profile — Get current user's profile
 * PUT /api/shop/profile — Update user profile (name, email, phone, profilePhoto)
 */
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];

// ────────────────────────────────────────────────────────────────────────────
// GET — Return current user's profile
// ────────────────────────────────────────────────────────────────────────────
if ($method === 'GET') {
    $user = authenticate();
    if (!$user) jsonError('Unauthorized', 401);

    jsonSuccess([
        'id'           => $user['id'],
        'username'     => $user['username'],
        'fullName'     => $user['fullName'],
        'email'        => $user['email'] ?? '',
        'phone'        => $user['phone'] ?? '',
        'role'         => $user['role'],
        'ownerType'    => $user['ownerType'] ?? '',
        'shopId'       => $user['shopId'],
        'profilePhoto' => $user['profilePhoto'] ?? '',
        'suspended'    => (bool)$user['suspended'],
    ]);
    exit;
}

// ────────────────────────────────────────────────────────────────────────────
// PUT — Update profile fields
// ────────────────────────────────────────────────────────────────────────────
if ($method === 'PUT') {
    $user = authenticate();
    if (!$user) jsonError('Unauthorized', 401);

    $input = getJsonInput();

    $updateFields = [];
    $params = [];

    if (isset($input['fullName']))     { $updateFields[] = 'fullName = ?'; $params[] = $input['fullName']; }
    if (isset($input['email']))        { $updateFields[] = 'email = ?';    $params[] = $input['email']; }
    if (isset($input['phone']))        { $updateFields[] = 'phone = ?';    $params[] = $input['phone']; }
    if (isset($input['profilePhoto'])) { $updateFields[] = 'profilePhoto = ?'; $params[] = $input['profilePhoto']; }

    if (empty($updateFields)) jsonError('No changes provided');

    $updateFields[] = 'updatedAt = NOW()';
    $params[] = $user['id'];

    try {
        $db = getDB();
        $stmt = $db->prepare(
            "UPDATE User SET " . implode(', ', $updateFields) . " WHERE id = ?"
        );
        $stmt->execute($params);

        $stmt = $db->prepare(
            "SELECT id, username, fullName, email, phone, profilePhoto FROM User WHERE id = ?"
        );
        $stmt->execute([$user['id']]);
        $updated = $stmt->fetch();

        jsonSuccess($updated);
    } catch (Throwable $e) {
        error_log('Update profile error: ' . $e->getMessage());
        jsonError('Failed to update profile', 500);
    }
    exit;
}

jsonError('Method not allowed', 405);