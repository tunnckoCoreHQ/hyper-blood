# A child serves, and its parent starts it again

A trap ends the whole process, and no code in Blood can catch it. So `serve` of the command line, and an app that calls `hyper.supervise`, run the server in a child process, and the parent starts a new one after a trap.

## What was decided

One child is the default, because it behaves like one server: a layer that keeps its data in memory still works. The parent serves nothing and runs no code of the app, so a request cannot make it trap.

- `hyper.cli.run` always supervises, and `--children 0` turns it off. In code it is a call, because `main` decides what may run in the parent too.
- `supervise` returns the options in a child and `None` in the parent. A function that takes the app as a closure was the first design, but Blood refuses to build layers inside a closure.
- More than one child is a choice of the app. It then needs a store that all children share, and the start refuses the plugins that would count or remember wrongly.
- A server with events or WebSockets has one child, because a hub is in the memory of one process.
- Of several children, the first one starts alone until the port is open. So a start that fails gives its reason once.
- The parent restarts after every end but exit code 0. Before the port was open once, only a trap gets another try, and only three times. So a port in use or a wrong certificate ends the program.

## What was left out

Blood may get its own way, so the supervisor is one file, [[pkg/hyper/supervisor.blood]], and the server knows of it only through `Serve.child`.

- **A trap that ends only its request.** The runtime can stop a trap inside, but what `defer` would free stays, and a lock stays locked. [Issue 960 of Blood](https://github.com/anomalyco/blood/issues/960) has the measurements.
- **One socket for all children.** The parent would hold it, and connections would wait during a restart. Blood closes each socket when a program starts, and passing one on needs the C library. [Issue 3767](https://github.com/anomalyco/blood/issues/3767) asks for it. Until then each child opens the port, with `SO_REUSEPORT` when there are several.
- **systemd or a container alone.** Both start a server again, but only when somebody sets them up, and they wait longer.
- **An end for an operation that takes too long.** See [[overview#The core#No deadline for an operation]].

## How a child knows that it is alone

The parent holds the standard input of each child open and writes nothing to it. When the parent ends in any way, the kernel closes that pipe.

The child looks every 100 ms, and then stops like after a signal. A signal of the parent alone would not cover `kill -9`.
