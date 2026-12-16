#!/bin/bash
set -eu
cd "$(dirname "$0")"
if [[ ! -x dist/AgentOffice.app/Contents/MacOS/AgentOffice ]]; then
    ./build-desktop.command
fi
options=(--env "PATH=$PATH")
if [[ -n "${AGENT_OFFICE_HOME:-}" ]]; then
    options+=(--env "AGENT_OFFICE_HOME=$AGENT_OFFICE_HOME")
fi
open "${options[@]}" dist/AgentOffice.app
