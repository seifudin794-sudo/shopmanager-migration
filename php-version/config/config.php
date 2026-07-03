<?php
/**
 * Shop Management System - Configuration
 * PHP + MySQL Backend
 */

// ─── LOAD .env FILE ───
$envFile = __DIR__ . '/../.env';
if (file_exists($envFile)) {
    $lines = file($envFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    foreach ($lines as $line) {
        $line = trim($line);
        if ($line === '' || str_starts_with($line, '#')) continue;
        if (strpos($line, '=') === false) continue;
        [$key, $value] = explode('=', $line, 2);
        $key = trim($key);
        $value = trim($value);
        // Remove surrounding quotes
        if (preg_match('/^["\'](.*)["\']\s*$/', $value, $m)) {
            $value = $m[1];
        }
        putenv("$key=$value");
        $_ENV[$key] = $value;
    }
}

// ─── ERROR REPORTING ───
error_reporting(E_ALL);
ini_set('display_errors', '0');
ini_set('log_errors', '1');

// ─── TIMEZONE ───
date_default_timezone_set('Africa/Nairobi');

// ─── DATABASE CONFIGURATION ───
define('DB_HOST', getenv('DB_HOST') ?: 'localhost');
define('DB_PORT', getenv('DB_PORT') ?: '3306');
define('DB_NAME', getenv('DB_NAME') ?: 'shop_manager');
define('DB_USER', getenv('DB_USER') ?: 'root');
define('DB_PASS', getenv('DB_PASS') ?: '');

// ─── JWT / AUTH CONFIGURATION ───
define('AUTH_SECRET', getenv('AUTH_SECRET') ?: 'change-this-secret-in-production-abc123xyz');
define('AUTH_COOKIE_NAME', 'sm_auth');
define('COOKIE_MAX_AGE', 24 * 60 * 60); // 24 hours
define('TOKEN_EXPIRY_HOURS', 24);

// ─── CORS ───
define('CORS_ALLOWED_ORIGINS', getenv('CORS_ORIGINS') ?: '*');

// ─── PATHS ───
define('API_DIR', __DIR__ . '/..');
define('UPLOADS_DIR', API_DIR . '/uploads');

// ─── DATABASE CONNECTION (PDO) ───
function getDB(): PDO {
    static $pdo = null;
    if ($pdo === null) {
        try {
            $dsn = 'mysql:host=' . DB_HOST . ';port=' . DB_PORT . ';dbname=' . DB_NAME . ';charset=utf8mb4';
            $pdo = new PDO($dsn, DB_USER, DB_PASS, [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES => false,
            ]);
        } catch (PDOException $e) {
            http_response_code(500);
            echo json_encode(['success' => false, 'error' => 'Database connection failed: ' . $e->getMessage()]);
            exit;
        }
    }
    return $pdo;
}

// ─── GENERATE CUID-LIKE ID ───
function generateId(): string {
    $timestamp = dechex(floor(microtime(true) * 1000));
    $random = bin2hex(random_bytes(8));
    return 'c' . substr($timestamp, -8) . $random;
}

// ─── CORS HEADERS ───
function setCorsHeaders(): void {
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '*';
    if (CORS_ALLOWED_ORIGINS !== '*') {
        $allowed = explode(',', CORS_ALLOWED_ORIGINS);
        if (!in_array($origin, $allowed)) {
            $origin = $allowed[0];
        }
    }
    header('Access-Control-Allow-Origin: ' . $origin);
    header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type, Authorization');
    header('Access-Control-Allow-Credentials: true');
    header('Access-Control-Max-Age: 86400');
}

// Handle preflight
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    setCorsHeaders();
    http_response_code(204);
    exit;
}

setCorsHeaders();

// ─── CONTENT TYPE ───
header('Content-Type: application/json; charset=utf-8');