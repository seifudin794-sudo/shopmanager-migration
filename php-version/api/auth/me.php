<?php
/**
 * GET /api/auth/me — Return the currently authenticated user's data.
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

    $permissions = json_decode($user['permissions'] ?: '{}', true) ?: [];

    jsonSuccess([
        'user' => [
            'id'           => $user['id'],
            'username'     => $user['username'],
            'fullName'     => $user['fullName'],
            'role'         => $user['role'],
            'ownerType'    => $user['ownerType'],
            'permissions'  => $permissions,
            'shopId'       => $user['shopId'],
            'suspended'    => (bool) $user['suspended'],
            'profilePhoto' => $user['profilePhoto'],
            'email'        => $user['email'],
            'phone'        => $user['phone'],
        ],
    ]);
} catch (Throwable $e) {
    error_log("Auth /me error: {$e->getMessage()}");
    jsonError('Internal server error', 500);
}