#!/usr/bin/env bash
set -euo pipefail

export SHOP_BASE_URL=$BASE_URL SHOP_BEARER=s3cret
shop() { bash shop.sh "$@"; }
same() { [ "$1" = "$2" ] || { printf 'got  %s\nwant %s\n' "$1" "$2" >&2; exit 1; }; }
fails() { # fails <code> <command>
  local code=$1 out status=0
  shift
  out=$("$@" 2>&1 > /dev/null) || status=$?
  same "$status" 22
  same "$(jq -r .code <<< "$out")" "$code"
}
refuses() {
  local status=0
  "$@" 2> /dev/null || status=$?
  same "$status" 2
}
most=18446744073709551615

lamp=$(shop items_get $most)
same "${lamp%%,*}" "{\"id\":$most"
fails item_missing shop items_get 0
fails shop_closed shop items_get 1
same "$(shop items_list acme)" '["0","-","","acme","-"]'
same "$(shop items_list acme --limit 5 --size small --tags 'a&b' --tags 'c d' --sid s1)" '["5","small","a&b+c d","acme","s1"]'
fails validation_failed shop items_list acme --limit 500
same "$(shop items_labels)" '["","",""]'
same "$(shop items_labels --labels 'a b' --ranks 7 --tags x,y)" '["a b","7","x,y"]'
same "$(shop items_labels --labels a --ranks 1 --tags x --labels 'b&c' --ranks 2 --tags y --labels d=e --ranks 3 --tags z)" '["a|b&c|d=e","1|2|3","x|y|z"]'
for item in a,b '' ' '; do refuses shop items_labels --labels ok --labels "$item"; done

same "$(shop items_search 'é+ä&=')" '{"q":"é+ä&=","limit":20,"after":null,"exact":null,"sizes":[]}'
same "$(shop items_search 5 --limit 7 --after $most --exact true --sizes small --sizes extra-large)" "{\"q\":\"5\",\"limit\":7,\"after\":$most,\"exact\":true,\"sizes\":[\"small\",\"extra-large\"]}"

same "$(shop items_add "$lamp")" "$lamp"
same "$(shop items_add @- <<< "$lamp")" "$lamp"
fails name_taken shop items_add "${lamp/Lamp é/taken}"
fails validation_failed shop items_add "${lamp/Lamp é/}"
same "$(shop items_rename 7 '"new"')" '7 is new'
fails item_missing shop items_rename 0 '"new"'
same "$(shop items_delete 7)" ''
fails item_missing shop items_delete 0
same "$(shop items_count small) $(shop items_count extra-large)" "1 $most"
same "$(shop items_events '[{"Moved":{"from":"a","to":"b"}},"Deleted","Deleted"]')" '{"a>b":1,"deleted":2}'
same "$(shop items_nickname ada) $(shop items_nickname nobody)" '"little ada" null'
same "$(shop items_echo '{"a":[1.5]}')" '{"a":[1.5]}'

same "$(shop files_read 'a b/ü.txt')" 'file a b/ü.txt'
for path in .. a/../b ''; do refuses shop files_read "$path"; done
printf '\0\377\n' > raw
shop files_upload @raw | cmp - raw
same "$(shop files_export)" 'id,name'
same "$(shop files_moved)" ''
same "$(shop access_login 'ada&co' 'p w')" 'ada&co:p w:false'
same "$(shop access_login ada x --remember true)" 'ada:x:true'
same "$(shop access_old) $(shop health_health)" 'old ok'
refuses shop access_hidden
refuses shop items_get
refuses shop items_list acme --nope 1

unset SHOP_BEARER
same "$(SHOP_BEARER=s3cret shop access_me)" '{"name":"ada","scheme":"bearer"}'
same "$(SHOP_BASIC=ada:päss shop access_me)" '{"name":"ada","scheme":"basic"}'
same "$(SHOP_API_KEY=s3cret shop access_me)" '{"name":"ada","scheme":"api_key"}'
same "$(SHOP_COOKIES='session=s3cret' shop access_me)" '{"name":"ada","scheme":"cookie"}'
fails unauthorized shop access_me
SHOP_API_KEY=s3cret fails forbidden shop items_add "$lamp"
status=0
SHOP_TIMEOUT=0.2 shop access_slow 2> /dev/null || status=$?
same "$status" 28
shop help | grep -q 'fails with item_missing: There is no item with this id.'
echo 'curl: every operation and every failure'
