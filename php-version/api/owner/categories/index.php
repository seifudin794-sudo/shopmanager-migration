<?php
/**
 * GET  /api/owner/categories — List all shop categories.
 * POST /api/owner/categories — Create a new category.
 */
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    try {
        requireOwner();
        $db = getDB();

        $stmt = $db->prepare("SELECT * FROM ShopCategory ORDER BY sortOrder ASC, name ASC");
        $stmt->execute();
        $categories = $stmt->fetchAll();

        jsonSuccess($categories);
    } catch (Throwable $e) {
        error_log("Fetch categories error: {$e->getMessage()}");
        jsonError('Failed to fetch categories', 500);
    }
}

elseif ($method === 'POST') {
    try {
        $user = requireOwner();
        $db = getDB();

        $input = getJsonInput();
        $name = trim($input['name'] ?? '');
        $icon = $input['icon'] ?? '📦';
        $sortOrder = $input['sortOrder'] ?? null;

        if (!$name) { jsonError('Category name is required'); }

        $stmt = $db->prepare("SELECT id FROM ShopCategory WHERE name = ?");
        $stmt->execute([$name]);
        if ($stmt->fetch()) { jsonError('Category with this name already exists', 409); }

        if ($sortOrder === null) {
            $stmt = $db->prepare("SELECT MAX(sortOrder) AS maxSort FROM ShopCategory");
            $stmt->execute();
            $row = $stmt->fetch();
            $sortOrder = ((int) ($row['maxSort'] ?? 0)) + 1;
        }

        $catId = generateId();
        $stmt = $db->prepare("INSERT INTO ShopCategory (id, name, icon, sortOrder, createdAt, updatedAt) VALUES (?, ?, ?, ?, NOW(), NOW())");
        $stmt->execute([$catId, $name, $icon, $sortOrder]);

        logActivity($db, null, $user['id'], 'create_category', "Created shop category \"{$name}\"");

        $stmt = $db->prepare("SELECT * FROM ShopCategory WHERE id = ?");
        $stmt->execute([$catId]);
        $category = $stmt->fetch();

        jsonSuccess($category, 201);
    } catch (Throwable $e) {
        error_log("Create category error: {$e->getMessage()}");
        jsonError('Failed to create category', 500);
    }
} else {
    jsonError('Method not allowed', 405);
}
