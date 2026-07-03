<?php
/**
 * POST /api/auth/login — Authenticate a user and return a JWT in an httpOnly cookie.
 */
require_once __DIR__ . '/../../config/helpers.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    jsonError('Method not allowed', 405);
}

try {
    $input = getJsonInput();

    $username = trim($input['username'] ?? '');
    $password = $input['password'] ?? '';
    $loginContext = $input['loginContext'] ?? '';

    if ($username === '' || $password === '') {
        jsonError('Username and password are required');
    }

    $normalizedUsername = strtolower($username);
    $db = getDB();

    // Look up user by username
    $stmt = $db->prepare(
        "SELECT id, username, passwordHash, fullName, role, ownerType, permissions,
                shopId, suspended, profilePhoto, email, phone
         FROM User WHERE username = ?"
    );
    $stmt->execute([$normalizedUsername]);
    $user = $stmt->fetch();

    // ─── Rate limiting: count failed attempts in last 15 minutes ───
    $windowMinutes = 15;
    $windowStart = date('Y-m-d H:i:s', time() - $windowMinutes * 60);

    $maxAttempts = 5;
    if ($user && in_array($user['role'], ['owner', 'admin', 'superadmin'])) {
        $maxAttempts = 10;
    }

    try {
        $stmt = $db->prepare(
            "SELECT COUNT(*) AS cnt FROM LoginAttempt
             WHERE username = ? AND success = 0 AND createdAt >= ?"
        );
        $stmt->execute([$normalizedUsername, $windowStart]);
        $recentAttempts = (int) $stmt->fetchColumn();
    } catch (Throwable $e) {
        $recentAttempts = 0; // Graceful degradation if table doesn't exist
    }

    if ($recentAttempts >= $maxAttempts) {
        jsonError("Too many failed attempts. Please try again after {$windowMinutes} minutes.", 429);
    }

    // ─── User not found ───
    if (!$user) {
        try {
            $stmt = $db->prepare(
                "INSERT INTO LoginAttempt (id, username, shopId, ipAddress, success, createdAt)
                 VALUES (?, '', ?, 0, NOW())"
            );
            $stmt->execute([generateId(), $normalizedUsername, getClientIp()]);
        } catch (Throwable $e) {}
        jsonError('Invalid credentials', 401);
    }

    // ─── Owner context checks ───
    if ($user['role'] === 'owner' && $loginContext !== 'owner') {
        jsonError('Owners must use /ownerrx to login', 403);
    }
    if ($user['role'] !== 'owner' && $loginContext === 'owner') {
        jsonError('This login page is for owners only', 403);
    }

    // ─── Suspension check ───
    if ((bool) $user['suspended']) {
        jsonError('Account suspended', 403);
    }

    // ─── Password verification ───
    if (!verifyPassword($password, $user['passwordHash'])) {
        try {
            $stmt = $db->prepare(
                "INSERT INTO LoginAttempt (id, username, shopId, ipAddress, success, createdAt)
                 VALUES (?, ?, ?, 0, NOW())"
            );
            $stmt->execute([generateId(), $normalizedUsername, $user['shopId'] ?: '', getClientIp()]);
        } catch (Throwable $e) {}
        jsonError('Invalid credentials', 401);
    }

    // ─── Record successful login attempt ───
    try {
        $stmt = $db->prepare(
            "INSERT INTO LoginAttempt (id, username, shopId, ipAddress, success, createdAt)
             VALUES (?, ?, ?, 1, NOW())"
        );
        $stmt->execute([generateId(), $normalizedUsername, $user['shopId'] ?: '', getClientIp()]);
    } catch (Throwable $e) {}

    // ─── Update lastLoginAt (non-critical) ───
    try {
        $db->prepare("UPDATE User SET lastLoginAt = NOW() WHERE id = ?")->execute([$user['id']]);
    } catch (Throwable $e) {}

    // ─── Log activity (non-critical) ───
    logActivity($db, $user['shopId'] ?: '', $user['id'], 'user_login',
        'User ' . ($user['fullName'] ?: $user['username']) . ' logged in');

    // ─── Generate JWT ───
    $token = createJWT([
        'id'        => $user['id'],
        'username'  => $user['username'],
        'role'      => $user['role'],
        'shopId'    => $user['shopId'],
        'ownerType' => $user['ownerType'],
    ]);

    // ─── Parse permissions ───
    $permissions = json_decode($user['permissions'] ?: '{}', true) ?: [];

    // ─── Set httpOnly auth cookie ───
    setAuthCookie($token);

    // ─── Return user data (token is NOT in response body) ───
    jsonSuccess([
        'user' => [
            'id'           => $user['id'],
            'username'     => $user['username'],
            'fullName'     => $user['fullName'],
            'role'         => $user['role'],
            'ownerType'    => $user['ownerType'] ?: 'full',
            'permissions'  => $permissions,
            'shopId'       => $user['shopId'],
            'suspended'    => (bool) $user['suspended'],
            'profilePhoto' => $user['profilePhoto'],
            'email'        => $user['email'],
            'phone'        => $user['phone'],
        ],
    ]);
} catch (Throwable $e) {
    error_log("Login error: {$e->getMessage()}\n{$e->getTraceAsString()}");
    jsonError('Server error: ' . $e->getMessage(), 500);
}