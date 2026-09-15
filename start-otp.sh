#!/bin/bash
node otp-server.cjs &
PID=$!
while kill -0 $PID 2>/dev/null; do
  sleep 60
  echo "[heartbeat] OTP server is still running..."
done
