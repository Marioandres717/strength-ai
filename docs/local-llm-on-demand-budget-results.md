# Strength AI on-demand budget benchmark

This rerun follows the [prompt and duration-contract comparison](local-llm-on-demand-revised-results.md). The app now resolves known blockers before inference and can send one duration correction with the computed total, limit, overage, and prior prescription. The corrected workout goes through the same duration check before it can be saved. An existing eligibility or infeasibility reconsideration can precede the duration correction.

**The core on-demand score improved from 33/60 to 51/60.** Qwen3 14B and Gemma 4 12B passed every core case across all three trials. Qwen3 was the only model to pass all 18 cases, including the historical and holdout requests.

## Results

| Model         | Previous core score | New core score | All cases | Median 30-minute request, cold | Median one-set request, warm |
| ------------- | ------------------: | -------------: | --------: | -----------------------------: | ---------------------------: |
| Qwen3 14B     |                6/12 |          12/12 |     18/18 |                        17.82 s |                       3.48 s |
| Gemma 4 12B   |                6/12 |          12/12 |     16/18 |                        17.87 s |                       3.09 s |
| Gemma 4 26B   |                6/12 |           9/12 |     13/18 |                        14.88 s |                       2.31 s |
| Qwen3.8 27B   |                9/12 |           9/12 |     11/18 |                        14.97 s |                      11.06 s |
| Qwen4 35B-A3B |                6/12 |           9/12 |     13/18 |                        81.35 s |                       5.83 s |

| Core case                        | Previous final score | New final score | Model calls in this rerun |
| -------------------------------- | -------------------: | --------------: | ------------------------: |
| Feasible 30-minute workout       |                 0/15 |            6/15 |                        39 |
| Feasible one-set push-up workout |                15/15 |           15/15 |                        27 |
| Impossible equipment             |                15/15 |           15/15 |                         0 |
| Impossible one-minute budget     |                 3/15 |           15/15 |                         0 |

All 30 hard-infeasible cases returned without model calls. All 127 model calls in the 90-case rerun completed with schema-valid replies. The request archive confirms the first model requests matched the previous rerun, and no case received more than one duration correction.

- **Qwen3 14B** initially refused the 30-minute workout. Its feasibility reconsideration produced a 35-minute 54-second prescription, and a separate duration correction brought it to 25 minutes 24 seconds in every trial. That took three model calls. Its dumbbell holdout passed after the existing reconsideration.
- **Gemma 4 12B** corrected its 32-minute 6-second draft to 23 minutes 34 seconds in every trial, using two model calls. Both dumbbell holdouts still exceeded the 20-minute budget by 36 seconds.
- **Gemma 4 26B and Qwen4** repeated prescriptions six and twelve seconds over the 30-minute limit respectively, and deterministic validation rejected them. **Qwen3.8** still refused the feasible request after reconsideration and had no over-budget prescription to correct.

These results favor testing Qwen3 14B on a broader set of on-demand requests. The benchmark did not rerun plan generation, weekly adaptation, or swaps.

## Method

- Each of the [five installed model tags](local-llm-comparison-results.md#environment) ran the four core on-demand cases three times. Trial one also ran the two historical feasible workout cases. Trials two and three each added the paraphrased push-up and dumbbell holdouts.
- Both Ollama endpoints reported 0.40.24. The requests used a 32,768-token context, temperature zero, the same prompts and schemas as the previous rerun, and the same output budgets. Only the deterministic routing and correction payload changed.
- The runner records the first model reply, each reconsideration, and the final decision or prescription. Early deterministic results have zero model calls. The benchmark uses synthetic data and stops before persistence. Integration tests separately exercise the generation and save flow with isolated SQLite.
- Raw requests, results, environment metadata, and timings are in `test-results/local-llm-on-demand-budget/`. The 30-minute request is the cold start for each trial, so its wall times include reload time and cannot be compared directly with the previous suite's warm trial-one timing.

## Reproduce

Run each model sequentially. Follow the [Qwen4 server instructions](local-llm-comparison-results.md#reproduce) for its separate model store and port.

```powershell
$model = "qwen3:14b" # Substitute each model tag
$env:BENCHMARK_OLLAMA_PORT = "11434" # Use 11435 for Qwen4
$root = "test-results/local-llm-on-demand-budget-new"
$core = @("workout", "push-ups", "infeasible-equipment", "infeasible-time")
pnpm exec tsx scripts/benchmark-local-llm.ts $model $root 1 @core legacy-workout legacy-push-ups
foreach ($trial in 2, 3) {
  pnpm exec tsx scripts/benchmark-local-llm.ts $model $root $trial @core holdout-push-ups holdout-dumbbell
}
```
