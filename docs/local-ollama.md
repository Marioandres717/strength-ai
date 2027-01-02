# Local AI with Ollama

Install [Ollama for Windows](https://ollama.com/download/windows), start it, and explicitly download the initial model:

```powershell
ollama pull qwen3:14b
ollama list
```

`pnpm dev` and `pnpm dev:debug` explicitly select Ollama, including in fresh
worktrees without a `.env` file. The endpoint, model, timeout, and context below
are built-in defaults; set them in `.env` to customize them. Restart the app after
changing configuration:

```dotenv
AI_PROVIDER=ollama
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_MODEL=qwen3:14b
OLLAMA_ON_DEMAND_MODEL=qwen3:14b
OLLAMA_TIMEOUT_MS=300000
OLLAMA_NUM_CTX=32768
```

All four generation operations use Ollama without cloud keys. `OLLAMA_ON_DEMAND_MODEL` selects the local model for on-demand workouts and their corrections. It defaults to `qwen3:14b` independently of `OLLAMA_MODEL`, which controls four-week plans, adaptations, and swaps. The adapter disables thinking, requests schema-constrained JSON, and validates the response with Zod. Model weights plus context need more memory than the download size. Leave room for the full prompt and output when changing context or model.

During generation, run `ollama ps` to check GPU residency and `nvidia-smi` to check GPU memory use. Keep the PC awake. Cold requests include loading the model. The five-minute timeout applies to every local request; cloud on-demand requests retain their 90-second deadline. A timeout or invalid response does not trigger an automatic retry or paid fallback.

The on-demand daily cap remains five dispatched attempts by default, configurable through `ON_DEMAND_WORKOUT_DAILY_CAP`. Set `ON_DEMAND_WORKOUT_DISABLE_DAILY_CAP=true` in your local environment and restart the server to bypass the cap. Dispatched failures count; replaying a request ID does not dispatch again. An unavailable server or missing model produces an actionable error; models are never downloaded by the app.

Native `pnpm dev` on the same PC is the supported starting point. Inside Docker, `127.0.0.1` refers to the container. Host Ollama access requires a separate Docker host address and deliberate host binding/firewall configuration; do not expose an unauthenticated Ollama endpoint publicly. Hosted-to-PC networking is outside this setup.

For other runtime commands, select a provider with `AI_PROVIDER=anthropic` or
`openai` and configure that provider's key/model. The development commands always
select Ollama, overriding `AI_PROVIDER` in `.env` or the calling shell. Agents must
have explicit user instruction before using a cloud provider locally.

## Orca worktrees and agent sessions

`AGENTS.md` contains the shared local-provider policy, and `CLAUDE.md` references
it. Keep these instructions and the development scripts on the branch Orca uses
as the base for new worktrees. Each worktree can use its own ignored `.env` for
overrides; no copied environment file is required to select Ollama.

Existing worktrees need to receive the configuration changes through Git, and
running agents should reread `AGENTS.md`. Restart existing development servers to
apply the updated commands.

## Verification

The [on-demand budget benchmark](local-llm-on-demand-budget-results.md) found that `qwen3:14b` passed all 18 on-demand cases. The [four-week plan benchmark](local-llm-four-week-results.md) measures the generator's equipment, coverage, and session-duration checks separately.

Normal `pnpm validate` does not call live models. Run the local evaluation explicitly:

```powershell
$env:RUN_OLLAMA_AI_SMOKE = "1"
pnpm test run lib/ai.ollama.live.test.ts
Remove-Item Env:RUN_OLLAMA_AI_SMOKE
```

The evaluation uses synthetic inputs, runs no paid calls, writes no application data, and checks all four operations plus restricted and infeasible requests. It logs timing and quality checks. Review coaching quality separately from schema validity. The paid Anthropic smoke test remains separately gated by `RUN_ON_DEMAND_AI_SMOKE=1`.

### Effort and selection checks

Run the 12 effort scenarios, selection checks and general smoke tests together with the same local model. Serial execution keeps the cold-start test from unloading a model another test is using.

```powershell
$env:OLLAMA_MODEL = "qwen3:14b"
$env:OLLAMA_ON_DEMAND_MODEL = "qwen3:14b"
$env:RUN_OLLAMA_AI_SMOKE = "1"
$env:RUN_OLLAMA_EFFORT = "1"
try {
  pnpm test run lib/ai.ollama.live.test.ts lib/onDemandSelectionPolicy.live.test.ts lib/workoutEffort.live.test.ts --no-file-parallelism
} finally {
  Remove-Item Env:RUN_OLLAMA_AI_SMOKE, Env:RUN_OLLAMA_EFFORT
}
```

Each effort case seeds an isolated database and exercises generation through saving the preview. The log includes movements, block formats, recovery, set counts, estimated duration and rationale. The optional existing-receipt test runs only if `OLLAMA_RECEIPT_PATH` points to a suitable local receipt.

### Equipment checks

Run the equipment suite separately from the cold-start evaluation. It uses isolated SQLite databases and temporary receipt directories.

```powershell
pnpm exec cross-env AI_PROVIDER=ollama RUN_OLLAMA_EQUIPMENT=1 pnpm test run lib/onDemandEquipment.live.test.ts
```

The suite checks named exercise lists, restricted workouts, swap eligibility, coaching cues and straight-set timing. Two deliberately over-budget lists must return a time estimate before dispatch, without consuming a generation attempt. The same lists must save with a longer time budget or shorter prescribed sets.
