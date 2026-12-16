#!/bin/bash
set -eu
cd "$(dirname "$0")"
export PATH="$PATH:$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:/Library/Frameworks/Python.framework/Versions/3.12/bin"

if [[ ! -x .venv/bin/python ]]; then
    if ! command -v python3.12 >/dev/null; then
        echo "Python 3.12를 설치한 뒤 다시 실행하세요." >&2
        exit 1
    fi
    python3.12 -m venv .venv
fi
python=.venv/bin/python
"$python" -m pip install --disable-pip-version-check -r requirements-desktop.txt

# Windows용 AgentOffice.spec과 원본 아이콘을 보존합니다.
mkdir -p build/macos
sips -s format icns AgentOffice.ico --out build/macos/AgentOffice.icns
"$python" -m PyInstaller --noconfirm --clean --windowed --onedir \
    --name AgentOffice --specpath build/macos \
    --osx-bundle-identifier com.github.gusdn2954.agent-office \
    --icon "$PWD/build/macos/AgentOffice.icns" \
    --add-data "$PWD/web/index.html:web" --add-data "$PWD/web/mark.svg:web" \
    --add-data "$PWD/web/app.js:web" --add-data "$PWD/web/style.css:web" \
    --hidden-import webview.platforms.cocoa "$PWD/desktop.py"
echo "빌드 완료 · $PWD/dist/AgentOffice.app"
