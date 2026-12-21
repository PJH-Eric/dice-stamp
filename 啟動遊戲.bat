@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 骰子蓋印章啟動中…
start "" http://localhost:3140/
node server.js
pause
