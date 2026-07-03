<?php
/**
 * GET  /api/setup — Check if initial setup is needed (no users exist).
 * POST /api/setup — Create the first owner account and default subscription plans.
 */
require_once __DIR__ . '/../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];

// ─── GET: Check if setup is needed ───
if ($method === 'GET') {
    try {
        $db = getDB();
        $stmt = $db->query("SELECT COUNT(*) AS cnt FROM User");
        $count = (int) $stmt->fetchColumn();

        // Return without jsonSuccess to match TS shape: { needsSetup: bool }
        echo json_encode(['needsSetup' => $count === 0]);
        exit;
    } catch (Throwable $e) {
        echo json_encode(['needsSetup' => true]);
        exit;
    }
}

// ─── POST: Create first owner account ───
if ($method !== 'POST') {
    jsonError('Method not allowed', 405);
}

try {
    $db = getDB();

    // Security: only allow setup when no users exist
    $stmt = $db->query("SELECT COUNT(*) AS cnt FROM User");
    $userCount = (int) $stmt->fetchColumn();

    if ($userCount > 0) {
        jsonError('Setup is already complete. Use the login page.', 403);
    }

    $input = getJsonInput();

    $username = trim($input['username'] ?? '');
    $password = $input['password'] ?? '';
    $fullName = trim($input['fullName'] ?? '');

    // Validate
    if (strlen($username) < 3) {
        jsonError('Username must be at least 3 characters');
    }
    if (strlen($password) < 6) {
        jsonError('Password must be at least 6 characters');
    }
    if ($fullName === '') {
        jsonError('Full name is required');
    }

    $normalizedUsername = strtolower($username);
    $passwordHash = hashPassword($password);
    $userId = generateId();

    $stmt = $db->prepare(
        "INSERT INTO User (id, username, passwordHash, fullName, role, ownerType, permissions, createdAt, updatedAt)
         VALUES (?, ?, ?, ?, 'owner', 'full', '{}', NOW(), NOW())"
    );
    $stmt->execute([$userId, $normalizedUsername, $passwordHash, $fullName]);

    // Create default subscription plans (non-critical, skip if they exist)
    try {
        $plans = [
            ['One Month',   30,  0],
            ['Three Months', 90,  0],
            ['Four Months', 120, 0],
            ['Six Months',  180, 0],
            ['One Year',    365, 0],
        ];

        $stmt = $db->prepare(
            "INSERT IGNORE INTO SubscriptionPlan (id, name, durationDays, price, createdAt, updatedAt)
             VALUES (?, ?, ?, ?, NOW(), NOW())"
        );
        foreach ($plans as $plan) {
            $stmt->execute([generateId(), $plan[0], $plan[1], $plan[2]]);
        }
    } catch (Throwable $e) {
        // Plans may already exist — that's fine
    }

    // Generate JWT
    $token = createJWT([
        'id'        => $userId,
        'username'  => $normalizedUsername,
        'role'      => 'owner',
        'ownerType' => 'full',
    ]);

    // Set httpOnly auth cookie
    setAuthCookie($token);

    // Log activity (non-critical)
    logActivity($db, '', $userId, 'owner_setup', 'Owner account created via setup');

    jsonSuccess([
        'user' => [
            'id'           => $userId,
            'username'     => $normalizedUsername,
            'fullName'     => $fullName,
            'role'         => 'owner',
            'ownerType'    => 'full',
            'permissions'  => new stdClass(),
            'shopId'       => null,
            'suspended'    => false,
            'profilePhoto' => '',
            'email'        => '',
            'phone'        => '',
        ],
    ]);
} catch (Throwable $e) {
    error_log("Setup error: {$e->getMessage()}");
    jsonError('Internal server error', 500);
}