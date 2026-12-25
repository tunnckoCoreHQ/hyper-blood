---
description: Jobs that run at a time, in one of many processes
---

# Cron

`hyper_cron` is [a package of its own](install.md#the-packages-beside-it) that runs jobs beside the server. With a shared [store](store.md), each tick runs in one process, also when ten processes have the same jobs.

A layer of `hyper_cron.Jobs` says what the jobs are and what they do:

```rust
layer MyJobs: hyper_cron.Jobs needs { Db, Mail } {
    fn list() -> Vec<hyper_cron.Job> {
        [
            hyper_cron.Job { name: "report", schedule: "0 9 * * MON-FRI", zone: "Europe/Sofia" }
            hyper_cron.Job { name: "clean", schedule: "@every 10m", max_run: "5m" }
        ]
    }
    fn run(name: str) fails { hyper_cron.Failed } {
        match name {
            "report" => Mail.send_report(),
            _ => Db.clean(),
        }
    }
}
```

A service that a job needs must be a `shareable service`, because jobs run on several threads.

`hyper_cron.run` waits for the ticks, in a task beside the server:

```rust
provide { std.sys.Host, std.Log.Null, std.tasks.PoolTasks, hyper_sqlite.Store("app.db"), DbLive, MailLive, MyJobs, BooksInMemory, Books.App } {
    let plans = hyper_cron.plans(hyper_cron.Jobs.list())?
    hyper.stoppable() {
        scope {
            let jobs = fork { hyper_cron.run(plans) }
            defer std.tasks.Task.cancel(move jobs)
            hyper.serve(8080)?
        }
    }?
}
```

`hyper.stoppable` lets a [signal to stop](server.md#a-task-beside-the-server) reach the server. Without it, the signal ends the process at once, in the middle of a request.

A wrong job stops the start with `hyper.BadConfig`: a schedule that does not parse, a date that never comes, an unknown time zone, or a name that is taken.

With [`hyper.supervise`](server.md#when-an-operation-traps), start the jobs after it, so that they run in a child and not in the parent too. When the children share no store, start them only where `options.child.index` is 0.

## Schedules

| Schedule | When |
| --- | --- |
| `*/15 * * * *` | Minute, hour, day of the month, month, weekday. Names such as `MON` and `JAN` work |
| `@hourly`, `@daily`, `@weekly`, `@monthly`, `@yearly` | At the start of each |
| `@every 30s` | Also `500ms`, `5m`, `1h` and `1d`. The ticks count from 1970, so all processes have the same ones |

`zone` is the time zone of the schedule, `UTC` when you leave it out. The zones come from `/usr/share/zoneinfo`. Give `plans` another folder when they are elsewhere, such as `hyper_cron.plans(jobs, "/etc/zoneinfo")` on NixOS.

When the clock skips an hour, a job at a time in that hour runs right after it. When an hour comes twice, the job runs once. A job that repeats, such as `*/30 * * * *`, keeps its pace.

## Runs

- **No overlap.** While a run of a job goes on, in any process, the next ticks of that job are left out.
- **One process.** The first process that takes a tick runs it. This needs a store that all of them share: SQLite on one machine, or Redis.
- **A process that dies.** Its job counts as running for `max_run` (1 hour), and then the next tick runs. Set it longer than the slowest run, or two runs can overlap.
- **A failure** goes to the log with its reason, and the next tick runs as usual.
- **A late tick.** A tick that starts more than 10 minutes late, for example after the machine slept, is left out.
- **By hand.** `hyper_cron.trigger(plan)` runs a job now, unless it runs already, and says how it ended.

When the store is down, no job runs, and the log says so. A job that is left out can run at the next tick, and one that ran in every process cannot be taken back.

## Limits

The program waits for a job that still runs when the task is cancelled. There are no schedules with seconds in the five fields: use `@every`.
