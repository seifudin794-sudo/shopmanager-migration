<?php
/**
 * GET  /api/owner/locations — List all locations.
 * POST /api/owner/locations — Create a new location.
 */
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    try {
        requireOwner();
        $db = getDB();

        $stmt = $db->prepare("SELECT * FROM Location ORDER BY sortOrder ASC, country ASC, city ASC");
        $stmt->execute();
        $locations = $stmt->fetchAll();

        jsonSuccess($locations);
    } catch (Throwable $e) {
        error_log("Fetch locations error: {$e->getMessage()}");
        jsonError('Failed to fetch locations', 500);
    }
}

elseif ($method === 'POST') {
    try {
        $user = requireOwner();
        $db = getDB();

        $input = getJsonInput();
        $country = trim($input['country'] ?? 'Kenya');
        $city = trim($input['city'] ?? '');
        $sortOrder = $input['sortOrder'] ?? null;

        if (!$city) { jsonError('City is required'); }

        $stmt = $db->prepare("SELECT id FROM Location WHERE country = ? AND city = ?");
        $stmt->execute([$country, $city]);
        if ($stmt->fetch()) { jsonError('This location (country + city) already exists', 409); }

        if ($sortOrder === null) {
            $stmt = $db->prepare("SELECT MAX(sortOrder) AS maxSort FROM Location");
            $stmt->execute();
            $row = $stmt->fetch();
            $sortOrder = ((int) ($row['maxSort'] ?? 0)) + 1;
        }

        $locId = generateId();
        $stmt = $db->prepare("INSERT INTO Location (id, country, city, sortOrder, createdAt, updatedAt) VALUES (?, ?, ?, ?, NOW(), NOW())");
        $stmt->execute([$locId, $country, $city, $sortOrder]);

        logActivity($db, null, $user['id'], 'create_location', "Created location \"{$city}, {$country}\"");

        $stmt = $db->prepare("SELECT * FROM Location WHERE id = ?");
        $stmt->execute([$locId]);
        $location = $stmt->fetch();

        jsonSuccess($location, 201);
    } catch (Throwable $e) {
        error_log("Create location error: {$e->getMessage()}");
        jsonError('Failed to create location', 500);
    }
} else {
    jsonError('Method not allowed', 405);
}
