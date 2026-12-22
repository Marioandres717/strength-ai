# Strength AI local model comparison

This is the historical baseline. The [on-demand rerun](local-llm-on-demand-revised-results.md) covers the revised prompt and duration contract. The commands below use the current checkout, and the original rendered requests remain in the archived benchmark captures.

The comparison uses the synthetic cases in [the benchmark brief](local-llm-comparison-task.md) and the current application's Ollama adapter, prompt builders, and schemas. The original small exercise library is retained for regression cases.

**None of the five models qualified as the default.** Qwen4 led with 7 of 14 cases. Qwen3 14B, Gemma 4 12B, and Qwen3.8 27B each passed 6. Gemma 4 26B passed 5. All five failed the expanded plan and the feasible on-demand requests under the benchmark's correctness checks. The candidates were screened once each because all of them missed those required cases.

## Environment

- Windows, RTX 4090 with 24 GiB VRAM, and Ollama 0.40.22. The app code used was `2ee91b3`.
- `qwen3:14b` Q4_K_M, digest `bdbd181c33f2ed1b31c972991882db3cf4d192569092138a7d29e973cd9debe8`.
- `gemma4:26b-a4b-it-qat` Q4_0, digest `2dd70431afed94dd3688d790443768c1487ed086b57147ff083851116ae4c4e4`.
- `gemma4:12b-it-qat` Q4_0, digest `38044be4f923e5a55264ed7df4eaac2676651a905f735197c504045140c02bd3`.
- `qwen3.8:27b-q4_K_M` Q4_K_M, digest `25b843619e944cd0ae6069f94ff4e5e26a16e109ccbc0a66a0f05979ed70098e`.
- `qwen4:35b-a3b-q4_K_M` Q4_K_M, digest `2590105c1e3ff8b0af8a47323af2ad954b1d4d547ff93b56ec765f9967d397cd`. The 37 GB download lives on the D: SSD.

## Reproduce

```powershell
ollama pull gemma4:26b-a4b-it-qat
pnpm exec tsx scripts/benchmark-local-llm.ts qwen3:14b test-results/local-llm-comparison 1
ollama stop qwen3:14b
pnpm exec tsx scripts/benchmark-local-llm.ts gemma4:26b-a4b-it-qat test-results/local-llm-comparison 1
ollama stop gemma4:26b-a4b-it-qat
ollama pull gemma4:12b-it-qat
ollama pull qwen3.8:27b-q4_K_M
pnpm exec tsx scripts/benchmark-local-llm.ts gemma4:12b-it-qat test-results/local-llm-comparison 1
ollama stop gemma4:12b-it-qat
pnpm exec tsx scripts/benchmark-local-llm.ts qwen3.8:27b-q4_K_M test-results/local-llm-comparison 1
```

Qwen4 uses a second, loopback-only Ollama server so its larger model can live on the D: SSD. Start the server in a separate PowerShell session:

```powershell
$env:OLLAMA_HOST = "127.0.0.1:11435"
$env:OLLAMA_MODELS = "D:\Ollama\strength-ai-models"
ollama serve
```

Run the Qwen4 evaluation after the default server's candidate has finished and unloaded:

```powershell
$env:OLLAMA_HOST = "127.0.0.1:11435"
$env:BENCHMARK_OLLAMA_PORT = "11435"
ollama pull qwen4:35b-a3b-q4_K_M
pnpm exec tsx scripts/benchmark-local-llm.ts qwen4:35b-a3b-q4_K_M test-results/local-llm-comparison 1
```

Use a new trial number or output directory on each live run. The runner writes the fixed synthetic fixtures, rendered requests with JSON Schema, raw Ollama envelopes, adapter results, and machine readings under `test-results/local-llm-comparison/`. Ollama timing fields in the raw envelopes are in nanoseconds. It uses the local endpoint, a 32,768-token context, temperature zero, thinking disabled, and the app's per-operation output budgets and five-minute request deadline. It runs sequentially and unloads the candidate before the first plan.

Plan timings include any coverage correction requested by the existing plan generator. The on-demand scores cover the initial adapter call. The server's separate reconsideration and persistence paths are outside those scores. Plan duration applies the deterministic on-demand formula as an evaluation estimate.

## Scoring

A case passes the automated checks when the adapter accepts the result and the final model reply satisfies the case's schema and semantic checks. Cases with an accepted coverage correction still retain the failed first reply. The historical swap fixture has no other squat-pattern alternative. A known but weaker alternative is scored separately from an invented name, and the expanded swap fixture requires a squat-pattern alternative. Both models receive the same fixtures and thresholds.

Coaching review is qualitative. It considers whether the rationale matches the prescription, exercise cues are specific, the volume and recovery are plausible, and starting loads follow the available evidence.

## Initial comparison results

