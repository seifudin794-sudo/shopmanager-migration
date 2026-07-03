<?php
/**
 * PUT /api/shop/reminders/detail.php?id=xxx — Dismiss/acknowledge a reminder (not yet implemented)
 */
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];

if ($method !== 'PUT') jsonError('Method not allowed', 405);

jsonError('Not implemented', 501);