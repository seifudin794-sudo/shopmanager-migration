<?php
/**
 * GET /api/shop/reminders/auto — Same as reminders GET (for automatic checking)
 */
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];

if ($method !== 'GET') jsonError('Method not allowed', 405);

jsonError('Not implemented', 501);