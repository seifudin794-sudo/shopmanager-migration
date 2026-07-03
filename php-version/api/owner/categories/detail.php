<?php
/**
 * PUT    /api/owner/categories/{id} — Update a category.
 * DELETE /api/owner/categories/{id} — Delete a category.
 */
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'PUT') {
    try {
        $user = requireOwner();
        $db = getDB();

        $id = getQueryParam('id', '');
        if (!$id) { jsonError('Category ID is required'); }

        $input = getJsonInput();

        $stmt = $db->prepare("SELECT * FROM ShopCategory WHERE id = ?");
        $stmt->execute([$id]);
        $existing = $stmt->fetch();
        if (!$existing) { jsonError('Category not found', 404); }

        $name = $input['name'] ?? null;
        $icon = $input['icon'] ?? null;
        $sortOrder = $input['sortOrder'] ?? null;

        if ($name !== null && trim($name)) {
            $stmt = $db->prepare("SELECT id FROM ShopCategory WHERE name = ? AND id != ?");
            $stmt->execute([trim($name), $id]);
            if ($stmt->fetch()) { jsonError('Category with this name already exists', 409); }
        }

        $updateFields = [];
        $updateValues = [];

        if ($name !== null) { $updateFields[] = "name = ?"; $updateValues[] = trim($name); }
        if ($icon !== null) { $updateFields[] = "icon = ?"; $updateValues[] = $icon; }
        if ($sortOrder !== null) { $updateFields[] = "sortOrder = ?"; $updateValues[] = $sortOrder; }

        if (!empty($updateFields)) {
            $sql = "UPDATE ShopCategory SET " . implode(', ', $updateFields) . ", updatedAt = NOW() WHERE id = ?";
            $updateValues[] = $id;
            $stmt = $db->prepare($sql);
            $stmt->execute($updateValues);
        }

        logActivity($db, null, $user['id'], 'update_category', "Updated shop category \"{$existing['name']}\"");

        $stmt = $db->prepare("SELECT * FROM ShopCategory WHERE id = ?");
        $stmt->execute([$id]);
        $updated = $stmt->fetch();

        jsonSuccess($updated);
    } catch (Throwable $e) {
        error_log("Update category error: {$e->getMessage()}");
        jsonError('Failed to update category', 500);
    }
}

elseif ($method === 'DELETE') {
    try {
        $user = requireOwner();
        $db = getDB();

        $id = getQueryParam('id', '');
        if (!$id) { jsonError('Category ID is required'); }

        $stmt = $db->prepare("SELECT * FROM ShopCategory WHERE id = ?");
        $stmt->execute([$id]);
        $existing = $stmt->fetch();
        if (!$existing) { jsonError('Category not found', 404); }

        $stmt = $db->prepare("DELETE FROM ShopCategory WHERE id = ?");
        $stmt->execute([$id]);

        logActivity($db, null, $user['id'], 'delete_category', "Deleted shop category \"{$existing['name']}\"");

        jsonSuccess(['message' => 'Category deleted']);
    } catch (Throwable $e) {
        error_log("Delete category error: {$e->getMessage()}");
        jsonError('Failed to delete category', 500);
    }
} else {
    jsonError('Method not allowed', 405);
}
