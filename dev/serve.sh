#!/bin/bash
# starts the test server with a fresh shelf: serve.sh <port> [files...]
# DEUS=-Ddeus.quick=true gives it a voice that takes no time and makes no sound
port=$1; shift
pkill -f "DevServer web /tmp/dev-$port" 2>/dev/null; sleep .3
rm -rf /tmp/dev-$port; mkdir -p /tmp/dev-$port
cd "$(dirname "$0")/.."
(env -u JAVA_TOOL_OPTIONS -u _JAVA_OPTIONS java -cp out/dev:out/engine/classes -Donnxruntime.native.path=out/engine-linux/lib $DEUS DevServer web /tmp/dev-$port $port > /tmp/dev-$port.log 2>&1 &)
for i in $(seq 30); do curl -s -o /dev/null http://127.0.0.1:$port/app/index.html && break; sleep .2; done
for f in "$@"; do curl -s -G "http://127.0.0.1:$port/dev/add" --data-urlencode "path=$f" >/dev/null; done
echo "serving on $port with $# books"
