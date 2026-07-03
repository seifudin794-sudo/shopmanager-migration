<?php
/**
 * /api/shop/reports/encrypt-pdf — Encrypt PDF with password via qpdf
 * Source: src/app/api/shop/reports/encrypt-pdf/route.ts
 */
require_once __DIR__ . '/../../../config/helpers.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') jsonError('Method not allowed', 405);

$user = authenticate();
if (!$user) jsonError('Unauthorized', 401);

try {
    $input = getJsonInput();
    $pdfBase64 = $input['pdfBase64'] ?? '';
    $password = $input['password'] ?? '';
    $filename = $input['filename'] ?? 'report.pdf';

    if (!$pdfBase64 || !$password) {
        jsonError('Missing PDF data or password');
    }

    // Decode base64 PDF
    $pdfBuffer = base64_decode($pdfBase64, true);
    if ($pdfBuffer === false) {
        jsonError('Invalid base64 PDF data');
    }

    // Write to temp files
    $tmpName = 'pdf_' . time() . '_' . bin2hex(random_bytes(3));
    $inputPath = sys_get_temp_dir() . DIRECTORY_SEPARATOR . "{$tmpName}_input.pdf";
    $outputPath = sys_get_temp_dir() . DIRECTORY_SEPARATOR . "{$tmpName}_encrypted.pdf";

    try {
        file_put_contents($inputPath, $pdfBuffer);

        // Encrypt with qpdf
        $cmd = sprintf(
            'qpdf --encrypt --user-password=%s --owner-password=%s --bits=256 -- %s %s 2>&1',
            escapeshellarg($password),
            escapeshellarg($password),
            escapeshellarg($inputPath),
            escapeshellarg($outputPath)
        );
        exec($cmd, $output, $returnCode);

        if ($returnCode !== 0) {
            error_log('qpdf encrypt error: ' . implode("\n", $output));
            jsonError('Failed to encrypt PDF', 500);
        }

        if (!file_exists($outputPath)) {
            jsonError('Failed to encrypt PDF', 500);
        }

        // Read encrypted PDF and send as binary
        $encryptedPdf = file_get_contents($outputPath);

        // Clean up temp files
        @unlink($inputPath);
        @unlink($outputPath);

        // Send binary response
        header('Content-Type: application/pdf');
        header('Content-Disposition: attachment; filename="' . addslashes($filename) . '"');
        header('Content-Length: ' . strlen($encryptedPdf));
        echo $encryptedPdf;
        exit;
    } finally {
        @unlink($inputPath);
        @unlink($outputPath);
    }
} catch (Throwable $e) {
    error_log('PDF encryption error: ' . $e->getMessage());
    jsonError('Failed to encrypt PDF', 500);
}