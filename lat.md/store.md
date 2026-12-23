# Store

One service holds what plugins keep between requests. It is in [[pkg/hyper/store/store.blood]], and each layer passes the same tests in [[pkg/hyper/store/store_tests.blood]].

## Why these operations

A plugin that reads and then writes loses updates when two requests run at the same time. So the store has `add`, `swap` and `incr`, which each layer does in one step, and no plugin needs a lock of its own.

The error has one type. A plugin has one decision to make, open or closed, and the reason does not change it.

## The memory layer

[[pkg/hyper/store/memory.blood]] is `pkg/cache` behind a lock. Its keys carry a hash with a random key, because the maps of Blood have no seed and a caller could pick keys that collide.

It is bounded, so it drops entries when it is full. An entry that guards something can go that way, and the user page says so.
