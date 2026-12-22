# Four-week plan benchmark with session repair

This comparison follows the [four-week plan benchmark](local-llm-four-week-results.md). The generator now requires explicit training targets for every session. It checks them against the prescribed exercises along with any targets stated by the display label. A single correction request contains only the failing slots. The app merges replacements by slot ID and keeps the original focus and feasible targets.

The [restricted-plan follow-up](local-llm-four-week-restricted-results.md) tests catalog coverage and short-session guidance with Qwen3 14B and Gemma 4 26B.

## First sweep

| Model         | Standard 45 min            | Restricted 20 min | Small-library 45 min      | Passed |
| ------------- | -------------------------- | ----------------- | ------------------------- | -----: |
| Qwen3 14B     | First-reply pass, 63.13 s  | Fail, 64.43 s     | Repair pass, 62.48 s      |    2/3 |
| Gemma 4 12B   | Fail, 113.16 s             | Fail, 58.48 s     | Fail, 96.01 s             |    0/3 |
| Gemma 4 26B   | Repair pass, 52.76 s       | Fail, 31.56 s     | First-reply pass, 32.41 s |    2/3 |
| Qwen3.8 27B   | Repair pass, 189.01 s      | Fail, 129.29 s    | Repair pass, 211.86 s     |    2/3 |
| Qwen4 35B-A3B | First-reply pass, 112.15 s | Fail, 42.76 s     | Fail, 102.00 s            |    1/3 |

The sweep passed **7/15**, compared with **4/15** before the changes. The fixture inputs match the prior run, and both the generator and scoring now evaluate explicit targets. Four models passed the standard plan, three passed the small-library plan, and all failed the restricted plan. Qwen4 had previously passed the restricted fixture, then added unsupported declarations and kept an unsupported label in this run. The timings are end-to-end wall times including cold load and any repair. All 27 calls returned complete, schema-valid replies. Four of the 12 repairs passed final validation and the raw checks.

Qwen3 preserved eight untouched sessions in its small-library repair, Gemma 4 26B preserved eight in its standard repair, and Qwen3.8 preserved four in its standard repair. The preserved sessions matched their original replies exactly. Qwen3.8's small-library repair needed all 12 slots.

| Model tag               | Digest prefix  | Standard cold load | Ollama residency | System GPU memory after standard case |
| ----------------------- | -------------- | -----------------: | ---------------- | ------------------------------------: |
| `qwen3:14b`             | `bdbd181c33f2` |             7.73 s | 100% GPU         |                            15,447 MiB |
| `gemma4:12b-it-qat`     | `38044be4f923` |             8.27 s | 100% GPU         |                             9,967 MiB |
| `gemma4:26b-a4b-it-qat` | `2dd70431afed` |            13.31 s | 100% GPU         |                            18,033 MiB |
| `qwen3.8:27b-q4_K_M`    | `25b843619e94` |            14.01 s | 100% GPU         |                            20,150 MiB |
| `qwen4:35b-a3b-q4_K_M`  | `2590105c1e3f` |            61.55 s | 41% CPU, 59% GPU |                            23,982 MiB |

## Coaching review

- **Qwen3 14B** used a lower, upper, and full-body rotation in the standard plan. It covered squat, chest press, and back work in each full-body slot. Its small-library plan raised the full-body back squat from 45 kg in week one to 60 kg in week four at the same rep range, an aggressive preset increase for the synthetic beginner.
- **Gemma 4 12B** finished its standard-plan repair in 3,679 output tokens. The earlier full-plan rewrite hit the 16,000-token cap. Its repaired plans still included overlong sessions, including 51 minutes 48 seconds in the standard case.
- **Gemma 4 26B** kept the main movements consistent and followed its stated progression toward lower reps. The standard full-body plan's repeated pressing and squatting and predetermined load increases still deserve review for a beginner. Its standard correction replaced four of twelve sessions in 7.53 seconds.
- **Qwen3.8 27B** delivered the promised progression from 8–10 reps to 4–5 on most lifts in the standard plan. The full-body days cover the declared movement targets. The plan adds 15 kg to several lifts over four weeks without performance data, and one day combines high-rep squats and deadlifts.
- **Qwen4 35B-A3B** passed the standard automated checks with generic `Day 1`–`Day 3` labels and explicit targets. Its rationale describes an upper, lower, and full-body rotation. Day 3 omits the pull from both its declarations and prescription. Free-text rationale falls outside the coverage check. Day 2 also declares chest press coverage through the barbell overhead press, which the catalog tags with upper chest among its primary muscles.

