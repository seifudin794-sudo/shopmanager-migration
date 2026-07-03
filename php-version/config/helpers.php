<?php
/**
 * Shared helper functions used across all API endpoints
 */

require_once __DIR__ . '/config.php';

// ═══════════════════════════════════════════════════
// JSON RESPONSE HELPERS
// ═══════════════════════════════════════════════════

function jsonSuccess($data = null, int $code = 200): void {
    http_response_code($code);
    echo json_encode(['success' => true, 'data' => $data]);
    exit;
}

function jsonError(string $message, int $code = 400): void {
    http_response_code($code);
    echo json_encode(['success' => false, 'error' => $message]);
    exit;
}

// ═══════════════════════════════════════════════════
// REQUEST HELPERS
// ═══════════════════════════════════════════════════

function getJsonInput(): array {
    $raw = file_get_contents('php://input');
    $data = json_decode($raw, true);
    if (!is_array($data)) return [];
    return $data;
}

function getQueryParam(string $key, ?string $default = null): ?string {
    return $_GET[$key] ?? $default;
}

function requireParams(array $data, array $fields): void {
    foreach ($fields as $field) {
        if (!isset($data[$field]) || $data[$field] === '' || $data[$field] === null) {
            jsonError("Missing required field: {$field}");
        }
    }
}

function getClientIp(): string {
    if (!empty($_SERVER['HTTP_X_FORWARDED_FOR'])) {
        return trim(explode(',', $_SERVER['HTTP_X_FORWARDED_FOR'])[0]);
    }
    if (!empty($_SERVER['HTTP_X_REAL_IP'])) {
        return $_SERVER['HTTP_X_REAL_IP'];
    }
    return $_SERVER['REMOTE_ADDR'] ?? 'unknown';
}

// ═══════════════════════════════════════════════════
// AUTHENTICATION (JWT + Cookie)
// ═══════════════════════════════════════════════════

/**
 * Verify JWT token and return payload array, or null if invalid.
 */
function verifyJWT(string $token): ?array {
    try {
        $parts = explode('.', $token);
        if (count($parts) !== 3) return null;

        $header = json_decode(base64url_decode($parts[0]), true);
        if (!$header || ($header['alg'] ?? '') !== 'HS256') return null;

        $payload = json_decode(base64url_decode($parts[1]), true);
        if (!$payload) return null;

        // Check expiry
        if (isset($payload['exp']) && $payload['exp'] < time()) return null;

        // Verify signature
        $expectedSig = base64url_encode(hash_hmac('sha256', $parts[0] . '.' . $parts[1], AUTH_SECRET, true));
        if (!hash_equals($expectedSig, $parts[2])) return null;

        // Check token revocation in DB
        $db = getDB();
        $userId = $payload['id'] ?? '';
        $iat = $payload['iat'] ?? 0;

        if ($userId && $iat) {
            // Check global revocation (password change)
            $stmt = $db->prepare(
                "SELECT id FROM TokenRevocation WHERE userId = ? AND tokenIat = 0 AND createdAt >= FROM_UNIXTIME(?) LIMIT 1"
            );
            $stmt->execute([$userId, $iat]);
            if ($stmt->fetch()) return null;

            // Check specific token revocation (logout)
            $stmt = $db->prepare(
                "SELECT id FROM TokenRevocation WHERE userId = ? AND tokenIat = ? LIMIT 1"
            );
            $stmt->execute([$userId, $iat]);
            if ($stmt->fetch()) return null;
        }

        return $payload;
    } catch (Throwable $e) {
        return null;
    }
}

/**
 * Create a signed JWT token.
 */
function createJWT(array $payload): string {
    $header = base64url_encode(json_encode(['alg' => 'HS256', 'typ' => 'JWT']));
    $payload['iat'] = time();
    $payload['exp'] = time() + (TOKEN_EXPIRY_HOURS * 3600);
    $payload['jti'] = bin2hex(random_bytes(16));
    $body = base64url_encode(json_encode($payload));
    $sig = base64url_encode(hash_hmac('sha256', $header . '.' . $body, AUTH_SECRET, true));
    return $header . '.' . $body . '.' . $sig;
}

/**
 * Base64URL encode/decode (no padding).
 */
function base64url_encode(string $data): string {
    return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
}

function base64url_decode(string $data): string {
    $padded = str_pad(strtr($data, '-_', '+/'), strlen($data) % 4, '=', STR_PAD_RIGHT);
    return base64_decode($padded);
}

/**
 * Get JWT from httpOnly cookie (primary) or Authorization header (fallback).
 */
function getTokenFromRequest(): ?string {
    // Primary: cookie
    if (isset($_COOKIE[AUTH_COOKIE_NAME]) && $_COOKIE[AUTH_COOKIE_NAME]) {
        return $_COOKIE[AUTH_COOKIE_NAME];
    }
    // Fallback: Authorization header
    $authHeader = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
    if (str_starts_with($authHeader, 'Bearer ')) {
        return substr($authHeader, 7);
    }
    return null;
}

