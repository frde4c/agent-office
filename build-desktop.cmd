@echo off
setlocal
cd /d "%~dp0"
if not exist .venv\Scripts\python.exe (
  py -3.12 -m venv .venv || python -m venv .venv || goto failed
)
set "PY=.venv\Scripts\python.exe"
"%PY%" -m pip install --disable-pip-version-check -r requirements-desktop.txt || goto failed
"%PY%" -m PyInstaller --noconfirm --clean --onefile --windowed --name AgentOffice --icon AgentOffice.ico --add-data "AgentOffice.ico;." --add-data "web/index.html;web" --add-data "web/mark.svg;web" --add-data "web/app.js;web" --add-data "web/style.css;web" --hidden-import webview.platforms.edgechromium --hidden-import webview.platforms.winforms desktop.py || goto failed
copy /Y dist\AgentOffice.exe .\AgentOffice.exe >nul || goto failed
echo Built AgentOffice.exe
exit /b 0
:failed
echo Failed to build Agent Office. Check Python 3.12 and close any running copy.
exit /b 1
