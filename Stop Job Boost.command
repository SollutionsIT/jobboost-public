#!/bin/zsh
cd "${0:A:h}"
node scripts/stop.js
result=$?
if [ "$result" -ne 0 ]; then
  read 'reply?Не удалось завершить остановку. Нажмите Enter…'
fi
exit "$result"
