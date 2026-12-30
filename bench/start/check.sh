#!/usr/bin/env bash
# Checks what a user reads when a program does not start, with real programs, because a test of Blood does not see what leaves `main`.
#
#   nix develop -c bash bench/start/check.sh
set -uo pipefail
cd "$(dirname "$0")/../.."

out=$(mktemp -d)
app="$out/start"
trap 'pkill -f "^$out/(\./)?start "; rm -rf "$out"' EXIT
blood build --dev bench_start.main -o "$app" || exit 1

# A port that is taken for the whole run, and free ones above it.
taken=${PORT:-19800}
"$app" port "$taken" 2> /dev/null &
for _ in $(seq 100); do curl -s -m 1 -o /dev/null "http://127.0.0.1:$taken/list" && break; sleep 0.05; done

failed=0
ways=()
jobs=()
# The way to start, its port, and the first line that the user reads. With `--` the arguments of the command line follow.
starts() {
  local way=$1 port=$2 name=${#ways[@]}
  ways+=("$way")
  printf '%s\n' "$3" > "$out/$name.want"
  shift 3
  (
    SESSION_KEY=hunter2-hunter2 PORT=many timeout 20 "$app" "$way" "${@:-$port}" > "$out/$name.log" 2>&1
    echo $? > "$out/$name.code"
  ) &
  jobs+=($!)
}

free=$((taken + 1))
in_use="error: 127.0.0.1:$taken: Address already in use. Stop the other server, or take another port."
order='error: hyper.ip_filter needs the address of the caller: add SocketPeers of the package hyper_peers, or behind a proxy hyper.TrustedProxies or hyper.TrustedHeader'
hidden='the text (not shown, because it can hold a secret)'
# shellcheck disable=SC2016
{
  starts config $free 'error: compress: `gzip_level` is 77, and takes 1 to 9'
  starts setting $free 'error: cache: typo_typo: `soon` in `cache` is not a time such as `60s`'
  starts key $free 'error: api_key: ci: an API key has at least 32 bytes; make one with hyper.api_key.issue'
  starts password $free 'error: basic: boss: a password has at least 12 bytes'
  starts origin $free "error: cors: $hidden in \`origins\` is not an origin: write it as \`https://app.example.com\`, without a path"
  starts jose $free 'error: jose: The key is not usable: key 1 of 1: the key names no alg, so say which one it is for.'
  starts keys $free "error: jose: The key is not usable: $hidden in \`url\` is not an https address."
  starts memory $free 'error: store: `max_bytes` is 0, and takes 1 or more'
  starts sqlite $free 'error: store: `/dev/null/shop.db`: sqlite: i/o error'
  starts redis-url $free 'error: store: redis: `url` is not valid: write it as `redis://user:password@host:6379/0`, and a `/`, `?`, `#` or `@` in the password as `%2F`, `%3F`, `%23` or `%40`'
  starts redis-down $free 'error: store: redis: Error.Io { 0: 127.0.0.1:1: Connection refused }'
  starts cron $free 'error: cron: the job `mail`: `often` in `schedule` is not a schedule (CronError { kind: CronErrorKind.WrongFieldCount, field: CronField.Expression, at: 5 })'
  starts env $free 'error: the environment does not fit the configuration'
  starts routes $free 'error: two operations answer GET /list: change the path of one'
  starts order $free "$order"
  starts port "$taken" "$in_use"
  starts run "$taken" "$in_use"
  starts live "$taken" "$in_use"
  starts unix $free 'error: /dev/null/shop.sock: Not a directory'
  starts no-tls $free 'error: `cert` and `key` need `hyper.run_tls`, and a layer for TLS in `provide`'
  starts no-cert $free 'error: `hyper.run_tls` needs `cert` and `key`, and `hyper.run` serves without them'
  starts pem $free "error: $hidden in \`key\` is not a file that can be read: No such file or directory"
  starts cert $free 'error: `flake.nix` in `cert` and `flake.nix` in `key`: ServerConfigError.BadPem'
  starts supervise "$taken" "$in_use"
  # Three children, and the reason comes from the first one only.
  starts supervise-config $((free + 1)) 'error: compress: `gzip_level` is 77, and takes 1 to 9'
  starts supervise-order $((free + 2)) "$order"
  # The command line prints the address before it listens.
  starts serve "$taken" "$in_use" --port "$taken"
  starts serve "$taken" "$in_use" --port "$taken" --children 0
}
wait "${jobs[@]}"

for i in "${!ways[@]}"; do
  said=$(grep '^error: ' "$out/$i.log")
  if [ "$said" != "$(cat "$out/$i.want")" ]; then echo "FAIL  ${ways[$i]}: $said"; failed=1
  elif [ "$(cat "$out/$i.code")" != 1 ]; then echo "FAIL  ${ways[$i]}: exit code $(cat "$out/$i.code")"; failed=1
  elif grep -q hunter2 "$out/$i.log"; then echo "FAIL  ${ways[$i]}: the secret is in the output"; failed=1
  else echo "ok    ${ways[$i]}"; fi
done
exit $failed
