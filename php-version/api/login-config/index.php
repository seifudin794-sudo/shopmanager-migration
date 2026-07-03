<?php
/**
 * GET /api/login-config — Public endpoint for login page configuration.
 * Returns shop info needed to render the login page (before auth).
 */
require_once __DIR__ . '/../../config/helpers.php';

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    jsonError('Method not allowed', 405);
}

try {
    $db = getDB();

    // Get the first active shop with a login banner
    $stmt = $db->prepare(
        "SELECT name, loginBannerImage, logoUrl, category, city, country
         FROM Shop
         WHERE status = 'active' AND loginBannerImage != '' AND loginBannerImage IS NOT NULL
         ORDER BY createdAt ASC
         LIMIT 1"
    );
    $stmt->execute();
    $shop = $stmt->fetch();

    if ($shop && $shop['loginBannerImage']) {
        jsonSuccess([
            'shopName'    => $shop['name'],
            'bannerImage' => $shop['loginBannerImage'],
            'logoUrl'     => $shop['logoUrl'],
            'category'    => $shop['category'],
            'city'        => $shop['city'],
            'country'     => $shop['country'],
        ]);
    }

    jsonSuccess(null);
} catch (Throwable $e) {
    // Gracefully return null on any error
    jsonSuccess(null);
}