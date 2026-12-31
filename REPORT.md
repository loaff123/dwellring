# Complete-play opportunities on a repeating screen

[Loop properties](https://docs.broadsign.com/broadsign-ayuda/loop-properties.html), [plays per loop](https://docs.broadsign.com/broadsign-direct/tob-frequency-goal.html) and [loop policies](https://docs.broadsign.com/broadsign-control/latest/en/loop-policies.html) motivate the fixed-slot model. The last discusses six ten-second slots and a minute of dwell. A test gives those slots to three messages twice each. All 90 orders have full normal coverage and 50 seconds of minimum coverage after one blank.

[Digital place-based measurement standards](https://oaaa.org/wp-content/uploads/2022/09/Rebranded-Digital-Place-Based-OOh-Standards.pdf) distinguish presence, notice and time. This planner tests only the time needed for a complete play. Even the loss model is a design assumption. No actual venue data, ads or commercial scheduler outputs were used.

## Timing

Let T be loop duration. Arrival phase is continuous and uniform on [0,T). A play of length d starting at s accepts arrivals between s − w and s modulo T, where w = max(0, dwell − d). At exact equality a single instant has zero measure. Where w exceeds a full loop, coverage saturates. For each message sort starts on the circle. A gap g to its next start contributes min(g,w). These arcs partition arrivals by the next start, so their clipped lengths add without double counting.

Removing a play merges adjacent gaps a,b. Subtract min(a,w) + min(b,w) − min(a+b,w) from coverage. Removing the last play gives zero. Short plays leave unused time. A blank persists at a single position across cycles. Other starts stay fixed. Different messages may attain their worst values under different blanks.

## Decision and search

1. Maximise the minimum per-message coverage. Under protection take the minimum over all single blanks too.
2. Maximise weighted total **before any blank** subject to that floor. The sum can exceed T because messages can reach the same arrival.
3. Under protection, minimise the maximum weighted loss at that floor and total. Only one message loses a play, so the worst aggregate loss is the maximum individual weighted loss. Without protection this component is disabled and reported as zero in JSON.

In core.mjs each message receives a subset of free positions plus its locked positions. A separate small dynamic program orders messages to minimise the number of unpruned transitions. Given F free slots, after assigning u, there are at most C(F,u) masks and C(F−u,k) choices for the next k plays. Preflight rejects estimates above 9 million transitions per full pass, 155,000 nonterminal states or 300,000 candidate subsets summed over messages. The estimates count complete choices, excluding subset generation overhead. Complexity remains exponential.

The first pass uses max of minimums. The second fixes the resulting floor, maximises the sum and breaks ties by smaller maximum loss. The third fixes both bounds and recounts by sum alone. Keeping just locally best bottlenecks would undercount orders when a previous message already sets the global limit. Each complete assignment corresponds to one labelled order. Walk optimal transitions to collect possible owners, and subtract exact BigInt suffix counts to jump to a one-based rank. Rotations count separately. Rank follows deterministic search order, with no preference among ties. The independent plotting path constructs wrapped arrival arcs and merges them directly.

## Validation

The [Python oracle](reference.py) enumerates labelled orders. With integer inputs every change occurs at an integer second. It checks midpoint arrivals in every one-second interval, including the wrap, using bit sets. Seed 639207 produced a suite including fixed edge cases. [Results](evidence/reference.json) cover 402 cases, 98,783 orders, 3,697 ranked witnesses and 2,397 single-position outcomes. All scores, multiplicities and owner sets matched. The checker rejected eight deliberate mutations including a legal layout with the same floor and total but a higher loss.

The [benchmark](benchmark.mjs) reserves locked positions and compares smooth weighted round robin by play count, that same order improved by the best strictly improving free pair swap until stuck, and the exact search. Identical input and 4 seconds per method per case. Method order rotates. Circular interval union independently checked 729 outputs across 240 trials and three stress cases. The damaged-score control was detected. Inputs and timings are in [benchmark.json](evidence/benchmark.json).

| Cases | Wins over round robin | Wins over swaps | Ties with swaps |
|---|---:|---:|---:|
| 69 normal |41|10|59|
| 171 protected |117|19|152|

Seed 630351, 8–14 slots. Of 29 wins over swaps, 5 raised the floor, 23 raised the weighted total with equal floor and 1 improved loss alone. No regression. These are synthetic trials. On a single Linux Node process the methods took 3.27, 93.57 and 694.01 ms total respectively, excluding validation of returned orders. Exact search also counted layouts and computed possible owners. This was a single run including warm-up. Exact planning cost more and tied swaps in most trials. The three 16, 18 and 20-slot stress cases used 0, 3 and 5 pins. Solver times were 312, 234 and 120 ms against 5 seconds each. Benchmark peak RSS was 118,448 KiB against 384 MiB. Input shape matters more than slot count alone.

Reproduce a case with `node benchmark.mjs 187 > ../case.json` and `node cli.mjs ../case.json`. Its minimum coverage climbs from 100 to 115 to 130 seconds. Case 243 was selected separately and excluded from totals. It improves 72 to 77 seconds but reduces weighted total from 2326 to 2257 and raises maximum loss from 387 to 405. The Station example was also selected to show a tradeoff. In Cinema the 60 nominal optima have three different maximum weighted losses under stress, 300, 396 and 531. The comparison panel uses rank one of the other policy.

## Rebuild

Run from a clean source folder with the versions in runtime.lock. The CLI, solver and benchmarks need no third-party libraries. The reference script uses Python and Node. Browser QA requires system Chromium and the locked tools. Build the archives before installing test packages into the checkout.

```sh
node --test test.mjs
node cli.mjs example.json | cmp - evidence/demo.json
python3 -B reference.py | cmp - evidence/reference.json
node benchmark.mjs > ../run.json
python3 -B release.py ../delivery
python3 -m venv ../qa-env
. ../qa-env/bin/activate
python -m pip install -r requirements.txt
npm ci --prefix qa --ignore-scripts
python -B browser.py ../shots --axe qa/node_modules/axe-core/axe.min.js
```

Compare trial scores, orders and inputs by ID. Timings vary. [Chromium checks](evidence/browser.txt) use four viewport widths, English and Chinese screenshots, keyboard selection, pin changes, custom scores, downloads, malformed edits, navigation and reload on the project subpath. Axe runs WCAG 2.1 A/AA tags with separate contrast and hit tests for unresolved nodes. These checks do not cover physical phones, screen readers or every browser.

The MIT archive contains project code, generated measurements and test definitions. Playwright (Apache-2.0) and axe-core (MPL-2.0) are test dependencies only. The seven-file site uses system fonts, CSS and original JavaScript, with no embedded external code, analytics or uploads.
