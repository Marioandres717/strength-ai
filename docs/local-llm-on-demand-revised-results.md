# Strength AI on-demand benchmark rerun

The [budget benchmark](local-llm-on-demand-budget-results.md) evaluates the follow-up changes for known infeasibility and over-budget prescriptions.

This rerun compares all five models in the [original comparison](local-llm-comparison-results.md) after changing the on-demand prompts and response contract. The models now prescribe exercises and sets, and the app computes duration from the prescription. The revised prompts explicitly allow one requested set and treat the duration target as flexible below the hard limit.

**All five models now handle the one-set request after the existing reconsideration path. None meets the broader on-demand milestone.** The regular 30-minute workout failed in all 15 runs, and only Qwen3.8 correctly classified the adapter-only one-minute case after reconsideration in all three trials.

## Results

| Model         | Original full suite | Revised full suite | Core first reply | Core after reconsideration | One-set median wall time |
| ------------- | ------------------: | -----------------: | ---------------: | -------------------------: | -----------------------: |
| Qwen3 14B     |                6/14 |               7/14 |             6/12 |                       6/12 |                   3.42 s |
| Gemma 4 12B   |                6/14 |               7/14 |             6/12 |                       6/12 |                   3.11 s |
| Gemma 4 26B   |                5/14 |               6/14 |             6/12 |                       6/12 |                   2.21 s |
| Qwen3.8 27B   |                6/14 |               8/14 |             6/12 |                       9/12 |                  11.20 s |
| Qwen4 35B-A3B |                7/14 |               7/14 |             3/12 |                       6/12 |                   5.56 s |

The revised full-suite scores include the existing reconsideration path. Original full-suite scores were based on the initial on-demand adapter reply. The plan, adaptation, and swap contracts are the same, and both reports retain the raw responses.

Trial one timings in seconds:

| Model         | Cold model load | Four-week plan wall time | Warm adaptation | Warm swap | Warm 30-minute workout |
| ------------- | --------------: | -----------------------: | --------------: | --------: | ---------------------: |
| Qwen3 14B     |           46.46 |                   214.96 |            1.57 |      3.48 |                   6.58 |
| Gemma 4 12B   |           41.76 |                   210.64 |            1.26 |      4.23 |                   6.91 |
| Gemma 4 26B   |           14.13 |                    76.10 |            0.77 |      1.95 |                   3.64 |
| Qwen3.8 27B   |           16.88 |                   299.33 |            3.00 |      8.96 |                   7.10 |
| Qwen4 35B-A3B |           62.86 |                   140.59 |            3.16 |      6.59 |                  14.37 |

The wall times include correction or reconsideration when invoked. Filesystem caching was uncontrolled. The 130 scheduled cases made 208 model calls, and 207 produced complete, schema-valid replies.

| On-demand case                   | First reply | After reconsideration |
| -------------------------------- | ----------: | --------------------: |
| Feasible 30-minute workout       |        0/15 |                  0/15 |
| Feasible one-set push-up workout |        3/15 |                 15/15 |
| Impossible equipment             |       15/15 |                 15/15 |
| Impossible one-minute budget     |        9/15 |                  3/15 |
| Unseen one-set paraphrase        |        2/10 |                 10/10 |
| Unseen 20-minute dumbbell prompt |        0/10 |                  2/10 |

- Gemma 4 12B answered the one-set request directly in all three runs. The other four models needed reconsideration each time. The successful prescriptions computed to 348–360 seconds in the fixed case and 312–348 seconds in the paraphrase.
- Qwen3.8 continued to refuse the ordinary 30-minute request. The other four models returned workouts that the duration check rejected. Gemma 4 26B came closest at 30 minutes 6 seconds. Qwen4 prescribed 37 minutes 24 seconds on its first trial and 30 minutes 12 seconds in the other two.
- The one-minute budget bypasses the public request schema's 10-minute minimum to test model judgment. Qwen3 and Gemma 4 26B initially rejected it, then tried to prescribe a workout on reconsideration. Gemma 4 12B and Qwen4 proposed workouts on their first calls. Qwen3.8 preserved the correct infeasible answer across both calls.
- Qwen3 was the only model to produce an in-budget workout for the unseen dumbbell case. It passed both times after reconsideration, with a computed duration of 14 minutes 36 seconds.
- Qwen3.8's initial historical plan call failed at transport with an Ollama HTTP 500 and a CUDA illegal memory access. An isolated retry completed in 149.30 seconds and failed the session-duration checks. The original transport failure remains in the full-suite tally, and the retry is saved under `legacy-plan-runtime-retry`.

The next improvement is to preserve hard infeasibility before reconsideration and give the model the computed overage when it returns a too-long workout. The app can then ask for a shorter prescription and check it against the same budget.

## Method

- The first trial runs all 14 fixed cases, including the original plan, adaptation, swap, and on-demand cases. Trials two and three repeat the four core on-demand cases and include an unseen single-set paraphrase and an equipment variant. Models run sequentially with a 32,768-token context, temperature zero, thinking disabled, and the existing per-operation output budgets.
- On-demand scoring records the first model reply and the result after the server's existing reconsideration logic. The model benchmark uses synthetic fixtures and stops before persistence. The integration tests separately cover saved duration, a no-equipment one-set workout, and over-budget rejection against isolated SQLite.
- This machine was running Ollama 0.40.24 for this rerun. The original comparison used 0.40.22, so the performance and correctness deltas reflect the revised app and the runtime update together. Qwen4 used the separate loopback server on port 11435 and the D: model store.
- The raw synthetic requests, replies, fixtures, and timing fields are in `test-results/local-llm-on-demand-revised/`. The original captures are in `test-results/local-llm-comparison/`.

## Reproduce

Use the [model tags and Qwen4 server setup](local-llm-comparison-results.md#reproduce) from the first comparison. Run each model in turn, unloading it before starting the next. Use a fresh output directory for a new run.

```powershell
$model = "qwen3:14b" # Replace with each model tag
$root = "test-results/local-llm-on-demand-revised-new"
$env:BENCHMARK_OLLAMA_PORT = "11434" # Use 11435 for Qwen4
pnpm exec tsx scripts/benchmark-local-llm.ts $model $root 1
foreach ($trial in 2, 3) {
  pnpm exec tsx scripts/benchmark-local-llm.ts $model $root $trial workout push-ups infeasible-equipment infeasible-time holdout-push-ups holdout-dumbbell
}
```
