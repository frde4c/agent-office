# Agent Office (v2)

하나의 채팅 작업실에서 **Codex · Claude · Gemini(Antigravity CLI)** 를 지휘·협업시키고, 직접 수행하는 업무와 결과물 버전까지 한곳에서 관리하는 Windows·macOS 데스크톱 프로그램입니다. Python 오케스트레이션 엔진과 SQLite 저장소를 로컬에서 실행합니다. pywebview는 Windows에서 WebView2, macOS에서 WKWebView를 사용합니다.

## 시작하기

### macOS

1. Python 3.12를 설치하고 저장소 폴더에서 `start.command`를 더블클릭하거나 터미널에서 `./start.command`를 실행합니다. 첫 실행에는 인터넷 연결이 필요합니다. 스크립트가 `.venv`에 의존성을 설치하고 앱을 빌드한 뒤 엽니다.
2. 이후에는 Finder에서 `dist/AgentOffice.app`을 직접 열거나 응용 프로그램 폴더로 옮겨 사용합니다. 소스를 업데이트하면 앱을 종료하고 `./build-desktop.command`로 다시 빌드합니다. 옮겨 둔 앱은 새 빌드로 교체합니다.
3. **⌘N**으로 새 방을 만들고 **⌘K**로 검색합니다. 사이드바 하단 화살표를 누르거나 AI 작업 중 창을 닫으면 Dock으로 최소화됩니다. Dock에서 창을 다시 열 수 있습니다.

작업방과 설정은 `~/Library/Application Support/Agent Office/office.sqlite3`에 저장됩니다. 기존 브라우저 버전의 `local` 폴더를 계속 쓰려면 저장소에서 `AGENT_OFFICE_HOME="$PWD/local" .venv/bin/python desktop.py`로 실행하세요. 같은 데이터 폴더는 한 번에 한 프로세스만 열 수 있습니다.

Finder에서 실행할 때는 기본 PATH 외에 `~/.local/bin`, `/opt/homebrew/bin`, `/usr/local/bin` 등도 검색합니다. **AI 관리**에서 로그인을 누르면 터미널이 열립니다. CLI를 별도 경로에 설치했다면 해당 CLI가 인식되는 터미널에서 `.venv/bin/python desktop.py`를 실행할 수 있습니다.

빌드는 사용 중인 Python의 아키텍처를 따릅니다. 이 스크립트는 로컬 사용을 위한 것으로, 배포용 Developer ID 서명과 Apple 공증은 포함하지 않습니다.

### Windows

1. 빌드된 `AgentOffice.exe`를 쓰기 가능한 폴더에 놓고 더블클릭합니다. (Windows x64 + Microsoft Edge WebView2 필요)
2. 소스 코드만 있다면 Python 3.12 x64 환경에서 `start.cmd` 또는 `build-desktop.cmd`를 실행해 EXE를 빌드합니다.
3. **Ctrl+N**으로 새 방을 만들고 **Ctrl+K**로 검색합니다. 사이드바 하단 버튼으로 트레이에 숨기거나, AI 실행 중 창을 닫아 트레이에서 작업을 계속할 수 있습니다.

## 주요 기능 (v2 · 3단 채팅 오케스트레이션)

### 3단 작업실 & 보조 업무 목록
- **왼쪽 사이드바**: `+ 새 방`, 방 검색, 프로젝트 폴더별 작업방 목록, **`전체 업무 목록`**(표 형식 보조 보기), 워크플로, 보관함, 설정, 하단 **`내 AI` 요약**(오늘 호출 수 · 상태)
- **가운데 실시간 채팅 작업실**:
  - 채팅 말풍선(짧은 보고)과 **결과물 카드**(긴 본문·코드 분리, 공백 포함/제외 글자 수, 복사·열기·이전 버전 비교)
  - 5가지 실행 모드:
    - **직접 메모 (0회)**
    - **단일 AI (1회)** — `@Codex`, `@Claude`, `@Gemini` 입력 시 즉시 단일 호출
    - **빠른 협업 (기본, 최대 4회)** — 작성 → 독립 검수 *(반려 시 1회 수정 → 재검수)*
    - **단계별 확인** — 매 단계마다 사용자 확인 후 진행
    - **복합 협업 · 실험 (최대 6회)** — 계획 → 분석 → 작성 → 독립 검수 *(반려 시 1회 수정 → 재검수)*
  - **실행 중 통제 & 중간 개입**: `일시정지`, `실행 취소`(CLI와 하위 프로세스 함께 종료), `다음 단계에 전달`(기본) / `즉시 중단`(자동 재실행 안 함) / `메모만 저장`
  - **`제출용(중요)` 토글 & `민감 자료 보호`**: 방 기본 중요도 + 메시지 단위 제출용 표시, 민감 방에서 새 공급사 첫 전송 시 1회 확인, 식별자 패턴(전화번호·이메일·주민번호·인증키) 자동 가리기
- **오른쪽 패널(접이식)**: 방별 `역할 배정`(팀장/설계·분석/작성·만들기/검토), 실시간 `진행 상황` stepper, `결과물 버전`(열기·직접 수정·이전 버전 비교·이전 버전 복원), 방 속성·기본 지침·외부 LLM 업로드용 `.md` 내보내기

### 무결성 및 안전 규칙
- **2원화 독립 검수 (`writers` vs `evidence_providers`)**: 작성·통합 참여 AI는 사용자가 본문을 직접 수정한 뒤에도 검수자로 선택할 수 없으며, 계획/분석에 참여한 AI가 검수 시 문장 위주 참고 경고를 명시합니다.
- **프로그램 하드 통제**: 턴당 호출 상한 사전 검사, 자동 수정 최대 1회, 오류·한도 초과 시 자동 재시도 0회, 앱 강제 종료 시 중단된 실행을 `unknown`으로 안전 복구.
- **공식 CLI 구독 경로**: `codex` (ChatGPT Plus), `claude` (Claude Pro), `agy` (Google AI Pro / Antigravity CLI). 지원 종료된 구 `gemini` CLI는 자동 실행하지 않고 `agy` 전환 안내를 표시합니다. API 키 저장 및 유료 API 자동 전환을 하지 않습니다.

## 테스트 및 빌드

```sh
# 테스트는 임시 DB와 모의 응답을 사용합니다. Python과 Node.js가 필요합니다.
python -m unittest discover -s tests -v
python phase4_qa/test_handoff.py
node --check web/app.js
node tests/test_export_sanitize.cjs
node tests/test_ui_logic.cjs
node phase4_qa/check_export.cjs

# Windows 실행 파일(AgentOffice.exe) 빌드
build-desktop.cmd

# macOS 앱(dist/AgentOffice.app) 빌드
./build-desktop.command
```
