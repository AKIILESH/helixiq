#!/bin/bash
set -e
export PATH="/opt/homebrew/bin:/usr/local/bin:~/.docker/bin:$PATH"

echo "Starting HelixIq..."
docker compose up -d
sleep 3

(cd backend-py && source venv/bin/activate && uvicorn main:app --reload --port 8000) &
(cd Helixiq-frontend && npm run dev) &

echo "Frontend: http://localhost:5173 | API: http://localhost:8000/docs"
wait
