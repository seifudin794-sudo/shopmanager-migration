#!/bin/bash
# Combined keepalive + monitoring script
PROJECT_DIR="/home/z/my-project"
LOG_FILE="$PROJECT_DIR/dev.log"
STATUS_FILE="$PROJECT_DIR/status.log"
RESTART_COUNT=0
CHECK_INTERVAL=30

cd "$PROJECT_DIR"
> "$STATUS_FILE"

# Start monitoring loop in background
(
  while true; do
    sleep $CHECK_INTERVAL
    HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/ 2>/dev/null)
    echo "[$(date '+%H:%M:%S')] curl check: HTTP $HTTP_CODE (restarts so far: $RESTART_COUNT)" >> "$STATUS_FILE"
  done
) &
MONITOR_PID=$!

# Keepalive loop in foreground
while true; do
  # Clean port
  fuser -k 3000/tcp 2>/dev/null
  lsof -ti:3000 2>/dev/null | xargs kill -9 2>/dev/null
  sleep 2

  RESTART_COUNT=$((RESTART_COUNT + 1))
  echo "[$(date '+%H:%M:%S')] === RESTART #$RESTART_COUNT - Starting dev server... ===" >> "$LOG_FILE"
  echo "[$(date '+%H:%M:%S')] === RESTART #$RESTART_COUNT - Starting dev server... ===" >> "$STATUS_FILE"
  
  # Start server (foreground - when killed, loop continues)
  bun run dev >> "$LOG_FILE" 2>&1
  
  EXIT_CODE=$?
  echo "[$(date '+%H:%M:%S')] === RESTART #$RESTART_COUNT - Exited (code:$EXIT_CODE), restarting in 2s ===" >> "$LOG_FILE"
  echo "[$(date '+%H:%M:%S')] === RESTART #$RESTART_COUNT - Exited (code:$EXIT_CODE), restarting in 2s ===" >> "$STATUS_FILE"
  sleep 2
done
