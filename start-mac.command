#!/bin/bash
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js가 설치되어 있지 않습니다. https://nodejs.org 에서 LTS 버전을 설치한 뒤 다시 실행하세요."
  read -n 1
  exit 1
fi
# 이미 켜져 있으면(자동 시작 등) 브라우저만 열고 끝
if curl -s -o /dev/null -m 2 http://localhost:8787/; then
  open "http://localhost:8787"
  exit 0
fi
(sleep 1; open "http://localhost:8787") &
node server.js
