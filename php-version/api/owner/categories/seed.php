<?php
/**
 * POST /api/owner/categories/seed — Seed default shop categories.
 */
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];

if ($method !== 'POST') {
    jsonError('Method not allowed', 405);
}

try {
    requireOwner();
    $db = getDB();

    $stmt = $db->prepare("SELECT COUNT(*) AS cnt FROM ShopCategory");
    $stmt->execute();
    $count = (int) $stmt->fetchColumn();

    if ($count > 0) {
        $stmt = $db->prepare("SELECT * FROM ShopCategory ORDER BY sortOrder ASC, name ASC");
        $stmt->execute();
        $existing = $stmt->fetchAll();
        jsonSuccess(['message' => 'Already seeded', 'data' => $existing]);
        return;
    }

    $SHOP_CATEGORIES = [
        ['name' => 'Pharmacy', 'icon' => '💊'],
        ['name' => 'Clothes & Fashion', 'icon' => '👗'],
        ['name' => 'Cosmetics & Beauty', 'icon' => '💄'],
        ['name' => 'Food Shop / Restaurant', 'icon' => '🍽️'],
        ['name' => 'Electronics', 'icon' => '📱'],
        ['name' => 'Hardware', 'icon' => '🔧'],
        ['name' => 'Supermarket', 'icon' => '🛒'],
        ['name' => 'General Shop', 'icon' => '🏪'],
        ['name' => 'Other', 'icon' => '📦'],
    ];

    $categories = [];
    foreach ($SHOP_CATEGORIES as $i => $cat) {
        $catId = generateId();
        $stmt = $db->prepare("INSERT INTO ShopCategory (id, name, icon, sortOrder, createdAt, updatedAt) VALUES (?, ?, ?, ?, NOW(), NOW())");
        $stmt->execute([$catId, $cat['name'], $cat['icon'], $i + 1]);
        $categories[] = ['id' => $catId, 'name' => $cat['name'], 'icon' => $cat['icon'], 'sortOrder' => $i + 1];
    }

    jsonSuccess(['data' => $categories, 'count' => count($categories)]);
} catch (Throwable $e) {
    error_log("Seed categories error: {$e->getMessage()}");
    jsonError('Failed to seed categories', 500);
}
