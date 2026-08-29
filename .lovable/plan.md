# Fix database timeouts caused by heavy trade image payloads

## What's actually wrong

The slowest query in the database, by a wide margin, is the full trade fetch:

```
SELECT * FROM trades WHERE user_id = $1
```

3,521 calls, 452 seconds total, worst case 7.8 seconds — right at the 8-second
cutoff that produces the "canceling statement due to statement timeout" errors.

The reason isn't a missing index (there is one on `user_id`, and there are only
154 trade rows). It's payload size: chart screenshots are stored inline as
base64 text directly on the trade row. 154 trades currently carry **25 MB** of
image data, and every single load of the journal, dashboard, calendar and
discipline pages pulls all of it down again.

## The fix

1. **Stop fetching images in the list query.** Change the cloud pull to select
   every trade column *except* `chart_image` / `chart_images`, so a normal page
   load transfers kilobytes instead of megabytes. Track which trades have
   images with a lightweight boolean derived in the same query.

2. **Load images on demand.** When a trade's charts are actually shown (trade
   details modal, chart viewer, share card), fetch that one trade's image
   columns by id and cache the result in memory for the session.

3. **Keep writes lean.** The upsert path already avoids overwriting images when
   a trade has none; extend it so image columns are only sent when the images
   for that trade actually changed.

4. **Move new uploads to file storage (follow-up in the same change).** New
   screenshots go to the existing private `avatars`-style bucket as real files,
   and the trade row stores only the object path. Existing base64 rows keep
   working through the on-demand loader, so nothing breaks for current data.

## Technical notes

- `src/lib/cloudSync.ts`: `pullAll` / realtime refetch switch from
  `select("*")` to an explicit column list; add `fetchTradeImages(id)`.
- `src/lib/trade-cache.ts` already strips inline images from localStorage under
  quota pressure and re-attaches from memory — the on-demand loader plugs into
  that same memory map.
- Consumers that read `chartImages` directly (`TradeDetailsModal`,
  `ChartModal`, `ShareableTradeCard`, `TradesTable` thumbnail indicator) call
  the loader instead of assuming images are present.
- No schema migration is required for steps 1-3.

## Risk

Touching the sync layer affects every screen that reads trades, so this needs
verification of logging, editing, deleting, copy-trading and chart viewing
after the change. That's why it's a separate reviewed change rather than a
quick patch.
