---
title: "From 40 Million Readings to Instant Charts: Making a Dashboard Fast"
description: "A dashboard over a table that only ever grows is fast only if it stops reading that table. What changed when I started answering from small summaries instead of raw rows, with the queries and worker code behind it."
publishDate: 2026-12-23
category: Web Engineering
tags:
  - MySQL
  - Performance
  - Next.js
  - Data Engineering
draft: false
---

PVDashboard is the web front end for a solar panel test bed. A few dozen panels are swept through their current and
voltage curves around the clock, and every reading lands in one MySQL table. After a couple of years that table held
about 40 million rows and was still growing every few seconds.

The dashboard had started to feel it. Pages took long enough to notice, and the all-time totals card never really came
back. Almost every view now answers in tens of milliseconds. This post is about how it got there, including the parts
that went wrong on the way.

![The overview page: energy trend, live panel stats and surface plots of power, current and voltage over time](img/pvd-overview.jpg)

## The cheap fixes first

The first round was ordinary query hygiene. The worst offenders were date filters written as functions of the column:

```sql
-- before: the function hides ts from the index, so every row gets read
WHERE YEAR(ts) = YEAR(NOW()) AND MONTH(ts) = MONTH(NOW())

-- after: a plain range on the bare column
WHERE ts >= DATE_SUB(CURDATE(), INTERVAL DAYOFMONTH(CURDATE()) - 1 DAY)
  AND ts <  CURDATE() + INTERVAL 1 DAY
```

I also bounded every scan to a window and stopped selecting columns nobody used. Together that made the dashboard roughly
ten times faster, which felt like the end of the problem.[^range]

It was not, because every query still scaled with the size of the table. The dashboard got a little slower each month,
and a constant-factor speedup cannot keep up with something that grows without limit.

## Answer from summaries

Almost nothing on the dashboard needs an individual reading. It shows hourly averages, daily totals and one summary per
measurement cycle. So a background worker keeps small summary tables next to the raw one, and the web app reads only
those.

| Table | Rows |
| --- | --- |
| Raw readings | ~40 million |
| Per-cycle summaries | ~390 thousand |
| Hourly rollup | ~67 thousand |

That is two to three orders of magnitude less data, and it fits in memory. The hourly rollup is a `GROUP BY` over a time
window, written with an upsert so the worker can run it over the same hour as many times as it likes[^upsert]:

```python
cur.execute("""SELECT PANEL_NAME, DATE_FORMAT(ts,'%Y-%m-%d %H:00:00') AS bucket,
        AVG(Volts), AVG(Amps), COUNT(*),
        AVG(GREATEST(COALESCE(Watts,0),0)), MAX(GREATEST(COALESCE(Watts,0),0)),
        MAX(Volts), MAX(Amps)
    FROM PVD WHERE ts >= %s AND ts < %s AND PANEL_NAME IS NOT NULL
    GROUP BY PANEL_NAME, bucket""", (start, end))

cur.executemany("""INSERT INTO PVD_HOURLY
        (PANEL_NAME, bucket, avg_v, avg_a, samples, avg_w, max_w, max_v, max_a)
    VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)
    ON DUPLICATE KEY UPDATE avg_v=VALUES(avg_v), avg_a=VALUES(avg_a), samples=VALUES(samples),
        avg_w=VALUES(avg_w), max_w=VALUES(max_w), max_v=VALUES(max_v), max_a=VALUES(max_a)""",
    cur.fetchall())
```

The question that matters most is the "totals" card: energy per panel over all time. On the raw table it scans tens of
millions of rows and effectively never finishes. On the rollup it comes back in about 50 ms.

## Summaries have to be trustworthy

A summary table is only useful if people can rely on it, so most of the worker is about correctness rather than speed.

**Rebuilding is safe.** The primary key is `(PANEL_NAME, bucket)` and every write is an upsert, as above. Recomputing an
hour twice gives the same row, so retries and restarts never double count.

**Unfinished history says so.** The worker records how far it has processed in a small state table. When a request
arrives, the app checks that frontier first and refuses to answer from half a rollup:

```ts
export const requireRollups = async (): Promise<void> => {
	const host = await getHost();
	const rows = await controlQuery<{ next_bucket: string | null }[]>(
		"SELECT next_bucket FROM dashboard_rollup_state WHERE host_name=?",
		[host],
	);

	if (!rows[0]?.next_bucket)
		throw new Error("Historical data is being prepared. Try again shortly.");
};
```

The route turns that into a 503 with a plain message, and the page shows "being prepared" instead of a chart. A gap is
never drawn as zero, because a zero looks like a real measurement and a message does not.

**It cannot hurt the database.** Backfilling years of history has to coexist with people using the dashboard. Each pass
covers one day of data, runs under a per-statement time limit, and only one worker may run at all[^lock][^hints]:

```python
cur.execute("SELECT GET_LOCK('pvdashboard_maintenance', 0)")
if cur.fetchone()[0] != 1:
    return False          # another worker is already running

cur.execute("SET SESSION MAX_EXECUTION_TIME=30000")
end = min(start + timedelta(hours=chunk_hours), data_end, current_hour)
write_hourly(data_db, start, end)
save_frontier(host, end)  # only after the chunk is committed
```

If a host goes down mid-run, the worker backs off for five minutes and tries again. The frontier only moves after a chunk
is committed, so a crash leaves nothing half-written.

## Summarise the thing you will be asked about

The most useful summary was one row per measurement cycle (an I-V sweep), holding what people actually ask about: peak
power, open-circuit voltage, short-circuit current, fill factor.[^iv][^cells] Readings inside a sweep arrive a few hundredths of a
second apart, so a sweep is found by looking for time gaps and for the voltage falling back to the start:

