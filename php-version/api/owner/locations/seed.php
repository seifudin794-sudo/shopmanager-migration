<?php
/**
 * POST /api/owner/locations/seed — Seed locations from existing shops.
 */
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];

if ($method !== 'POST') {
    jsonError('Method not allowed', 405);
}

try {
    requireOwner();
    $db = getDB();

    $stmt = $db->prepare("SELECT COUNT(*) AS cnt FROM Location");
    $stmt->execute();
    $count = (int) $stmt->fetchColumn();

    if ($count > 0) {
        $stmt = $db->prepare("SELECT * FROM Location ORDER BY sortOrder ASC, country ASC, city ASC");
        $stmt->execute();
        $existing = $stmt->fetchAll();
        jsonSuccess(['message' => 'Already seeded', 'data' => $existing]);
        return;
    }

    $stmt = $db->prepare("SELECT DISTINCT country, city FROM Shop WHERE city != '' ORDER BY country, city");
    $stmt->execute();
    $shops = $stmt->fetchAll();

    $locations = [];
    $i = 0;
    foreach ($shops as $shop) {
        $stmt = $db->prepare("SELECT id FROM Location WHERE country = ? AND city = ?");
        $stmt->execute([$shop['country'], $shop['city']]);
        if (!$stmt->fetch()) {
            $locId = generateId();
            $stmt = $db->prepare("INSERT INTO Location (id, country, city, sortOrder, createdAt, updatedAt) VALUES (?, ?, ?, ?, NOW(), NOW())");
            $stmt->execute([$locId, $shop['country'], $shop['city'], $i + 1]);
            $i++;
            $locations[] = ['id' => $locId, 'country' => $shop['country'], 'city' => $shop['city'], 'sortOrder' => $i];
        }
    }

    jsonSuccess(['data' => $locations, 'count' => count($locations)]);
} catch (Throwable $e) {
    error_log("Seed locations error: {$e->getMessage()}");
    jsonError('Failed to seed locations', 500);
}
