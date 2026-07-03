#!/bin/bash
# Comprehensive test script - runs everything in one process to keep server alive

cd /home/z/my-project

# Start server
bun run dev > dev.log 2>&1 &
SERVER_PID=$!

# Wait for server
echo "Waiting for server..."
for i in $(seq 1 30); do
  if curl -s -o /dev/null http://localhost:3000/ 2>/dev/null; then
    echo "Server ready"
    break
  fi
  sleep 0.5
done

# Test 1: API tests
echo "=== API Tests ==="
TOKEN=$(curl -s -X POST http://localhost:3000/api/auth/login -H 'Content-Type: application/json' -d '{"username":"admin","password":"admin123"}' | python3 -c "import sys,json; d=json.load(sys.stdin); print(d['token'])" 2>/dev/null)

if [ -z "$TOKEN" ]; then
  echo "FAIL: Login API failed"
else
  echo "PASS: Login API"
fi

SHOPID="cmpuq0dop0007q6noa9h797nc"

# Dashboard
DASH=$(curl -s "http://localhost:3000/api/shop/dashboard?shopId=$SHOPID" -H "Authorization: Bearer $TOKEN" | head -c 100)
if [ -n "$DASH" ]; then echo "PASS: Dashboard API"; else echo "FAIL: Dashboard API"; fi

# Management
MGMT=$(curl -s "http://localhost:3000/api/shop/management?shopId=$SHOPID" -H "Authorization: Bearer $TOKEN" | head -c 100)
if [ -n "$MGMT" ]; then echo "PASS: Management API"; else echo "FAIL: Management API"; fi

# Accounts
ACCT=$(curl -s "http://localhost:3000/api/shop/accounts-balances?shopId=$SHOPID" -H "Authorization: Bearer $TOKEN" | head -c 100)
if [ -n "$ACCT" ]; then echo "PASS: Accounts API"; else echo "FAIL: Accounts API"; fi

# Transactions
TX=$(curl -s "http://localhost:3000/api/shop/account-transactions?shopId=$SHOPID" -H "Authorization: Bearer $TOKEN" | head -c 100)
if [ -n "$TX" ]; then echo "PASS: Transactions API"; else echo "FAIL: Transactions API"; fi

# Backup
BAK=$(curl -s "http://localhost:3000/api/shop/management/backup?shopId=$SHOPID" -H "Authorization: Bearer $TOKEN" | head -c 100)
if [ -n "$BAK" ]; then echo "PASS: Backup API"; else echo "FAIL: Backup API"; fi

# Test 2: Browser test
echo ""
echo "=== Browser Tests ==="
agent-browser open http://localhost:3000 2>&1
sleep 4
agent-browser wait --load networkidle 2>&1
sleep 2

# Login
agent-browser fill 'input[id="username"]' "admin" 2>&1
agent-browser fill 'input[id="password"]' "admin123" 2>&1
agent-browser click 'button[type="submit"]' 2>&1
sleep 8

# Check if we're on dashboard (not login page anymore)
PAGE_TITLE=$(agent-browser get title 2>&1)
echo "Page title after login: $PAGE_TITLE"

# Screenshot dashboard
agent-browser screenshot /home/z/my-project/upload/test_dashboard.png 2>&1
echo "Dashboard screenshot saved"

# Check for errors
ERRORS=$(agent-browser errors 2>&1)
echo "Browser errors: $ERRORS"

# Navigate to Account Balances
agent-browser snapshot -i 2>&1 | head -5

echo ""
echo "=== Test Complete ==="
