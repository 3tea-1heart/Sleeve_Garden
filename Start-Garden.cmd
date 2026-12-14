@echo off
setlocal
cd /d "%~dp0"
if not exist "app\node_modules\vite\package.json" goto setup
if not exist "workspace\public\catalog.json" (
  if not exist ".venv\Scripts\python.exe" goto setup
  ".venv\Scripts\python.exe" -m pipeline build
  if errorlevel 1 goto failed
)
echo Sleeve Garden - http://127.0.0.1:5173/
call npm.cmd --prefix app run dev -- --open
if errorlevel 1 goto failed
exit /b 0
:setup
echo Please complete the setup steps in README.md first.
:failed
echo If the garden is already running, open http://127.0.0.1:5173/
pause
exit /b 1
