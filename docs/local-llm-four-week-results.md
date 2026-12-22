# Strength AI four-week plan benchmark

This run measures the plan generator after adding equipment filtering, a deterministic session-duration limit, and a single correction request that includes any overage. The three synthetic fixtures are the standard 45-minute plan, the restricted 20-minute dumbbell plan, and the original small-library regression. They follow the [comparison brief](local-llm-comparison-task.md).

The [session repair rerun](local-llm-four-week-slot-repair-results.md) measures the same fixtures after adding explicit targets and targeted replacements.

## First sweep

| Model         | Standard 45 min | Restricted 20 min               | Small-library 45 min | Passed |
| ------------- | --------------- | ------------------------------- | -------------------- | -----: |
| Qwen3 14B     | Fail · 108.57 s | Fail · 63.09 s                  | Fail · 81.87 s       |    0/3 |
| Gemma 4 12B   | Fail · 240.56 s | Fail · 65.58 s                  | Fail · 104.08 s      |    0/3 |
| Gemma 4 26B   | Fail · 74.41 s  | Fail · 33.54 s                  | Pass · 35.57 s       |    1/3 |
| Qwen3.8 27B   | Fail · 238.63 s | Fail · 119.21 s                 | Pass · 77.91 s       |    1/3 |
| Qwen4 35B-A3B | Pass · 122.28 s | Pass after correction · 51.09 s | Fail · 105.23 s      |    2/3 |

Times are wall-clock totals, including corrections and cold loading where applicable. The previous [same-runtime captures](local-llm-on-demand-revised-results.md) passed one of these 15 case/model combinations. The revised generator passed four, including the first passes on the standard and restricted fixtures.

| Model         | First-plan cold load | First-plan input / output tokens | First-plan output generation |
| ------------- | -------------------: | -------------------------------: | ---------------------------: |
| Qwen3 14B     |               7.83 s |                    2,495 / 4,349 |                   83.5 tok/s |
| Gemma 4 12B   |               7.78 s |                    2,706 / 5,361 |                   89.8 tok/s |
| Gemma 4 26B   |              13.58 s |                    2,706 / 5,440 |                  179.0 tok/s |
| Qwen3.8 27B   |              14.07 s |                    2,728 / 6,755 |                   49.8 tok/s |
| Qwen4 35B-A3B |              61.28 s |                    2,739 / 5,935 |                  105.8 tok/s |

These figures describe the first model reply to the standard case. Benchmarks ran one model at a time and filesystem caching was uncontrolled. The first sweep made 27 calls. Twenty-six returned complete, schema-valid replies and one hit the output cap.

Ollama reported full GPU residency for Qwen3, both Gemma models, and Qwen3.8. It reported 41% CPU and 59% GPU residency for Qwen4, which uses host-mapped model data. Whole-system GPU memory use after the standard case was 15,626 MiB for Qwen3, 10,100 MiB for Gemma 4 12B, 18,233 MiB for Gemma 4 26B, 20,351 MiB for Qwen3.8, and 24,028 MiB for Qwen4.

## What the plans showed

- **Qwen3 14B.** Its corrected standard and small-library drafts passed the raw checks, but it swapped the first two session types in all four weeks. The app rejected both corrections for changing the training targets assigned to each slot. The restricted plan still used a broad Upper label and included sessions estimated at up to 23 minutes 24 seconds.
- **Gemma 4 12B.** Its standard-plan correction repeated the program rationale until it hit the 16,000-token output cap. In the restricted case it narrowed the labels, but the second draft still ran between 20 minutes 16 seconds and 35 minutes 44 seconds per session.
- **Gemma 4 26B and Qwen3.8.** Both passed the historical small-library plan on the first reply. Their explanations described the intended shift to lower reps and heavier loads, with movement-specific cues. The standard plans fit the time budget after correction and still lacked required movement coverage in an explicitly full-body session.
- **Qwen4.** Its standard and restricted drafts passed the automated checks. The restricted plan estimated 13 minutes 8 seconds to 18 minutes per session and explained which movements the catalog could support. Its standard plan used generic session labels. The rationale described an upper/lower/full-body rotation, but the purported full-body slot lacked a back-focused compound pull. The app checks coverage only where labels state training targets, so the automated pass does not establish program balance. Its small-library correction still exceeded 45 minutes in some sessions.

## Repeats

Qwen4 was the only candidate to pass the two expanded fixtures in the first sweep, so it ran all three cases in two more independent trials.

| Qwen4 case           | Passes across three trials | Median wall time |           Range |
| -------------------- | -------------------------: | ---------------: | --------------: |
| Standard 45 min      |                        3/3 |         122.28 s | 122.12–122.87 s |
| Restricted 20 min    |                        3/3 |          50.74 s |   50.55–51.09 s |
| Small-library 45 min |                        0/3 |         104.28 s | 104.08–105.23 s |

For each case, Qwen4 returned identical reply text across the three trials. The standard case passed on the first reply, the restricted case passed after correction, and the corrected small-library plan still had sessions estimated at 47 minutes 36 seconds. The separate Gemma 4 12B retry reproduced its 16,000-token truncation in 240.20 seconds. Both original and repeat captures were retained.

No model qualified as the four-week plan default. Qwen4 is the strongest candidate for another comparison after the app verifies intended movement coverage independently of display labels. A correction that replaces only the failing session in its original slot would directly address the reordering seen with Qwen3 and shorten the response needed to correct any model's plan.

## Method

- Each candidate receives the same rendered request, runtime options, and schema on its first call. Correction messages depend on the issues in the first reply. The app can make one correction without changing the requested week and session counts.
- A plan passes when the app accepts it and the final raw reply passes the benchmark checks for completeness, exact exercise names, equipment, ordering, coverage, and duration. Coaching quality is reviewed separately.
- Duration estimates use the app's formula, which includes a five-minute warmup, four seconds per rep at the upper bound, prescribed rest except after the last set, and one minute between exercises.
- The fixture libraries match the historical tests. The 20-minute case is a stress test below the current onboarding choices of 45, 60, and 90 minutes. Its historical restricted catalog also excludes the equipment-free exercises that production filtering would admit.
- The five [installed model tags and digests](local-llm-comparison-results.md#environment) use Ollama 0.40.24, a 32,768-token context, temperature zero, thinking disabled, and a 16,000-token output budget per call. The runner unloads each model before the first case in a trial. Qwen4 uses its separate loopback endpoint and model store on D:.
- Raw synthetic fixtures, requests, replies, machine readings, and timings are under `test-results/local-llm-four-week/`. No application database is used by the runner.

## Reproduce

```powershell
$model = "qwen3:14b" # Substitute each tested model tag
$env:BENCHMARK_OLLAMA_PORT = "11434" # Use 11435 for Qwen4
pnpm exec tsx scripts/benchmark-local-llm.ts $model test-results/local-llm-four-week-new 1 plan restricted-plan legacy-plan
```

Use a distinct trial number for repeats. Run models sequentially and unload the preceding candidate before starting the next one. The [original comparison](local-llm-comparison-results.md#reproduce) shows how to start the separate Qwen4 server.
