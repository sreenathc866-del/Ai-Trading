#!/usr/bin/env bash
# Exit immediately if a command exits with a non-zero status
set -o errexit

echo ">>> Step 1: Building React Frontend..."
cd frontend
npm install
npm run build
cd ..

echo ">>> Step 2: Installing Python Backend Dependencies..."
cd backend
pip install --upgrade pip
pip install -r requirements.txt
cd ..

echo ">>> All-in-One Build Succeeded!"