On the restricted fixture, Qwen4 shortened all eight sessions enough to fit the time budget. Its repair added triceps to lower-body days containing a goblet squat and hammer curl. Its `Upper` slots still claimed chest press and pull through their labels and declared posterior chain coverage for a shoulder press and reverse fly. The final validation rejected those prescriptions.

## Repeats

Qwen3 14B and Gemma 4 26B were the two fastest models to pass both 45-minute fixtures. They were selected for two additional trials on all three fixtures. Qwen3.8 matched their first-sweep score and took 189–212 seconds for the same passing cases, including a replacement of all 12 sessions in the small-library case.

| Model       | Fixture              | Passes | Median wall time | Range         |
| ----------- | -------------------- | -----: | ---------------: | ------------- |
| Qwen3 14B   | Standard 45 min      |    3/3 |          62.74 s | 59.02–63.13 s |
| Qwen3 14B   | Restricted 20 min    |    0/3 |          63.37 s | 63.13–64.43 s |
| Qwen3 14B   | Small-library 45 min |    3/3 |          58.79 s | 58.74–62.48 s |
| Gemma 4 26B | Standard 45 min      |    3/3 |          52.76 s | 46.64–53.67 s |
| Gemma 4 26B | Restricted 20 min    |    0/3 |          31.53 s | 31.39–31.56 s |
| Gemma 4 26B | Small-library 45 min |    3/3 |          32.45 s | 32.41–32.49 s |

Both models reproduced identical reply text and pass outcomes across their three trials. Qwen3 consistently passed the standard case on its first reply and repaired the small-library case. Gemma 4 26B consistently passed the small-library case on its first reply and repaired the standard case. Gemma 4 26B had a lower median wall time on both passing fixtures. The restricted case remains the blocker for choosing a four-week plan default from this benchmark.

The full run covers 27 case executions and 47 model calls. `pnpm validate` passed with 443 tests passing and 16 skipped.

## Method

- Five installed models ran the same standard 45-minute, restricted 20-minute dumbbell, and historical small-library fixtures. The comparison uses Ollama 0.40.24, a 32,768-token context, temperature zero, thinking disabled, and a 16,000-token output cap per call. Qwen4 uses its separate Ollama server on port 11435.
- A pass requires both app acceptance and a clean check of the assembled raw plan. The check covers exact catalog names, equipment, compound-before-isolation ordering, explicit and label-derived targets, rep ranges, coaching cues, and duration. The benchmark uses no application database.
- The 20-minute fixture is a stress test below the current 45-, 60-, and 90-minute onboarding choices. Its five-exercise catalog can support squatting and shoulder work but lacks a chest-focused press and compound pull. The synthetic fixture and duration formula match the prior run.
- Raw requests, replies, app results, checks, and timings are in `test-results/local-llm-four-week-slot-repair/`. First requests were identical for each fixture across models and trials after removing the model tag.

## Reproduce

```powershell
$model = "qwen3:14b" # Substitute each model tag
$env:BENCHMARK_OLLAMA_PORT = "11434" # Use 11435 for Qwen4
pnpm exec tsx scripts/benchmark-local-llm.ts $model test-results/local-llm-four-week-slot-repair-new 1 plan restricted-plan legacy-plan
```

Run models sequentially. Use a distinct trial number for repeats. The [original comparison](local-llm-comparison-results.md#reproduce) documents the separate Qwen4 Ollama server.
