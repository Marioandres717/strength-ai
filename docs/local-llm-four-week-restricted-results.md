# Four-week benchmark for the restricted 20-minute plan

The [previous benchmark](local-llm-four-week-slot-repair-results.md) found that both Qwen3 14B and Gemma 4 26B failed the 20-minute dumbbell fixture. The five-exercise catalog supports squats, a shoulder press, and isolation work. It lacks a chest-focused press and compound pull, so a general `Upper` or `Full Body` session makes coverage claims the catalog cannot support.

The generator now gives the model a target map derived from the eligible exercises when the catalog cannot support full-body coverage or the session is under 30 minutes. The prompt explains which labels the catalog supports and gives the model a worked duration example with two exercises, two working sets each, and appropriate rest. The same context goes to the initial generation and any session repair.

## Results

| Model       | Standard 45 min           | Restricted 20 min         | Small-library 45 min | Passed |
| ----------- | ------------------------- | ------------------------- | -------------------- | -----: |
| Qwen3 14B   | First-reply pass, 64.05 s | Repair pass, 38.10 s      | Repair pass, 62.16 s |    3/3 |
| Gemma 4 26B | Repair pass, 49.40 s      | First-reply pass, 19.40 s | Repair pass, 49.15 s |    3/3 |

- **Qwen3 14B** repaired the second slot in each week. The final sessions fit in 11:40–15:40. The plan alternates squat and shoulder press days with hammer curls on both. Its rationale says volume increases, but sets stay fixed and squat reps come down as load rises. It does not spell out the missing movement patterns.
- **Gemma 4 26B** fit all eight sessions in 17:36–19:28 on its first reply. It used all five exercises and explained the absent movement patterns. Its progression prescribes a goblet squat increase from 15 kg to 22.5 kg as reps drop. The small-library regression passed after six replacements this time. Its previous first reply passed with the same request.

## Restricted repeats

| Model       | Passes | Initial warm run | Cold runs     | Session estimates across trials |
| ----------- | -----: | ---------------: | ------------- | ------------------------------- |
| Qwen3 14B   |    3/3 |          38.10 s | 39.39–40.66 s | 11:40–16:40                     |
| Gemma 4 26B |    3/3 |          19.40 s | 24.82–25.11 s | 17:36–19:28                     |

Qwen3 needed one repair per run to correct the second session in each week. Its two cold replies matched each other and differed from its warm reply. A shoulder-press cue in the cold runs prescribed going to failure on the last set alongside a target of two reps in reserve. Gemma 4 26B reproduced its first-reply pass with identical content on all three runs.

All 10 case executions passed across 16 model calls. `pnpm validate` passed with 443 tests passing and 16 skipped.

## Method

- The synthetic inputs, accepted exercise names, coverage rules, slot repair, and duration formula match the previous benchmark. The 20-minute fixture is below the current onboarding choices of 45, 60, and 90 minutes.
- A pass requires app acceptance and clean checks on the assembled raw plan. The runner records original replies, slot replacements, timings, and the app result. It uses no application database.
- Both models ran on Ollama 0.40.24 with a 32,768-token context, temperature zero, thinking disabled, and a 16,000-token cap per call. The first requests to the two models match apart from the model tag. The first requests for both 45-minute fixtures also match the previous benchmark.

## Reproduce

```powershell
$model = "qwen3:14b" # Or gemma4:26b-a4b-it-qat
$env:BENCHMARK_OLLAMA_PORT = "11434"
pnpm exec tsx scripts/benchmark-local-llm.ts $model test-results/local-llm-four-week-restricted-new 1 plan restricted-plan legacy-plan
```

Run one model at a time. Use a fresh trial number and select `restricted-plan` alone to repeat the restricted case. Raw artifacts for this run are in `test-results/local-llm-four-week-restricted/`.
