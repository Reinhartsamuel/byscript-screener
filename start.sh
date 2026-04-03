#!/bin/bash
set -e

echo "[start] Launching backend on port 3000..."
BACKEND_PORT=3000 node dist/index.js &
BACKEND_PID=$!

echo "[start] Launching frontend on port ${PORT:-3001}..."
cd web
npm start

# If Next.js exits, kill backend
kill $BACKEND_PID 2>/dev/null || true
