<?php
/**
 * GET /api/owner/superadmins — List all superadmin users with shop assignments.
 */
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];

if ($method !== 'GET') {
    jsonError('Method not allowed', 405);
}

try {
    requireOwner();
    $db = getDB();

    $stmt = $db->prepare(
        "SELECT u.id, u.username, u.fullName, u.email, u.phone, u.suspended, u.createdAt,
                (SELECT COUNT(*) FROM ShopUser WHERE userId = u.id) AS shopCount
         FROM User u WHERE u.role = 'superadmin' ORDER BY u.createdAt DESC"
    );
    $stmt->execute();
    $superadmins = $stmt->fetchAll();

    $result = [];
    foreach ($superadmins as $sa) {
        $stmt = $db->prepare("SELECT s.id, s.name FROM ShopUser su JOIN Shop s ON su.shopId = s.id WHERE su.userId = ?");
        $stmt->execute([$sa['id']]);
        $shops = $stmt->fetchAll();

        $result[] = [
            'id' => $sa['id'],
            'username' => $sa['username'],
            'fullName' => $sa['fullName'],
            'email' => $sa['email'],
            'phone' => $sa['phone'],
            'suspended' => (bool) $sa['suspended'],
            'shopCount' => (int) $sa['shopCount'],
            'shops' => $shops,
        ];
    }

    jsonSuccess(['superadmins' => $result]);
} catch (Throwable $e) {
    error_log("Fetch superadmins error: {$e->getMessage()}");
    jsonError('Failed to fetch superadmins', 500);
}
