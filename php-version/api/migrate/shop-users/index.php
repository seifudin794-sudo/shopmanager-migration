<?php
/**
 * POST /api/migrate/shop-users — Migrate existing users' shopId to ShopUser entries
 *     One-time migration. Requires owner role.
 */
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];

if ($method !== 'POST') jsonError('Method not allowed', 405);

$user = requireOwner();

try {
    $db = getDB();

    $stmt = $db->prepare("SELECT id, shopId, username, fullName FROM User WHERE shopId IS NOT NULL AND shopId != ''");
    $stmt->execute([]);
    $users = $stmt->fetchAll();

    $created = 0;
    $results = [];

    foreach ($users as $u) {
        // Check if ShopUser already exists
        $stmt = $db->prepare("SELECT id FROM ShopUser WHERE userId = ? AND shopId = ? LIMIT 1");
        $stmt->execute([$u['id'], $u['shopId']]);
        if ($stmt->fetch()) continue;

        $stmt = $db->prepare("INSERT INTO ShopUser (id, userId, shopId, createdAt) VALUES (?, ?, ?, NOW())");
        $stmt->execute([generateId(), $u['id'], $u['shopId']]);
        $created++;
        $results[] = ($u['fullName'] ?: $u['username']) . " → shop {$u['shopId']}";
    }

    jsonSuccess([
        'message' => "Migration complete. Created {$created} ShopUser records.",
        'created' => $created,
        'total'   => count($users),
        'results' => $results,
    ]);
} catch (Throwable $e) {
    error_log('Migration error: ' . $e->getMessage());
    jsonError('Migration failed', 500);
}