```python
new = (name != panel or last is None
       or (ts - last[0]).total_seconds() > SWEEP_GAP_SECONDS
       or volts < last[1] - max(1.0, 0.25 * max(p[1] for p in points)))
```

Each sweep is reduced to a single row with `voc`, `isc`, `pmax`, `vmp`, `imp` and the fill factor, and a sweep with fewer
than eight samples is thrown away.

Building this table also exposed a bug I had been carrying for a long time. Energy was computed by integrating power
between consecutive raw readings. A sweep starts near short circuit, where power is close to zero, and the readings
inside it are milliseconds apart, so almost none of the real output got counted. The totals looked believable and were
far too low.

The fix is to take each sweep's peak power and hold it until the next sweep starts, with a cap so a long outage is not
credited with output it never produced[^window]:

```sql
SELECT PANEL_NAME, DATE_FORMAT(started_at, '%Y-%m-%d %H:00:00') AS bucket,
       SUM(pmax * LEAST(COALESCE(gap, 0), 300) / 3600) AS wh
FROM (SELECT PANEL_NAME, started_at, IF(noise = 0, pmax, 0) AS pmax,
             TIMESTAMPDIFF(SECOND, started_at,
                 LEAD(started_at) OVER (PARTITION BY PANEL_NAME ORDER BY started_at)) AS gap
      FROM PVD_SWEEPS) s
GROUP BY PANEL_NAME, bucket
```

That one change is why this kind of derived data is worth storing. If you keep only raw measurements, the meaning of them
gets recomputed inside every query, and a mistake in that meaning is made everywhere at once without anyone noticing.

One more rule came out of this: bad sweeps are flagged, not deleted. A sweep with an impossible fill factor, or a voltage
far from the panel's usual, gets `noise = 1`, and a view called `PVD_SWEEPS_CLEAN` hides those rows from the charts. The
raw readings and the sweeps stay untouched, so if a threshold turns out to be wrong the flag is recomputed and nothing is
lost.

With sweeps and hourly energy in place, the analytics page became cheap to build. Everything on it is read from the
summary tables, and the raw table is never touched:

![Analytics page summary: energy, availability, data coverage and underperformer count, all computed from the summaries](img/pvd-analytics.jpg)

## Keep the application from undoing the work

The app side is short, but it can still waste all of this if it is careless. A year of hourly points is far more than a
chart can draw, so the query itself reduces the series to a bounded number of points before it leaves the database:

```sql
WITH hours AS (
    SELECT bucket, SUM(wh) AS wh, SUM(avg_v * samples) AS sum_v, SUM(samples) AS samples
    FROM PVD_HOURLY WHERE PANEL_NAME IN (?) GROUP BY bucket),
numbered AS (
    SELECT *, ROW_NUMBER() OVER (ORDER BY bucket) AS rn, COUNT(*) OVER () AS n FROM hours)
SELECT MIN(bucket) AS ts, SUM(wh) AS watts, SUM(sum_v) / NULLIF(SUM(samples), 0) AS volts
FROM numbered
GROUP BY FLOOR((rn - 1) / GREATEST(1, CEIL(n / 2000)))
ORDER BY ts
```

Results are then cached for a few seconds, and identical requests that arrive together share one query instead of each
running their own:

```ts
const cached = memory.get(fullKey);
if (cached && Date.now() < cached.expiresAt) return cached.data;
if (inflight.has(fullKey)) return inflight.get(fullKey);

const task = fetcher()
	.then(data => { memory.set(fullKey, { data, expiresAt: Date.now() + ttlMs }); return data; })
	.finally(() => inflight.delete(fullKey));
inflight.set(fullKey, task);
return task;
```

The data route also sends a `Server-Timing` header with how long the handler took. It costs one line and puts the number
in the browser's network tab, so a view that regresses shows up immediately.[^timing]

## What I would tell myself at the start

1. If a table only grows, plan its summary tables on day one. Retrofitting them means a long backfill.
2. Make "not ready yet" an answer the system can give. It removes a whole class of confusing bugs.
3. Store the quantities users ask about, in addition to the raw measurements, and flag bad data instead of deleting it.
4. Test on the real data. A query that is fine on a small copy can be hopeless on the real table.
5. Put a timing number on every response, so slowness is something you can see.

## Related

- [The PV Reliability Dashboard](https://pvd.iiscwater.org)
- [Other full-stack and mobile projects](../../projects/#full-stack-mobile)
- [Bringing an x86_64 kernel online](../mesh-x86-kernel-bringup/)

[^range]: "Range Optimization", *MySQL 8.4 Reference Manual*. <https://dev.mysql.com/doc/refman/8.4/en/range-optimization.html>
[^upsert]: "INSERT ... ON DUPLICATE KEY UPDATE Statement", *MySQL 8.4 Reference Manual*. <https://dev.mysql.com/doc/refman/8.4/en/insert-on-duplicate.html>
[^lock]: "Locking Functions", *MySQL 8.4 Reference Manual*. <https://dev.mysql.com/doc/refman/8.4/en/locking-functions.html>
[^hints]: "Optimizer Hints", *MySQL 8.4 Reference Manual*. <https://dev.mysql.com/doc/refman/8.4/en/optimizer-hints.html>
[^iv]: "Current–voltage characteristic", *Wikipedia*. <https://en.wikipedia.org/wiki/Current%E2%80%93voltage_characteristic>
[^cells]: "Theory of solar cells", *Wikipedia*. <https://en.wikipedia.org/wiki/Theory_of_solar_cells>
[^window]: "Window Functions", *MySQL 8.4 Reference Manual*. <https://dev.mysql.com/doc/refman/8.4/en/window-functions.html>
[^timing]: "Server-Timing header", *MDN Web Docs*. <https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Server-Timing>
