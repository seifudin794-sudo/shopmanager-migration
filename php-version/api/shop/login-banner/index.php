<?php
/**
 * GET    /api/shop/login-banner — Get shop's login banner image
 * PUT    /api/shop/login-banner — Upload/update the login page banner image
 * DELETE /api/shop/login-banner — Remove the login page banner image
 */
require_once __DIR__ . '/../../../config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];

// ────────────────────────────────────────────────────────────────────────────
// GET — Return shop's loginBannerImage
// ────────────────────────────────────────────────────────────────────────────
if ($method === 'GET') {
    $user = authenticate();
    if (!$user) jsonError('Unauthorized', 401);

    $shopId = getQueryParam('shopId') ?: ($user['shopId'] ?? '');
    if (!$shopId) jsonError('No shop assigned');

    try {
        $db = getDB();
        $stmt = $db->prepare("SELECT loginBannerImage FROM Shop WHERE id = ?");
        $stmt->execute([$shopId]);
        $shop = $stmt->fetch();
        if (!$shop) jsonError('Shop not found', 404);

        jsonSuccess(['loginBannerImage' => $shop['loginBannerImage'] ?? '']);
    } catch (Throwable $e) {
        error_log('Login banner GET error: ' . $e->getMessage());
        jsonError('Failed to fetch banner image', 500);
    }
    exit;
}

// ────────────────────────────────────────────────────────────────────────────
// PUT — Upload/update the login page banner image
// ────────────────────────────────────────────────────────────────────────────
if ($method === 'PUT') {
    $user = authenticate();
    if (!$user) jsonError('Unauthorized', 401);

    $shopId = $user['shopId'] ?? '';
    if (!$shopId) jsonError('No shop assigned');

    // Handle file upload
    if (empty($_FILES['bannerImage'])) {
        // Fallback: accept JSON body with base64
        $input = getJsonInput();
        $imageData = $input['bannerImage'] ?? '';
        if (!$imageData) jsonError('No image provided');

        // Decode base64
        $imageData = preg_replace('#^data:image/\w+;base64,#i', '', $imageData);
        $fileContent = base64_decode($imageData);
        if (!$fileContent) jsonError('Invalid image data');

        // Validate size (5MB)
        if (strlen($fileContent) > 5 * 1024 * 1024) jsonError('Image too large. Maximum size is 5MB.');
    } else {
        $file = $_FILES['bannerImage'];
        if ($file['error'] !== UPLOAD_ERR_OK) jsonError('Upload failed');
        if ($file['size'] > 5 * 1024 * 1024) jsonError('Image too large. Maximum size is 5MB.');

        $allowedMimes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
        $finfo = finfo_open(FILEINFO_MIME_TYPE);
        $mime = finfo_file($finfo, $file['tmp_name']);
        finfo_close($finfo);

        if (!in_array($mime, $allowedMimes)) {
            jsonError('Invalid file type. Use JPEG, PNG, WebP, or GIF.');
        }

        $fileContent = file_get_contents($file['tmp_name']);
    }

    try {
        $db = getDB();

        // Determine extension
        $finfo = finfo_open(FILEINFO_MIME_TYPE);
        $mime = finfo_buffer($finfo, $fileContent);
        finfo_close($finfo);
        $mimeToExt = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp', 'image/gif' => 'gif'];
        $ext = $mimeToExt[$mime] ?? 'jpg';

        // Save file
        $uploadsDir = API_DIR . '/uploads/login';
        if (!is_dir($uploadsDir)) mkdir($uploadsDir, 0755, true);

        $filename = "banner_{$shopId}_" . bin2hex(random_bytes(4)) . ".{$ext}";
        $filePath = $uploadsDir . '/' . $filename;
        file_put_contents($filePath, $fileContent);

        $imageUrl = "/uploads/login/{$filename}";

        $stmt = $db->prepare("UPDATE Shop SET loginBannerImage = ?, updatedAt = NOW() WHERE id = ?");
        $stmt->execute([$imageUrl, $shopId]);

        jsonSuccess(['loginBannerImage' => $imageUrl]);
    } catch (Throwable $e) {
        error_log('Login banner upload error: ' . $e->getMessage());
        jsonError('Failed to upload banner image', 500);
    }
    exit;
}

// ────────────────────────────────────────────────────────────────────────────
// DELETE — Remove the login page banner image
// ────────────────────────────────────────────────────────────────────────────
if ($method === 'DELETE') {
    $user = authenticate();
    if (!$user) jsonError('Unauthorized', 401);

    $shopId = $user['shopId'] ?? '';
    if (!$shopId) jsonError('No shop assigned');

    try {
        $db = getDB();
        $stmt = $db->prepare("UPDATE Shop SET loginBannerImage = '', updatedAt = NOW() WHERE id = ?");
        $stmt->execute([$shopId]);

        jsonSuccess(null);
    } catch (Throwable $e) {
        error_log('Login banner delete error: ' . $e->getMessage());
        jsonError('Failed to remove banner image', 500);
    }
    exit;
}

jsonError('Method not allowed', 405);