@echo off
echo Starting Jujutsu Kaisen Cursed Clash Server (Singleplayer + Multiplayer 1v1)...
where node >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
  echo Node.js not found! Falling back to static Python server ^(Singleplayer only^)...
  start "" "http://127.0.0.1:8765"
  python -m http.server 8765 --bind 127.0.0.1 --directory "d:\Animations\jjk_game\web"
  exit /b
)
start "" "http://127.0.0.1:8765"
node "d:\Animations\jjk_game\web\server.mjs"
