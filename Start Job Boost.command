#!/bin/zsh
cd "${0:A:h}"
if ! command -v node >/dev/null 2>&1; then
  print 'Установите Node.js 22 или новее: https://nodejs.org/'
  read 'reply?Нажмите Enter…'
  exit 1
fi
if [ ! -d node_modules ]; then
  npm ci || exit 1
fi
(sleep 2; open http://127.0.0.1:4317) &
npm start