/**
 * Set JWT as httpOnly cookie.
 */
function setAuthCookie(string $token): void {
    $secure = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off');
    setcookie(AUTH_COOKIE_NAME, $token, [
        'expires' => time() + COOKIE_MAX_AGE,
        'path' => '/',
        'secure' => $secure,
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
}

/**
 * Clear auth cookie.
 */
function clearAuthCookie(): void {
    $secure = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off');
    setcookie(AUTH_COOKIE_NAME, '', [
        'expires' => time() - 3600,
        'path' => '/',
        'secure' => $secure,
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
}

// ─── In-memory auth cache (token → {user, expiresAt}) ───
/** @var array<string, array{user: array, expiresAt: int}> */
$authCache = [];
$AUTH_CACHE_TTL = 120; // 2 minutes in seconds

/**
 * Full authentication: verify JWT + lookup user in DB + check suspension.
 * Returns full user array or null.
 */
function authenticate(): ?array {
    global $authCache, $AUTH_CACHE_TTL;

    $token = getTokenFromRequest();
    if (!$token) return null;

    // Check cache
    if (isset($authCache[$token])) {
        $cached = $authCache[$token];
        if ($cached['expiresAt'] > time()) {
            return $cached['user'];
        }
        unset($authCache[$token]);
    }

    $payload = verifyJWT($token);
    if (!$payload) return null;

    $db = getDB();
    $userId = $payload['id'] ?? '';
    if (!$userId) return null;

    $stmt = $db->prepare(
        "SELECT id, username, passwordHash, fullName, email, phone, role, ownerType, permissions, shopId, suspended, profilePhoto
         FROM User WHERE id = ?"
    );
    $stmt->execute([$userId]);
    $user = $stmt->fetch();

    if (!$user || $user['suspended']) return null;

    // Cache
    $authCache[$token] = [
        'user' => $user,
        'expiresAt' => time() + $AUTH_CACHE_TTL,
    ];

    return $user;
}

/**
 * Require owner role. Returns user or exits.
 */
function requireOwner(): ?array {
    $user = authenticate();
    if (!$user) {
        jsonError('Unauthorized', 401);
    }
    if ($user['role'] !== 'owner') {
        jsonError('Forbidden: Owner access required', 403);
    }
    return $user;
}

// ═══════════════════════════════════════════════════
// PASSWORD HASHING (bcrypt-compatible)
// ═══════════════════════════════════════════════════

function hashPassword(string $password): string {
    return password_hash($password, PASSWORD_BCRYPT, ['cost' => 12]);
}

function verifyPassword(string $password, string $hash): bool {
    return password_verify($password, $hash);
}

// ═══════════════════════════════════════════════════
// PERMISSION CHECKING
// ═══════════════════════════════════════════════════

/**
 * Check if a user has a specific permission.
 */
function hasPermission(array $user, string $permId): bool {
    $perms = json_decode($user['permissions'] ?? '{}', true);
    return ($perms[$permId] ?? 0) === 1;
}

/**
 * Map payment mode to DB column name.
 */
function accountField(string $acc): string {
    return match ($acc) {
        'mpesa' => 'mpesaBalance',
        'bank' => 'bankBalance',
        default => 'cashBalance',
    };
}

// ═══════════════════════════════════════════════════
// SHOP ACCESS
// ═══════════════════════════════════════════════════

/** @var array<string, array{shopIds: string[], expires: int}> */
$shopAccessCache = [];
$SHOP_ACCESS_TTL = 60; // 60 seconds

function getUserShopIds(string $userId): array {
    global $shopAccessCache, $SHOP_ACCESS_TTL;

    // Clean expired
    $now = time();
    foreach ($shopAccessCache as $k => $v) {
        if ($v['expires'] < $now) unset($shopAccessCache[$k]);
    }

    if (isset($shopAccessCache[$userId]) && $shopAccessCache[$userId]['expires'] > $now) {
        return $shopAccessCache[$userId]['shopIds'];
    }

    $db = getDB();

    // Get user's default shopId
    $stmt = $db->prepare("SELECT shopId FROM User WHERE id = ?");
    $stmt->execute([$userId]);
    $user = $stmt->fetch();
    $shopIds = [];
    if ($user && $user['shopId']) $shopIds[] = $user['shopId'];

    // Get shop links
    $stmt = $db->prepare("SELECT shopId FROM ShopUser WHERE userId = ?");
    $stmt->execute([$userId]);
    while ($row = $stmt->fetch()) {
        if (!in_array($row['shopId'], $shopIds)) {
            $shopIds[] = $row['shopId'];
        }
    }

    $shopAccessCache[$userId] = ['shopIds' => $shopIds, 'expires' => $now + $SHOP_ACCESS_TTL];
    return $shopIds;
}

function userHasShopAccess(array $user, string $shopId): bool {
    // Full owners access all shops
    if ($user['role'] === 'owner' && ($user['ownerType'] ?? 'full') === 'full') return true;

    $accessible = getUserShopIds($user['id']);
    return in_array($shopId, $accessible);
}

function getOwnerShopIds(string $userId, string $ownerType): array {
    $db = getDB();
    if ($ownerType === 'full') {
        $stmt = $db->query("SELECT id FROM Shop");
        return array_column($stmt->fetchAll(), 'id');
    }
    $stmt = $db->prepare("SELECT shopId FROM ShopUser WHERE userId = ?");
    $stmt->execute([$userId]);
    return array_column($stmt->fetchAll(), 'shopId');
}

// ═══════════════════════════════════════════════════
// ACCOUNT BALANCE HELPERS
// ═══════════════════════════════════════════════════

function getOrCreateAccountBalance(PDO $db, string $shopId): array {
    $stmt = $db->prepare("SELECT * FROM AccountBalance WHERE shopId = ?");
    $stmt->execute([$shopId]);
    $account = $stmt->fetch();
    if ($account) return $account;

    $id = generateId();
    $stmt = $db->prepare("INSERT INTO AccountBalance (id, shopId, cashBalance, mpesaBalance, bankBalance) VALUES (?, ?, 0, 0, 0)");
    $stmt->execute([$id, $shopId]);
    return [
        'id' => $id,
        'shopId' => $shopId,
        'cashBalance' => 0,
        'mpesaBalance' => 0,
        'bankBalance' => 0,
    ];
}

function updateAccountBalance(PDO $db, string $shopId, string $field, float $newValue): void {
    $account = getOrCreateAccountBalance($db, $shopId);
    $stmt = $db->prepare("UPDATE AccountBalance SET {$field} = ? WHERE shopId = ?");
    $stmt->execute([$newValue, $shopId]);
}

function createAccountTransaction(PDO $db, array $data): void {
    $id = generateId();
    $stmt = $db->prepare(
        "INSERT INTO AccountTransaction (id, shopId, accountBalanceId, type, fromAccount, toAccount, amount, description, referenceId, recordedBy, recordedByName)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    );
    $stmt->execute([
        $id,
        $data['shopId'],
        $data['accountBalanceId'],
        $data['type'],
        $data['fromAccount'] ?? '',
        $data['toAccount'] ?? '',
        $data['amount'] ?? 0,
        $data['description'] ?? '',
        $data['referenceId'] ?? '',
        $data['recordedBy'] ?? '',
        $data['recordedByName'] ?? '',
    ]);
}

// ═══════════════════════════════════════════════════
// ACTIVITY LOG
// ═══════════════════════════════════════════════════

function logActivity(PDO $db, string $shopId, string $userId, string $action, string $details): void {
    try {
        $id = generateId();
        $stmt = $db->prepare("INSERT INTO ActivityLog (id, shopId, userId, action, details) VALUES (?, ?, ?, ?, ?)");
        $stmt->execute([$id, $shopId, $userId, $action, $details]);
    } catch (Throwable $e) {
        // Non-critical
    }
}

// ═══════════════════════════════════════════════════
// RECOVERY BIN SNAPSHOT
// ═══════════════════════════════════════════════════

function snapshotForRecovery(PDO $db, string $shopId, string $recordType, string $recordId, array $recordData, string $deletedBy, string $deletedByName): void {
    try {
        $id = generateId();
        $stmt = $db->prepare(
            "INSERT INTO DeletedItem (id, shopId, recordType, recordId, recordData, deletedBy, deletedByName)
             VALUES (?, ?, ?, ?, ?, ?, ?)"
        );
        $stmt->execute([$id, $shopId, $recordType, $recordId, json_encode($recordData), $deletedBy, $deletedByName]);
    } catch (Throwable $e) {
        error_log("Failed to snapshot for recovery: " . $e->getMessage());
    }
}

// ═══════════════════════════════════════════════════
// CURRENCY FORMATTING
// ═══════════════════════════════════════════════════

function formatCurrency(float $amount, string $currency = 'KSh'): string {
    return $currency . ' ' . number_format($amount, 2, '.', ',');
}

// ═══════════════════════════════════════════════════
// DATETIME HELPERS
// ═══════════════════════════════════════════════════

function formatDateFromDB(?string $date): ?string {
    if (!$date) return null;
    return (new DateTime($date))->format('c'); // ISO 8601
}

function nowDb(): string {
    return (new DateTime())->format('Y-m-d H:i:s');
}

function generateReceiptNo(): string {
    $ts = strtoupper(base_convert((string)time(), 10, 36));
    $rand = strtoupper(substr(bin2hex(random_bytes(2)), 0, 3));
    return "RCP-" . date('Ymd') . "-" . $rand;
}

function generateCreditReceiptNo(): string {
    $ts = strtoupper(base_convert((string)time(), 10, 36));
    $rand = strtoupper(substr(bin2hex(random_bytes(2)), 0, 3));
    return "CR-{$ts}-{$rand}";
}