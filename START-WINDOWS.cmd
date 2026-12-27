@echo off
title Mustafa-Store
setlocal
cd /d "%~dp0"
where node >nul 2>&1 || goto :node
where npm.cmd >nul 2>&1 || goto :node
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a===22 && b>=15 || a>=24 ? 0 : 1)" || goto :node
if not exist "node_modules\.bin\vite.cmd" (
  call npm.cmd install || goto :failed
)
if not exist ".env.local" if not exist ".env" if not defined SUPABASE_SECRET_KEY (
  copy /-y ".env.example" ".env.local" >nul
  echo Set SUPABASE_SECRET_KEY in .env.local and run this file again.
  goto :failed
)
call npm.cmd run db:check || goto :failed
call npm.cmd run dev || goto :failed
exit /b 0
:node
echo Install Node.js 24.13.0 with npm.
:failed
pause
exit /b 1
