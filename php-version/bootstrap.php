<?php
/**
 * bootstrap.php — Core infrastructure for the Shop Manager PHP API.
 *
 * Provides:
 *  - PDO database connection
 *  - Pure-PHP JWT implementation (HS256)
 *  - Authentication & authorization functions
 *  - Utility helpers (JSON I/O, password hashing, activity logging, account balances, receipt numbers)
 *
 * This file is included at the top of every API endpoint via api/index.php.
 */

// ─── Load configuration ───
require_once __DIR__ . '/config.php';

// ─── Ensure upload / backup directories exist ───
foreach ([UPLOAD_DIR, BACKUP_DIR] as $dir) {
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
//  CORS HEADERS
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');
header('Access-Control-Allow-Credentials: true');

// Respond to preflight requests immediately
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
//  DATABASE CONNECTION (PDO)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

/**
 * Get a PDO instance connected to the MySQL database.
 * Uses persistent connections and buffered queries for performance.
 *
 * @return PDO
 * @throws RuntimeException If the connection fails
 */
function db(): PDO
{
    static $pdo = null;

    if ($pdo === null) {
        $dsn  = 'mysql:host=' . DB_HOST . ';dbname=' . DB_NAME . ';charset=utf8mb4';
        $opts = [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES   => false,   // Use real prepared statements
            PDO::MYSQL_ATTR_FOUND_ROWS   => true,
        ];

        try {
            $pdo = new PDO($dsn, DB_USER, DB_PASS, $opts);
        } catch (PDOException $e) {
            http_response_code(500);
            echo json_encode(['success' => false, 'error' => 'Database connection failed: ' . $e->getMessage()]);
            exit;
        }
    }

    return $pdo;
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
//  PURE PHP JWT IMPLEMENTATION (HS256)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

/**
 * Base64Url encode a string.
 *
 * @param string $data Raw binary or UTF-8 string
 * @return string Base64Url-encoded string (no padding)
 */
function base64url_encode(string $data): string
{
    return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
}

/**
 * Base64Url decode a string.
 *
 * @param string $data Base64Url-encoded string
 * @return string Raw decoded string
 */
function base64url_decode(string $data): string
{
    $remainder = strlen($data) % 4;
    if ($remainder) {
        $data .= str_repeat('=', 4 - $remainder);
    }
    return base64_decode(strtr($data, '-_', '+/'));
}

/**
 * Create a signed JWT (HS256).
 *
 * Compatible with the Node.js `jose` library used in the Next.js version.
 * The payload MUST include: id, username, role.
 * Optionally: shopId, ownerType.
 *
 * @param array $payload Associative array of custom claims (id, username, role, shopId, ownerType)
 * @return string The encoded JWT string
 */
function createJWT(array $payload): string
{
    $header  = json_encode(['alg' => 'HS256', 'typ' => 'JWT'], JSON_UNESCAPED_SLASHES);
    $now     = time();

    // Build the payload with standard claims
    $jwtPayload = array_merge($payload, [
        'jti' => generateUUID(),
        'iat' => $now,
        'exp' => $now + TOKEN_EXPIRY,
    ]);

    $payloadJson = json_encode($jwtPayload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);

    $segments = [
        base64url_encode($header),
        base64url_encode($payloadJson),
    ];

    $signatureInput  = implode('.', $segments);
    $signature       = hash_hmac('sha256', $signatureInput, AUTH_SECRET, true);
    $segments[]      = base64url_encode($signature);

    return implode('.', $segments);
}

/**
 * Verify a JWT token and return its payload.
 *
 * Checks:
 *  1. Three-segment structure
 *  2. HS256 signature
 *  3. Expiration (exp)
 *  4. Token revocation in the database (optional, graceful fallback)
 *
 * @param string $token The JWT string
 * @return array|null The payload as an associative array, or null if invalid
 */
function verifyJWT(string $token): ?array
{
    $segments = explode('.', $token);
    if (count($segments) !== 3) {
        return null;
    }

    [$headerB64, $payloadB64, $signatureB64] = $segments;

    // Reconstruct and verify signature
    $signatureInput = $headerB64 . '.' . $payloadB64;
    $expectedSig    = hash_hmac('sha256', $signatureInput, AUTH_SECRET, true);
    $actualSig      = base64url_decode($signatureB64);

    if (!hash_equals($expectedSig, $actualSig)) {
        return null;
    }

    // Decode payload
    $payload = json_decode(base64url_decode($payloadB64), true);
    if (!is_array($payload)) {
        return null;
    }

    // Check expiration
    if (isset($payload['exp']) && $payload['exp'] < time()) {
        return null;
    }

    // Check token revocation in the database (non-blocking — fail open if table missing)
    if (isset($payload['id']) && isset($payload['iat'])) {
        try {
            $pdo = db();
            $userId = $payload['id'];
            $iat    = (int) $payload['iat'];

            // Check global revocation (password change, security event) — tokenIat = 0
            $stmt = $pdo->prepare(
                "SELECT COUNT(*) AS cnt FROM TokenRevocation
                 WHERE userId = :uid AND tokenIat = 0 AND createdAt >= FROM_UNIXTIME(:iat)"
            );
            $stmt->execute([':uid' => $userId, ':iat' => $iat]);
            if ((int) $stmt->fetchColumn() > 0) {
                return null;
            }

            // Check specific token revocation (logout)
            $stmt = $pdo->prepare(
                "SELECT COUNT(*) AS cnt FROM TokenRevocation
                 WHERE userId = :uid AND tokenIat = :iat"
            );
            $stmt->execute([':uid' => $userId, ':iat' => $iat]);
            if ((int) $stmt->fetchColumn() > 0) {
                return null;
            }
        } catch (Throwable $e) {
            // If DB check fails, allow the token (fail open for availability)
        }
    }

    return $payload;
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
//  AUTH FUNCTIONS
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

/**
 * Per-request auth cache.
 * Since PHP is stateless between requests, this cache lives only for the
 * duration of a single request. It avoids redundant DB lookups if
 * authenticate() / requireAuth() / requireOwner() are called multiple times
 * within the same request (e.g., middleware + endpoint).
 */
$_AUTH_CACHE = [];

/**
 * Authenticate the current request.
 *
 * Reads the JWT from the `sm_auth` cookie (or Authorization: Bearer header
 * as fallback), verifies it, looks up the user in the database, and checks
 * for suspension.
 *
 * Results are cached per-request by raw token string.
 *
 * @return array|null The user row as an associative array, or null if not authenticated
 */
function authenticate(): ?array
{
    global $_AUTH_CACHE;

    // Read token from cookie first, then Authorization header
    $token = $_COOKIE[AUTH_COOKIE_NAME] ?? null;
    if (!$token) {
        $authHeader = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
        if (str_starts_with($authHeader, 'Bearer ')) {
            $token = substr($authHeader, 7);
        }
    }

    if (!$token) {
        return null;
    }

    // Check per-request cache
    $cacheKey = 'auth_' . $token;
    if (isset($_AUTH_CACHE[$cacheKey])) {
        return $_AUTH_CACHE[$cacheKey];
    }

    // Verify JWT
    $jwtPayload = verifyJWT($token);
    if (!$jwtPayload || !isset($jwtPayload['id'])) {
        $_AUTH_CACHE[$cacheKey] = null;
        return null;
    }

    // Look up user in database
    try {
        $pdo  = db();
        $stmt = $pdo->prepare(
            "SELECT id, username, fullName, email, phone, role, ownerType,
                    permissions, shopId, suspended, profilePhoto
             FROM User WHERE id = :id"
        );
        $stmt->execute([':id' => $jwtPayload['id']]);
        $user = $stmt->fetch();

        if (!$user || (bool) $user['suspended']) {
            $_AUTH_CACHE[$cacheKey] = null;
            return null;
        }

        $_AUTH_CACHE[$cacheKey] = $user;
        return $user;
    } catch (Throwable $e) {
        $_AUTH_CACHE[$cacheKey] = null;
        return null;
    }
}

/**
 * Require authentication. Returns the user array or sends a 401 and exits.
 *
 * @return array The authenticated user array
 */
function requireAuth(): array
{
    $user = authenticate();
    if (!$user) {
        jsonError('Unauthorized', 401);
        // jsonError calls exit, but static analysers may complain
        exit;
    }
    return $user;
}

/**
 * Require the authenticated user to have role 'owner'.
 * Sends 403 if the user is not an owner.
 *
 * @return array The authenticated owner user array
 */
function requireOwner(): array
{
    $user = authenticate();
    if (!$user) {
        jsonError('Unauthorized', 401);
        exit;
    }

    if ($user['role'] !== 'owner') {
        jsonError('Forbidden: Owner access required', 403);
        exit;
    }

    if ((bool) $user['suspended']) {
        jsonError('Account suspended', 403);
        exit;
    }

    return $user;
}

/**
 * Check if a user has access to a specific shop.
 *
 * Rules:
 *  - Owners with ownerType='full' have access to all shops.
 *  - Other users must have a matching row in ShopUser or their shopId must match.
 *
 * @param array  $user   The user array (must contain id, role, ownerType, shopId)
 * @param string $shopId The shop ID to check
 * @return bool
 */
function userHasShopAccess(array $user, string $shopId): bool
{
    // Full owners have access to everything
    if ($user['role'] === 'owner' && $user['ownerType'] === 'full') {
        return true;
    }

    try {
        $pdo = db();

        // Check ShopUser table for a link
        $stmt = $pdo->prepare(
            "SELECT COUNT(*) AS cnt FROM ShopUser WHERE userId = :uid AND shopId = :sid"
        );
        $stmt->execute([':uid' => $user['id'], ':sid' => $shopId]);
        if ((int) $stmt->fetchColumn() > 0) {
            return true;
        }

        // Check the user's primary shopId
        if ($user['shopId'] === $shopId) {
            return true;
        }
    } catch (Throwable $e) {
        // If DB fails, deny access (fail closed for security)
    }

    return false;
}

/**
 * Require shop access. Sends 403 if the user does not have access to the shop.
 *
 * @param array  $user   The user array
 * @param string $shopId The shop ID to require access to
 * @return void
 */
function requireShopAccess(array $user, string $shopId): void
{
    if (!userHasShopAccess($user, $shopId)) {
        jsonError('Access denied to this shop', 403);
        exit;
    }
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
//  HELPER FUNCTIONS
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

/**
 * Send a JSON response with proper Content-Type header.
 *
 * @param mixed $data   The data to encode as JSON
 * @param int   $status HTTP status code (default 200)
 * @return void
 */
function jsonResponse(mixed $data, int $status = 200): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

/**
 * Send a JSON error response.
 *
 * @param string $msg    Error message
 * @param int    $status HTTP status code (default 400)
 * @return void
 */
function jsonError(string $msg, int $status = 400): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['success' => false, 'error' => $msg], JSON_UNESCAPED_UNICODE);
    exit;
}

/**
 * Read and parse JSON from the request body (php://input).
 *
 * @return array The parsed JSON body as an associative array
 */
function getInput(): array
{
    static $input = null;

    if ($input === null) {
        $raw = file_get_contents('php://input');
        $input = json_decode($raw, true) ?: [];
    }

    return $input;
}

/**
 * Generate a unique ID.
 * Produces a 30-character hex string (similar to CUID length).
 *
 * @return string
 */
function generateId(): string
{
    return bin2hex(random_bytes(15));
}

/**
 * Generate a UUID v4 for JWT jti claims.
 *
 * @return string UUID without dashes (32 hex chars)
 */
function generateUUID(): string
{
    $data     = random_bytes(16);
    $data[6]  = chr(ord($data[6]) & 0x0f | 0x40); // Version 4
    $data[8]  = chr(ord($data[8]) & 0x3f | 0x80); // Variant 10
    return vsprintf('%s%s%s%s%s', str_split(bin2hex($data), 4));
}

/**
 * Get the client's IP address from request headers.
 *
 * @return string
 */
function getClientIp(): string
{
    if (!empty($_SERVER['HTTP_X_FORWARDED_FOR'])) {
        $ips = explode(',', $_SERVER['HTTP_X_FORWARDED_FOR']);
        return trim($ips[0]);
    }
    if (!empty($_SERVER['HTTP_X_REAL_IP'])) {
        return $_SERVER['HTTP_X_REAL_IP'];
    }
    return $_SERVER['REMOTE_ADDR'] ?? 'unknown';
}

/**
 * Hash a password using bcrypt with cost 12.
 *
 * @param string $password The plain-text password
 * @return string The password hash
 */
function hashPassword(string $password): string
{
    return password_hash($password, PASSWORD_BCRYPT, ['cost' => 12]);
}

/**
 * Verify a password against a bcrypt hash.
 *
 * @param string $password The plain-text password
 * @param string $hash     The stored password hash
 * @return bool True if the password matches
 */
function verifyPassword(string $password, string $hash): bool
{
    return password_verify($password, $hash);
}

/**
 * Log an activity to the ActivityLog table.
 *
 * This function is designed to be non-blocking — it wraps everything in
 * a try/catch so that a logging failure never breaks the main request.
 *
 * @param string|null $shopId   The shop ID (nullable)
 * @param string|null $userId   The user ID (nullable)
 * @param string      $action   The action identifier (e.g. 'create_sale', 'user_login')
 * @param string      $details  Human-readable description of the action
 * @return void
 */
function logActivity(?string $shopId, ?string $userId, string $action, string $details): void
{
    try {
        $pdo = db();
        $stmt = $pdo->prepare(
            "INSERT INTO ActivityLog (id, shopId, userId, action, details, date)
             VALUES (:id, :shopId, :userId, :action, :details, NOW())"
        );
        $stmt->execute([
            ':id'      => generateId(),
            ':shopId'  => $shopId,
            ':userId'  => $userId,
            ':action'  => $action,
            ':details' => $details,
        ]);
    } catch (Throwable $e) {
        // Non-blocking — never throw
        error_log("[ActivityLog] Failed to log: {$e->getMessage()}");
    }
}

/**
 * Atomically get the next receipt number for a shop.
 *
 * Uses a ReceiptCounter row (created if missing) and increments it
 * inside a transaction to prevent race conditions.
 *
 * Returns a formatted receipt number like "RST-001", "RST-002", etc.
 * The prefix comes from the shop's ReceiptCounter.prefix field.
 *
 * @param PDO    $pdo    Database instance
 * @param string $shopId The shop ID
 * @return string The formatted receipt number
 */
function getNextReceiptNo(PDO $pdo, string $shopId): string
{
    $pdo->beginTransaction();
    try {
        // Ensure a counter row exists for this shop
        $stmt = $pdo->prepare("SELECT id, prefix, counter FROM ReceiptCounter WHERE shopId = :shopId FOR UPDATE");
        $stmt->execute([':shopId' => $shopId]);
        $row = $stmt->fetch();

        if (!$row) {
            // Create with default prefix "RST"
            $id = generateId();
            $stmt = $pdo->prepare(
                "INSERT INTO ReceiptCounter (id, shopId, prefix, counter, lastReset, createdAt, updatedAt)
                 VALUES (:id, :shopId, 'RST', 0, NOW(), NOW(), NOW())"
            );
            $stmt->execute([':id' => $id, ':shopId' => $shopId]);
            $prefix  = 'RST';
            $counter = 0;
        } else {
            $prefix  = $row['prefix'] ?: 'RST';
            $counter = (int) $row['counter'];
        }

        // Increment the counter
        $counter++;
        $stmt = $pdo->prepare(
            "UPDATE ReceiptCounter SET counter = :counter, updatedAt = NOW() WHERE shopId = :shopId"
        );
        $stmt->execute([':counter' => $counter, ':shopId' => $shopId]);

        $pdo->commit();

        return sprintf('%s-%03d', $prefix, $counter);
    } catch (Throwable $e) {
        $pdo->rollBack();
        // Fallback: generate a timestamp-based receipt number
        $dateStr = date('Ymd');
        $rand    = strtoupper(substr(bin2hex(random_bytes(3)), 0, 5));
        return "RCP-{$dateStr}-{$rand}";
    }
}

/**
 * Update an account balance for a shop and create a corresponding transaction record.
 *
 * This is the central function for all account balance mutations (sales income,
 * expense payments, credit payments, supplier payments, stock purchases, transfers,
 * manual adjustments). It handles both the balance update and the audit trail.
 *
 * @param PDO    $pdo              Database instance
 * @param string $shopId           The shop ID
 * @param string $account          The account to update: 'cash', 'mpesa', or 'bank'
 * @param float  $amount           The amount (positive to add, negative to subtract)
 * @param string $type             The transaction type (e.g. 'sale_income', 'expense_payment', 'transfer')
 * @param string $description      Human-readable description for the transaction record
 * @param string $referenceId      Optional reference to the related record ID (sale, expense, etc.)
 * @param string $recordedBy       The user ID who performed the action
 * @param string $recordedByName   The full name of the user who performed the action
 * @return void
 */
function updateAccountBalance(
    PDO    $pdo,
    string $shopId,
    string $account,
    float  $amount,
    string $type,
    string $description,
    string $referenceId,
    string $recordedBy,
    string $recordedByName
): void {
    // Map account name to database column
    $fieldMap = [
        'cash'  => 'cashBalance',
        'mpesa' => 'mpesaBalance',
        'bank'  => 'bankBalance',
    ];
    $field = $fieldMap[$account] ?? 'cashBalance';

    try {
        $pdo->beginTransaction();

        // Ensure AccountBalance row exists
        ensureAccountBalance($pdo, $shopId);

        // Read current balance with FOR UPDATE to prevent concurrent modification
        $stmt = $pdo->prepare(
            "SELECT id, cashBalance, mpesaBalance, bankBalance
             FROM AccountBalance WHERE shopId = :shopId FOR UPDATE"
        );
        $stmt->execute([':shopId' => $shopId]);
        $acc = $stmt->fetch();

        if (!$acc) {
            $pdo->rollBack();
            error_log("[AccountBalance] Could not find or create AccountBalance for shop {$shopId}");
            return;
        }

        $accountBalanceId = $acc['id'];
        $currentBalance   = (float) $acc[$field];
        $newBalance       = $currentBalance + $amount;

        // Update the balance
        $stmt = $pdo->prepare(
            "UPDATE AccountBalance SET {$field} = :newBal, updatedAt = NOW() WHERE shopId = :shopId"
        );
        $stmt->execute([
            ':newBal' => $newBalance,
            ':shopId' => $shopId,
        ]);

        // Create transaction record
        $stmt = $pdo->prepare(
            "INSERT INTO AccountTransaction
                (id, shopId, accountBalanceId, type, fromAccount, toAccount, amount,
                 description, referenceId, recordedBy, recordedByName, date)
             VALUES
                (:id, :shopId, :accBalId, :type, :fromAcc, :toAcc, :amount,
                 :desc, :refId, :recBy, :recByName, NOW())"
        );
        $stmt->execute([
            ':id'        => generateId(),
            ':shopId'    => $shopId,
            ':accBalId'  => $accountBalanceId,
            ':type'      => $type,
            ':fromAcc'   => '',  // Callers can set via $description or use specialized wrapper
            ':toAcc'     => $account,
            ':amount'    => $amount,
            ':desc'      => $description,
            ':refId'     => $referenceId,
            ':recBy'     => $recordedBy,
            ':recByName' => $recordedByName,
        ]);

        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        error_log("[AccountBalance] Update failed for shop {$shopId}: {$e->getMessage()}");
    }
}

/**
 * Ensure an AccountBalance row exists for a shop.
 *
 * If no row exists, creates one with all balances set to 0.
 * This MUST be called within an active transaction.
 *
 * @param PDO    $pdo    Database instance
 * @param string $shopId The shop ID
 * @return void
 */
function ensureAccountBalance(PDO $pdo, string $shopId): void
{
    $stmt = $pdo->prepare("SELECT id FROM AccountBalance WHERE shopId = :shopId FOR UPDATE");
    $stmt->execute([':shopId' => $shopId]);
    $row = $stmt->fetch();

    if (!$row) {
        $stmt = $pdo->prepare(
            "INSERT INTO AccountBalance (id, shopId, cashBalance, mpesaBalance, bankBalance, updatedAt)
             VALUES (:id, :shopId, 0, 0, 0, NOW())"
        );
        $stmt->execute([':id' => generateId(), ':shopId' => $shopId]);
    }
}