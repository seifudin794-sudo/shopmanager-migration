<?php
/**
 * PUT    /api/owner/locations/{id} — Update a location.
 * DELETE /api/owner/locations/{id} — Delete a location.
 */
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'PUT') {
    try {
        $user = requireOwner();
        $db = getDB();

        $id = getQueryParam('id', '');
        if (!$id) { jsonError('Location ID is required'); }

        $input = getJsonInput();

        $stmt = $db->prepare("SELECT * FROM Location WHERE id = ?");
        $stmt->execute([$id]);
        $existing = $stmt->fetch();
        if (!$existing) { jsonError('Location not found', 404); }

        $countryVal = $input['country'] !== null ? trim($input['country']) : $existing['country'];
        $cityVal = $input['city'] !== null ? trim($input['city']) : $existing['city'];

        if ($countryVal && $cityVal) {
            $stmt = $db->prepare("SELECT id FROM Location WHERE country = ? AND city = ? AND id != ?");
            $stmt->execute([$countryVal, $cityVal, $id]);
            if ($stmt->fetch()) { jsonError('This location already exists', 409); }
        }

        $updateFields = ["country = ?", "city = ?"];
        $updateValues = [$countryVal, $cityVal];

        if ($input['sortOrder'] !== null) {
            $updateFields[] = "sortOrder = ?";
            $updateValues[] = $input['sortOrder'];
        }

        $updateFields[] = "updatedAt = NOW()";
        $updateValues[] = $id;

        $sql = "UPDATE Location SET " . implode(', ', $updateFields) . " WHERE id = ?";
        $stmt = $db->prepare($sql);
        $stmt->execute($updateValues);

        logActivity($db, null, $user['id'], 'update_location', "Updated location \"{$existing['city']}, {$existing['country']}\"");

        $stmt = $db->prepare("SELECT * FROM Location WHERE id = ?");
        $stmt->execute([$id]);
        $updated = $stmt->fetch();

        jsonSuccess($updated);
    } catch (Throwable $e) {
        error_log("Update location error: {$e->getMessage()}");
        jsonError('Failed to update location', 500);
    }
}

elseif ($method === 'DELETE') {
    try {
        $user = requireOwner();
        $db = getDB();

        $id = getQueryParam('id', '');
        if (!$id) { jsonError('Location ID is required'); }

        $stmt = $db->prepare("SELECT * FROM Location WHERE id = ?");
        $stmt->execute([$id]);
        $existing = $stmt->fetch();
        if (!$existing) { jsonError('Location not found', 404); }

        $stmt = $db->prepare("DELETE FROM Location WHERE id = ?");
        $stmt->execute([$id]);

        logActivity($db, null, $user['id'], 'delete_location', "Deleted location \"{$existing['city']}, {$existing['country']}\"");

        jsonSuccess(['message' => 'Location deleted']);
    } catch (Throwable $e) {
        error_log("Delete location error: {$e->getMessage()}");
        jsonError('Failed to delete location', 500);
    }
} else {
    jsonError('Method not allowed', 405);
}
