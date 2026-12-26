#!/usr/bin/env bash
# Checks the supervisor with real processes, because a test of Blood cannot start itself again.
#
#   nix develop -c bash bench/crash/check.sh
set -uo pipefail
cd "$(dirname "$0")/../.."

out=$(mktemp -d)
app="$out/crash"
# A supervisor starts its children as "$out/./crash".
ones="^$out/(\./)?crash"
trap 'pkill -9 -f "$ones " ; rm -rf "$out"' EXIT
blood build --dev bench_crash.main -o "$app" || exit 1

port=${PORT:-19700}
failed=0
get() { curl -s -m 10 -o /dev/null -w '%{http_code}' "http://127.0.0.1:$port$1"; }
is() { if [ "$2" = "$3" ]; then echo "ok    $1"; else echo "FAIL  $1: $2, not $3"; failed=1; fi; }
running() { pgrep -fc "$ones .* $port" || true; }
# Starts the app on a new port with the arguments after the port, and waits until it answers.
start() {
  port=$((port + 1))
  "$app" supervise "$port" "$@" 2> "$out/log" &
  parent=$!
  comes_up
}
comes_up() { for _ in $(seq 100); do [ "$(get /ok)" = 200 ] && return; sleep 0.05; done; }
gone() { for _ in $(seq 60); do [ "$(running)" = 0 ] && break; sleep 0.05; done; running; }

start 1
is "a trap closes the connection" "$(get '/trap/index?at=9')" 000
comes_up
is "the server is back after a trap" "$(get /ok)" 200
is "the log names the exit code" "$(grep -c 'hyper: child 0 ended .*exit code 101' "$out/log")" 1
is "a recursion without an end closes the connection" "$(get '/trap/deep?levels=100000000')" 000
comes_up
is "the server is back after signal 11" "$(get /ok)" 200
get '/slow?ms=1000' > "$out/slow" &
slow=$!
sleep 0.3
kill -TERM "$parent"
wait "$slow"
is "a stop finishes the open request" "$(cat "$out/slow")" 200
wait "$parent"
is "a stop ends with 0" $? 0
is "a stop leaves no child" "$(gone)" 0

start 1
is "a program that a child starts is no child" "$(curl -s -m 10 "http://127.0.0.1:$port/tool")" alone
kill "$parent"
wait "$parent"

start 2
# The second child starts when the first one is up.
for _ in $(seq 60); do [ "$(running)" = 3 ] && break; sleep 0.05; done
is "there are two children" "$(running)" 3
kill -9 "$parent"
wait "$parent" 2> /dev/null
is "no child outlives a parent that was killed" "$(gone)" 0

start 1
get '/slow?ms=30000' > /dev/null &
sleep 0.3
kill -INT "$parent"
sleep 0.3
kill -INT "$parent"
wait "$parent"
is "the second signal does not wait" $? 0
is "the second signal leaves no child" "$(gone)" 0

start 1
"$app" supervise "$port" 1 2> /dev/null
is "a port in use ends the start" $? 1
kill "$parent"
wait "$parent"

port=$((port + 1))
timeout 10 "$app" supervise "$port" 1 missing.pem missing.key 2> "$out/log"
is "a certificate that is missing ends the start" $? 1
is "a start that failed is not repeated" "$(grep -c 'starts again' "$out/log")" 0
is "a start that failed leaves no child" "$(gone)" 0

for way in serve run alone; do
  port=$((port + 1))
  "$app" beside "$port" "$way" 2> "$out/log" &
  parent=$!
  comes_up
  get '/slow?ms=1000' > "$out/slow" &
  slow=$!
  sleep 0.3
  kill -TERM "$parent"
  wait "$slow"
  is "a stop finishes the open request of '$way' with a task beside it" "$(cat "$out/slow")" 200
  wait "$parent"
  is "a stop of '$way' ends with 0" $? 0
done

exit $failed
