<?php
/**
 * POST /api/auth/logout — Log out the current user by revoking the token.
 */
require_once __DIR__ . '/../../config/helpers.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    jsonError('Method not allowed', 405);
}

try {
    // Always clear the cookie, even if user is not authenticated
    clearAuthCookie();

    $user = authenticate();

    if ($user) {
        // Get the raw token to extract iat for revocation
        $token = getTokenFromRequest();
        if ($token) {
            try {
                $payload = verifyJWT($token);
                if ($payload && isset($payload['iat'])) {
                    $db = getDB();
                    $stmt = $db->prepare(
                        "INSERT INTO TokenRevocation (id, userId, tokenIat, reason, createdAt)
                         VALUES (?, ?, ?, 'logout', NOW())"
                    );
                    $stmt->execute([generateId(), $user['id'], (int) $payload['iat']]);
                }
            } catch (Throwable $e) {
                // Token was already invalid — still return success since cookie is cleared
            }
        }
    }

    jsonSuccess(null);
} catch (Throwable $e) {
    error_log("Logout error: {$e->getMessage()}");
    jsonError('Logout failed', 500);
}