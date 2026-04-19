#!/bin/bash
set -e
echo "Starting MolOracle..."
docker compose up -d
sleep 3
(cd backend-py && source venv/bin/activate && uvicorn main:app --reload --port 8000) &
(cd backend-java && ./mvnw spring-boot:run -q) &
(cd frontend && npm run dev) &
echo "Frontend: http://localhost:3000 | API: http://localhost:8000/docs"
wait
