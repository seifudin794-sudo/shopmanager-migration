<?php
// ─── Database ───
define('DB_HOST', 'localhost');
define('DB_NAME', 'shop_manager');
define('DB_USER', 'root');
define('DB_PASS', '');  // XAMPP default

// ─── Auth ───
define('AUTH_SECRET', 'change-this-secret-in-production-at-least-32-chars!');
define('AUTH_COOKIE_NAME', 'sm_auth');
define('TOKEN_EXPIRY', 86400); // 24 hours in seconds

// ─── App ───
define('UPLOAD_DIR', __DIR__ . '/uploads/');
define('BACKUP_DIR', __DIR__ . '/backups/');