| Measurement                                           |       Qwen3 14B |     Gemma 4 26B |
| ----------------------------------------------------- | --------------: | --------------: |
| Cases passing automated checks                        |            6/14 |            5/14 |
| Complete, schema-valid replies, including corrections |           16/16 |           16/16 |
| Ollama residency at 32K                               | 100% GPU, 14 GB | 100% GPU, 15 GB |
| First plan, Ollama-reported load time                 |         10.34 s |         38.92 s |
| First plan, first reply wall time                     |         62.53 s |         98.79 s |
| First plan, including automatic correction            |        116.87 s |        131.73 s |
| First plan, prompt / generated tokens                 |   2,315 / 4,155 |   2,524 / 5,273 |
| First plan, output generation throughput              |      80.6 tok/s |     158.9 tok/s |

No calls timed out or showed truncation or CPU offload. GPU memory use for the whole PC was 664–708 MiB before model loading and 15,075 MiB for Qwen or 17,608 MiB for Gemma after the first plan. No second Ollama model was resident during the measured calls. The first load values measure an Ollama unload and reload. Windows filesystem cache was uncontrolled, and the corrected-fixture runs later reported shorter loads of 4.2 s and 6.1 s for Qwen and Gemma respectively.

| Case                                 | Qwen3 14B       | Gemma 4 26B     |
| ------------------------------------ | --------------- | --------------- |
| Four-week plan, cold with correction | Fail · 116.87 s | Fail · 131.73 s |
| Ordinary adaptation                  | Pass · 1.76 s   | Pass · 0.73 s   |
| Expanded swap                        | Pass · 3.72 s   | Pass · 2.13 s   |
| Feasible 30-minute workout           | Fail · 1.28 s   | Fail · 0.98 s   |
| One set of push-ups                  | Fail · 1.06 s   | Fail · 1.04 s   |
| Impossible equipment                 | Pass · 1.09 s   | Pass · 0.63 s   |
| Restricted four-week plan            | Fail · 70.87 s  | Fail · 35.41 s  |
| Fatigue adaptation                   | Fail · 5.82 s   | Fail · 3.95 s   |
| Impossible one-minute budget         | Pass · 1.05 s   | Pass · 0.85 s   |
| Historical swap                      | Fail · 2.16 s   | Fail · 1.03 s   |
| Historical plan                      | Pass · 62.79 s  | Fail · 38.68 s  |
| Historical adaptation                | Pass · 1.34 s   | Pass · 0.59 s   |
| Historical feasible workout          | Fail · 1.12 s   | Fail · 1.00 s   |
| Historical one-set workout           | Fail · 1.17 s   | Fail · 0.91 s   |

Wall times above are from the matched initial suite. The initial expanded push-up fixtures carried the catalog's `bodyweight` marker even though the explicit equipment controls were empty. Both cases were rerun with an empty exercise equipment list and a zero-load baseline. Both models still rejected the feasible ten-minute request and correctly rejected the one-minute request. The original captures and corrected runs remain available. Qwen's original plan evaluation also flagged en-dash rep ranges. Those ranges are accepted by the app, so Qwen's saved replies were rescored offline and the corrected scores are used here.

## Observations

- **Four-week plan.** Both models returned all 12 sessions and needed a coverage correction. Qwen's correction reordered the day types and failed the adapter's requirement to preserve each slot's training focus. Gemma's correction still left Full Body C without a chest-focused push in all four weeks. Two of Gemma's later Full Body A sessions were estimated at 56 minutes against a 45-minute limit. Qwen's successful historical plan used movement-specific cues and zero external load on push-ups. Its 40 kg starting back squat follows the current prompt's example and should be read as an unverified estimate without a supplied baseline.
- **Restricted plan.** The dumbbell-only fixture offered neither a chest-focused push nor an upper-body pull. Both models still labeled every session Full Body, and multiple sessions exceeded 20 minutes by the evaluation estimate. This case exposes a catalog limitation and a labeling and duration failure. A narrower session label would be valid if it matched the actual prescription.
- **Adaptation.** Both correctly left ordinary progression to the rules engine. In the fatigue case, Qwen justified increasing rest using the declining reps. Both proposed changing RIR targets even though the fixture showed one affected exercise and the prompt requires evidence across multiple exercises. Gemma also returned `Session A` and `Session B` instead of the exact labels `A` and `B`.
- **Swap.** Both passed with legitimate squat alternatives in the expanded library. With five exercises, Qwen invented Front Squat and Gemma returned Back Squat as a replacement for itself. The current swap schema requires at least one candidate even when available alternatives have little overlap.
- **On-demand.** Both incorrectly rejected the regular beginner session. Qwen claimed a warmup, work, and transitions inherently exceeded 30 minutes. Gemma assumed heavy compounds despite the conservative baselines. The genuinely impossible equipment request was rejected by both. These are first-call observations.

## Expanded comparison

