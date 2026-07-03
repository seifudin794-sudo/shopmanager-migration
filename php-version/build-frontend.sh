#!/bin/bash
# Build the React frontend and copy to the PHP project's public/ directory
# Run this from the php-version/ directory

set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
NEXTJS_DIR="$(dirname "$SCRIPT_DIR")"
PUBLIC_DIR="$SCRIPT_DIR/public"

echo "=== Building React Frontend for PHP Version ==="

# Check if we're in the right place
if [ ! -f "$NEXTJS_DIR/package.json" ]; then
    echo "ERROR: Cannot find package.json at $NEXTJS_DIR"
    echo "Make sure php-version/ is inside the Next.js project directory."
    exit 1
fi

# Backup original config
echo "[1/5] Backing up next.config.ts..."
cp "$NEXTJS_DIR/next.config.ts" "$NEXTJS_DIR/next.config.ts.bak"

# Create static export config
echo "[2/5] Creating static export config..."
cat > "$NEXTJS_DIR/next.config.ts" << 'NEXTCONFIG'
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: 'export',
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
NEXTCONFIG

# Build the Next.js app
echo "[3/5] Building Next.js app (this may take a minute)..."
cd "$NEXTJS_DIR"
bun run build

# Copy output to PHP public directory
echo "[4/5] Copying built files to $PUBLIC_DIR..."
rm -rf "$PUBLIC_DIR"/*
cp -r "$NEXTJS_DIR/out/"* "$PUBLIC_DIR/"

# Restore original config
echo "[5/5] Restoring original next.config.ts..."
mv "$NEXTJS_DIR/next.config.ts.bak" "$NEXTJS_DIR/next.config.ts"

echo ""
echo "=== Build Complete ==="
echo "Frontend files copied to: $PUBLIC_DIR"
echo ""
echo "To test:"
echo "  1. Import database.sql into MySQL"
echo "  2. Configure config.php"
echo "  3. Start Apache (XAMPP/WAMP)"
echo "  4. Access your app!"
echo ""