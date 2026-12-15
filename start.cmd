@echo off
setlocal
cd /d "%~dp0"
if not exist AgentOffice.exe (
  echo Building the Windows app on first use. Python 3.12 and internet access are required.
  call build-desktop.cmd
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
start "" "%~dp0AgentOffice.exe"