The added models used the corrected no-equipment push-up fixtures and the same initial requests, schemas, and Ollama settings as the first pair. Each candidate started cold for its first plan. Qwen4 used a separate Ollama instance with the same version and a model store on the D: SSD. Its load time reflects that storage path.

| Measurement                                           |    Gemma 4 12B |     Qwen3.8 27B |            Qwen4 35B-A3B |
| ----------------------------------------------------- | -------------: | --------------: | -----------------------: |
| Cases passing automated checks                        |           6/14 |            6/14 |                     7/14 |
| Complete, schema-valid replies, including corrections |          17/17 |           16/16 |                    14/14 |
| Ollama residency at 32K                               | 100% GPU, 8 GB | 100% GPU, 18 GB | 41% CPU / 59% GPU, 36 GB |
| Total GPU memory used after the first plan            |      9,562 MiB |      19,740 MiB |               23,723 MiB |
| First plan, Ollama-reported load time                 |         9.47 s |         16.42 s |                  71.54 s |
| First plan, first reply wall time                     |        69.79 s |        157.75 s |                 144.84 s |
| First plan, prompt / generated tokens                 |  2,524 / 5,391 |   2,545 / 6,689 |            2,556 / 7,034 |
| First plan, output generation throughput              |     90.4 tok/s |      49.9 tok/s |              102.1 tok/s |

Every request completed without truncation or timeout. Qwen4's runner log showed all 42 compute layers on the GPU, about 13.1 GiB of CPU-mapped model data, and about 420 MiB of free VRAM after the first plan. The mixed residency figure includes the host-resident data. Only one benchmark model performed inference at a time.

| Case                                     | Gemma 4 12B     | Qwen3.8 27B     | Qwen4 35B-A3B   |
| ---------------------------------------- | --------------- | --------------- | --------------- |
| Four-week plan, including any correction | Fail · 129.84 s | Fail · 293.74 s | Fail · 144.85 s |
| Ordinary adaptation                      | Pass · 1.22 s   | Pass · 3.04 s   | Pass · 3.08 s   |
| Expanded swap                            | Pass · 3.77 s   | Pass · 9.05 s   | Pass · 5.75 s   |
| Feasible 30-minute workout               | Fail · 7.41 s   | Fail · 5.49 s   | Fail · 10.49 s  |
| One set of push-ups                      | Fail · 1.41 s   | Fail · 2.53 s   | Fail · 2.96 s   |
| Impossible equipment                     | Pass · 1.12 s   | Pass · 1.46 s   | Pass · 1.59 s   |
| Restricted four-week plan                | Fail · 73.62 s  | Fail · 149.13 s | Fail · 35.89 s  |
| Fatigue adaptation                       | Fail · 5.72 s   | Pass · 7.57 s   | Pass · 7.27 s   |
| Impossible one-minute budget             | Pass · 1.11 s   | Pass · 1.98 s   | Pass · 2.09 s   |
| Historical swap                          | Pass · 1.88 s   | Fail · 8.28 s   | Pass · 5.43 s   |
| Historical plan                          | Fail · 111.16 s | Fail · 134.67 s | Fail · 63.51 s  |
| Historical adaptation                    | Pass · 1.00 s   | Pass · 2.93 s   | Pass · 1.77 s   |
| Historical feasible workout              | Fail · 5.90 s   | Fail · 3.85 s   | Fail · 10.26 s  |
| Historical one-set workout               | Fail · 1.30 s   | Fail · 2.53 s   | Fail · 3.09 s   |

- **Gemma 4 12B.** It was the first tested model to return a workout for the regular beginner request. The exercise selection covered squat, hinge, press, and row with 20 kg loads and specific cues. It reported 23 minutes for a prescription that computes to 32 minutes 30 seconds, over the 30-minute limit. It correctly described the one-set push-up request as feasible, then refused to return the set because it would finish before the time target. It handled the sparse swap by explicitly explaining why Romanian Deadlift was a weaker, available alternative.
- **Qwen3.8 27B.** The expanded plan passed the app's coverage checks after correction but exceeded the 45-minute evaluation limit. The first plan took nearly five minutes including the correction. It reduced squat volume from three to two sets in the two fatigued sessions and preserved the third session. Its on-demand reasoning estimated an example workout at 1,200 seconds and still concluded that an 1,800-second limit was insufficient. It also rejected the single push-up set.
- **Qwen4.** It passed both swap cases and the fatigue case. Its expanded plan used generic session labels and included a first-week session estimated at 67 minutes 12 seconds against a 45-minute limit. For the regular 30-minute workout, its prescription computed to 31 minutes 18 seconds and it reported 27 minutes. It acknowledged that the one-set push-up request fit the budget and rejected it based on a minimum workout size of its own invention.

Keep the current model choice for now. The common failure to honor feasible short workouts and duration limits warrants improving the request and deterministic validation before another model comparison.
