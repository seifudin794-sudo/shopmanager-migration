#!/bin/bash
PROJECT="/home/z/my-project"
LOG="$PROJECT/dev.log"
PORT=3000
PING_URL="http://127.0.0.1:$PORT/"

# Start server if not running
ensure_server() {
  if ! ss -tlnp | grep -q ":$PORT "; then
    fuser -k $PORT/tcp 2>/dev/null
    sleep 1
    cd "$PROJECT" && bun run dev >> "$LOG" 2>&1 &
    sleep 8
  fi
}

# Main loop
while true; do
  # Ping server to keep it warm (prevents sandbox idle kill)
  curl -s -o /dev/null -w "" --connect-timeout 3 --max-time 5 "$PING_URL" 2>/dev/null
  
  # If ping failed, server might be dead - restart
  if ! ss -tlnp | grep -q ":$PORT "; then
    ensure_server
  fi
  
  sleep 5
done
