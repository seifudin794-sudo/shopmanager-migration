#!/bin/bash
# Server Keepalive - Run in foreground of a persistent shell
# Restarts the dev server whenever it gets killed by the sandbox

PROJECT_DIR="/home/z/my-project"
LOG_FILE="$PROJECT_DIR/dev.log"
PORT=3000

cd "$PROJECT_DIR"

cleanup_port() {
  fuser -k $PORT/tcp 2>/dev/null
  lsof -ti:$PORT 2>/dev/null | xargs kill -9 2>/dev/null
}

wait_for_port() {
  for i in $(seq 1 15); do
    if ! lsof -ti:$PORT 2>/dev/null > /dev/null; then
      return 0
    fi
    cleanup_port
    sleep 1
  done
  return 1
}

while true; do
  cleanup_port
  wait_for_port

  echo "[$(date '+%H:%M:%S')] Starting dev server..." >> "$LOG_FILE"
  
  # Start server (foreground - when killed, loop continues)
  bun run dev >> "$LOG_FILE" 2>&1
  
  EXIT_CODE=$?
  echo "[$(date '+%H:%M:%S')] Exited (code:$EXIT_CODE), restarting..." >> "$LOG_FILE"
  sleep 1
done
