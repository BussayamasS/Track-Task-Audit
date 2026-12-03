@echo off
cd /d "%~dp0"
if not exist node_modules call npm install
start "" http://172.17.80.133:8093
npm run dev
