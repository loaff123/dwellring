# DwellRing

[Open DwellRing · 在线体验](https://loaff123.github.io/dwellring/)

A visitor stays for 59 seconds. A screen repeats 13 slots. Which arrivals leave time to see a full night market announcement if slot three goes blank?

DwellRing arranges fixed play counts on one screen. It tests the seam between loops, keeps reserved slots in place and shows every position a message can occupy in an optimal order. Try the station example. With slot three blank, the market message covers **84 of 130 possible arrival seconds**. Restoring it gives 124 seconds. These are timing opportunities under uniform arrivals. Attention and audience size are unknown.

## Run offline

Use Node 24. No runtime packages or network connection are needed.

```sh
node cli.mjs demo
```

The first result is `ABCADBCADCBAD`. Its minimum protected coverage is 84 seconds, its normal weighted total is 1790 and its maximum weighted loss is 200. Four orders tie. See [input](example.json) and [complete output](evidence/demo.json).

```sh
node cli.mjs demo --input
node cli.mjs example.json 2 --csv
node cli.mjs example.json --check ACBADBCADCBAD
node --test test.mjs
node benchmark.mjs
```

For a local browser session serve this directory with `python3 -m http.server 8080 --bind 127.0.0.1` and open http://127.0.0.1:8080/. Everything runs in the tab.

1. Select **Restore slot** to see the original arrival windows. Choose another letter on the ring and select **Blank slot**. A dot marks a locked position. The selected slot keeps its time even when blank.
2. Use **Lowest coverage** to inspect a drop that leaves a message with the shortest coverage. It may differ from the most costly weighted drop. Compare either layout with your own order below.
3. Pin a play, switch the policy, change the visit duration or jump to another numbered solution. Possible owners apply separately to each slot. Combining them arbitrarily can violate quotas.
4. **Edit loop** accepts the same JSON as the CLI. Download the input for reuse and a CSV for the current order. CSV slot numbers start at one. Start times and coverage use seconds. Each final column tests just the message in that row if that slot alone goes blank. Save the CSV too if you need a particular layout. Input JSON stores the brief.

## Input and limits

Use 2–8 messages in A–H order. Each needs a name of 1–26 letters or digits with optional internal spaces, dots, underscores and hyphens, starting with a letter or digit. Set a positive integer play count, duration in whole seconds and an integer weight from 1 to 20. Total plays must be at most 20. Each play starts at the beginning of a slot of 1–60 seconds and fits inside it. Use one pin character per slot, a letter to fix it or a dot to leave it free. Dwell is 1–3600 whole seconds. Set protect to true for a recurring single blank, false for ordinary playback.

Some unpinned inputs exceed the [search budget](REPORT.md). Pin more slots or reduce the loop. The browser computes synchronously and may pause on large cases. A message with only one play loses all its coverage when that position fails. Results assume one constant dwell time and a repeating order. There is no playback control, audience tracking or estimate of impressions.

[Methods, benchmarks and reproduction](REPORT.md) · [MIT licence](LICENSE)

## 简体中文

访客停留 59 秒，屏幕每轮有 13 个时段。若第 3 段每轮都空播，哪些到达时间仍能看完夜市通知？默认排期中，130 秒循环内共有 84 秒的到达时间符合条件。恢复播放后是 124 秒。结果只表示时间上的观看机会，无法推断实际观看人数。

用 Node 24 运行 `node cli.mjs demo`，无需安装依赖。结果为 `ABCADBCADCBAD`，最低保护覆盖 84 秒，正常加权总和 1790，最大加权损失 200，共 4 种最优排期。运行 `node cli.mjs example.json 2 --csv` 可导出第 2 种。运行 `node --test test.mjs` 和 `node benchmark.mjs` 复测。

网页可切换简体中文。点击环形排期中的时段，模拟该位置每轮失播。圆点表示固定位置。可设置停留时长，固定排期，跳至指定最优解，或输入已有顺序比较。每个时段显示的可选消息不能随意拼接。JSON 保存输入条件，CSV 保存当前排期和逐时段失播结果。

按 A–H 顺序填写 2 至 8 条消息。名称以字母、汉字或数字开头，最长 26 字符。每条设置播放次数、时长及 1 至 20 的整数权重。全轮不超过 20 个时段，每段 1 至 60 秒。pins 用字母指定消息，点号表示自由位置。停留时间为 1 至 3600 秒。保护模式下只有一个时段持续失播，其他时段的开始时间保持不变。只播一次的消息在该时段失播后覆盖为零。复杂输入可能超过搜索预算，可多固定几个时段。详见[技术报告](REPORT.md)和 [MIT 许可](LICENSE)。
