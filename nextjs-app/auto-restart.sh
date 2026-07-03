#!/bin/bash
cd /home/z/my-project
if ! ss -tlnp | grep -q ":3000 "; then
  fuser -k 3000/tcp 2>/dev/null
  sleep 1
  nohup bun run dev >> dev.log 2>&1 &
fi
