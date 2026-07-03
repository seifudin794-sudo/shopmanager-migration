<?php
/**
 * GET /api/shop/activity-log — Fetch last 20 activities for a shop
 *     ?shopId=xxx
 */
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];

if ($method !== 'GET') jsonError('Method not allowed', 405);

$user = authenticate();
if (!$user) jsonError('Unauthorized', 401);

$shopId = getQueryParam('shopId');
if (!$shopId) jsonError('shopId required');

try {
    $db = getDB();

    $stmt = $db->prepare(
        "SELECT al.id, al.action, al.details, al.date,
                u.id AS userId, u.fullName AS userName, u.username AS userUsername, u.role AS userRole
         FROM ActivityLog al
         LEFT JOIN User u ON al.userId = u.id
         WHERE al.shopId = ?
         ORDER BY al.date DESC
         LIMIT 20"
    );
    $stmt->execute([$shopId]);
    $activities = $stmt->fetchAll();

    $result = array_map(function ($a) {
        return [
            'id'        => $a['id'],
            'action'    => $a['action'],
            'details'   => $a['details'],
            'date'      => formatDateFromDB($a['date']),
            'userName'  => $a['userName'] ?: $a['userUsername'] ?: 'System',
            'userRole'  => $a['userRole'] ?: '',
        ];
    }, $activities);

    jsonSuccess($result);
} catch (Throwable $e) {
    error_log('Fetch activity log error: ' . $e->getMessage());
    jsonError('Failed to fetch activity log', 500);
}