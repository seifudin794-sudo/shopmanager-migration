#!/bin/bash
# Resilient Watchdog - Ignores SIGTERM and auto-restarts dev server
trap '' SIGTERM SIGINT SIGHUP SIGQUIT

PROJECT_DIR="/home/z/my-project"
LOG_FILE="$PROJECT_DIR/dev.log"
PORT=3000

cd "$PROJECT_DIR"

while true; do
  # Clean port
  fuser -k $PORT/tcp 2>/dev/null
  lsof -ti:$PORT 2>/dev/null | xargs kill -9 2>/dev/null
  sleep 2

  echo "[$(date '+%H:%M:%S')] Starting dev server..." >> "$LOG_FILE"
  
  # Start child, also ignoring signals
  (trap '' SIGTERM SIGINT; exec bun run dev) >> "$LOG_FILE" 2>&1
  
  echo "[$(date '+%H:%M:%S')] Server exited, restarting in 2s..." >> "$LOG_FILE"
  sleep 2
done
