#!/usr/bin/env bash
# Verification helper for agents. How to use it: .claude/skills/verify-coti/SKILL.md
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
SCRATCH="${HOME}/.cache/agent-scratch"
LOCK="${SCRATCH}/heavy-build-coti.lock"
LOCK_WAIT=1800
DB_IMAGE="docker.io/library/postgres:18-alpine" # same version as compose.yml

fail() {
  printf 'error: %s\n' "$1" >&2
  [[ -z "${2:-}" ]] || printf '  next: %s\n' "$2" >&2
  exit 1
}

usage() {
  cat <<'USAGE'
verify.sh - check that a change in Coti works, with the real app

Usage: scripts/verify.sh <command>

  doctor             Check tools, dependencies and what is running
  check              Typecheck and lint
  test [file...]     Unit tests (all, or the given files)
  up [--data <n>]    Build and start the app: own port, own Postgres, sample data, no real emails
  walk [spec...]     Walk the main flows on a phone against `up` and save captures
  e2e <args...>      Run Playwright specs from e2e/ with the build of `up` and another database
  down               Stop everything `up` started; captures and logs stay
  clean [--dry-run]  Delete this task's evidence folder

COTI_VERIFY_TASK names the task (default: the branch).
Evidence: ~/.cache/agent-scratch/coti-verify-<task>/ (captures, logs, failures)
Heavy jobs share the machine by load if `heavy` is installed; if not, they go one at a time.
Each command has its own --help, with examples.
USAGE
}

# What one command does, with calls that can be copied.
help_for() {
  case "$1" in
    doctor)
      cat <<'USAGE'
Usage: scripts/verify.sh doctor
Checks tools, dependencies and what is running. Starts nothing.

Examples:
  scripts/verify.sh doctor
USAGE
      ;;
    check)
      cat <<'USAGE'
Usage: scripts/verify.sh check
Runs the typecheck and the lint.

Examples:
  scripts/verify.sh check
USAGE
      ;;
    test)
      cat <<'USAGE'
Usage: scripts/verify.sh test [file...]
Runs the unit tests: all of them, or only the given files.

Examples:
  scripts/verify.sh test
  scripts/verify.sh test tests/unit/access-quotas.test.ts
USAGE
      ;;
    up)
      cat <<'USAGE'
Usage: scripts/verify.sh up [--data <n>]
Builds and starts the app with its own port, its own Postgres and sample data. Sends no real emails.
Stop it with: scripts/verify.sh down

  --data <n>  Instead of the sample data, a copy of the database shaped like production, without personal
              data, plus <n> made-up quotes (0 to 5000). Needs `coti-data`. `down` deletes the copy.

Examples:
  scripts/verify.sh up
  scripts/verify.sh up --data 300
  COTI_VERIFY_TASK=deposit-fix scripts/verify.sh up
USAGE
      ;;
    walk)
      cat <<'USAGE'
Usage: scripts/verify.sh walk [spec...]
Walks the main flows on a phone against the app of `up`, and saves captures. Specs live in e2e/verify/.

Examples:
  scripts/verify.sh walk
  scripts/verify.sh walk walk.spec.ts
USAGE
      ;;
    e2e)
      cat <<'USAGE'
Usage: scripts/verify.sh e2e <spec-or-playwright-args...>
Runs Playwright specs from e2e/ with the build of `up` and another database.
A bare word matches only spec files inside e2e/ (not the worktree folder) and fails if none match.
Paths such as e2e/quote.spec.ts:149 and Playwright options such as --repeat-each=6 pass through as-is.

Examples:
  scripts/verify.sh e2e client --project=mobile
  scripts/verify.sh e2e e2e/quote.spec.ts:149 --repeat-each=6
USAGE
      ;;
    down)
      cat <<'USAGE'
Usage: scripts/verify.sh down
Stops everything `up` started and deletes its copy of --data. Captures and logs stay. Safe to repeat.

Examples:
  scripts/verify.sh down
USAGE
      ;;
    clean)
      cat <<'USAGE'
Usage: scripts/verify.sh clean [--dry-run]
Deletes this task's evidence folder. --dry-run only says what it would delete. Run `down` first.

Examples:
  scripts/verify.sh clean --dry-run
  scripts/verify.sh clean
USAGE
      ;;
  esac
}

TASK="${COTI_VERIFY_TASK:-$(git branch --show-current)}"
TASK="$(printf '%s' "${TASK:-$(basename "$ROOT")}" | tr '[:upper:]' '[:lower:]' | tr -cs 'a-z0-9\n' '-' | sed 's/^-*//; s/-*$//')"
[[ -n "$TASK" ]] || fail "the task name is empty" "set COTI_VERIFY_TASK=<short-name>"
# One app per worktree (they share .next): the task that started it wins, even if the branch or the name changed.
GIT_DIR_HERE="$(git rev-parse --absolute-git-dir)" # each worktree has its own
ACTIVE="${GIT_DIR_HERE}/coti-verify-task"
TURN="${GIT_DIR_HERE}/coti-verify-turn"
if [[ -f "$ACTIVE" ]]; then
  active="$(cat "$ACTIVE")"
  if [[ "$active" != "$TASK" && -f "${SCRATCH}/coti-verify-${active}/run/state" ]]; then
    echo "note: the app of this worktree was started as task '${active}'; using it" >&2
    TASK="$active"
  fi
fi
DIR="${SCRATCH}/coti-verify-${TASK}"
RUN="${DIR}/run" # only exists while the app is up
STATE="${RUN}/state"
CONTAINER="coti-verify-${TASK}"

# --- helpers -------------------------------------------------------------------------------------

# `heavy` starts each job when the machine has room for it. Without it (Instabox), one heavy job at a time.
by_load() { command -v heavy >/dev/null; }

# wait_for <fd> <file> <who has it>: takes the lock of that file, already open in that descriptor.
wait_for() {
  flock -n "$1" && return
  echo "waiting: $3 holds $2"
  flock -w "$LOCK_WAIT" "$1" || fail "the lock is still taken after ${LOCK_WAIT}s" "see who has it: fuser -v $2"
}

# With `heavy`, two commands that use the same .next could run at once: the second one waits for the
# first to end. Other worktrees have their own .next. Without `heavy`, the lock of `run_heavy` is enough.
take_turn() {
  by_load || return 0
  exec 8>>"$TURN"
  wait_for 8 "$TURN" "another command of this worktree"
}

# run_heavy <type> <command...>: the type names the job for `heavy`, which remembers how much each one uses.
run_heavy() {
  local code=0
  if by_load; then run_job "$@"; return; fi
  exec 9>>"$LOCK"
  wait_for 9 "$LOCK" "another heavy job"
  run_job "$@" || code=$?
  exec 9>&-
  return "$code"
}

# The job runs in its own process group: if this script is interrupted, the whole group is stopped
# before the lock is released.
run_job() {
  local type="$1" code=0
  shift
  set -m
  {
    if by_load; then
      # heavy runs a program, not a function: a new bash receives the ones the jobs use.
      export DIR PORT DB_PORT DATA_URL
      export -f logged run_check run_build walkthrough database_url app_database
      # HEAVY_LOCAL: never on another machine, the app, its database and .next are on this one.
      HEAVY_LOCAL=1 exec heavy "coti:${type}" -- bash -euo pipefail -c '"$@"' "$type" "$@"
    fi
    "$@"
  } 8>&- 9>&- </dev/null &
  JOB=$!
  set +m
  trap 'stop_job; exit 130' INT
  trap 'stop_job; exit 143' TERM HUP
  wait "$JOB" || code=$?
  trap - INT TERM HUP
  return "$code"
}

# The systemd scope where heavy puts the job, with everything it started, even in another process group.
job_scope() { XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/${UID}}" systemctl --user "$@" "heavy-${JOB}-*.scope" 2>/dev/null; }
job_alive() {
  kill -0 -- "-${JOB}" 2>/dev/null || { by_load && [[ -n "$(job_scope list-units --plain --no-legend)" ]]; }
}

# SIGINT first: with SIGTERM, Playwright leaves the servers it started running.
stop_job() {
  local signal
  for signal in INT TERM KILL; do
    kill -s "$signal" -- "-${JOB}" 2>/dev/null || true
    # heavy passes SIGINT on to the scope; the rest is sent here, in case heavy is already gone.
    if [[ "$signal" != INT ]] && by_load; then job_scope kill --signal="$signal" || true; fi
    for _ in {1..80}; do job_alive || return 0; sleep 0.1; done
  done
}

# logged <name> <command...>: one line if it works; the end of the log if it does not.
logged() {
  local name="$1" start=$SECONDS
  shift
  mkdir -p "${DIR}/logs"
  local log="${DIR}/logs/${name}.log"
  if "$@" >"$log" 2>&1; then
    echo "ok: ${name} ($((SECONDS - start))s)"
  else
    tail -n 40 "$log" >&2
    printf 'failed: %s (%ss)\n  log: %s\n' "$name" "$((SECONDS - start))" "$log" >&2
    return 1
  fi
}

need_dependencies() {
  [[ -x node_modules/.bin/next ]] || fail "dependencies are not installed" "pnpm install --frozen-lockfile"
}

container_engine() {
  if docker info >/dev/null 2>&1; then echo docker
  elif podman info >/dev/null 2>&1; then echo podman
  else return 1; fi
}

chromium_installed() {
  node -e 'process.exit(require("fs").existsSync(require("@playwright/test").chromium.executablePath()) ? 0 : 1)' 2>/dev/null
}

port_free() { ! (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null; }

# What ends up in the build. If it changes, what is running is no longer what is in the folder.
fingerprint() {
  local files
  files="$(git ls-files -co --exclude-standard -- . ':!*.md' ':!.*' ':!docs' ':!e2e' ':!evals' ':!scripts' ':!tests' \
    ':!playwright.config.ts' ':!vitest.config.mts' ':!eslint.config.mjs' ':!compose.yml' ':!Dockerfile' | LC_ALL=C sort)"
  # A deleted file that is still tracked has no content to add.
  { echo "$files"; tr '\n' '\0' <<<"$files" | xargs -0 sha1sum 2>/dev/null || true; } | sha1sum | cut -d' ' -f1
}

# The code and the build together: `pnpm dev` and `pnpm build` write to the same .next.
stamp() { echo "$1 $(find .next -maxdepth 2 -name '*.json' -print0 2>/dev/null | LC_ALL=C sort -z | xargs -0r sha1sum | sha1sum | cut -d' ' -f1)"; }
built() { [[ -f .next/BUILD_ID && "$(cat .next/coti-verify-stamp 2>/dev/null)" == "$(stamp "$1")" ]]; }

app_answers() { curl -fsS -m 5 "http://localhost:${PORT}/api/health" >/dev/null 2>&1; }

# Reads PORT, DB_PORT, ENGINE, FINGERPRINT and what --data created (DATA, DATA_COPY, DATA_URL) of the running app.
load_state() {
  DATA="" DATA_COPY="" DATA_URL=""
  [[ -f "$STATE" ]] || return 1
  # shellcheck disable=SC1090
  source "$STATE"
}

need_app() {
  load_state || fail "the app is not up" "scripts/verify.sh up"
  app_answers || fail "the app does not answer on port ${PORT}" "scripts/verify.sh down && scripts/verify.sh up (log: ${DIR}/logs/app.log)"
  current || fail "the code or .next changed after \`up\`: this would not check your code" "scripts/verify.sh up"
}

# Is what runs built from what is in the folder?
current() { [[ "$(fingerprint)" == "$FINGERPRINT" ]] && built "$FINGERPRINT"; }

database_url() { echo "postgres://coti:coti@127.0.0.1:${DB_PORT}/coti_$1_e2e"; }
app_database() { echo "${DATA_URL:-$(database_url "$PORT")}"; }

# Playwright against the running app and its database.
walkthrough() {
  E2E_PORT="$PORT" E2E_DATABASE_URL="$(app_database)" COTI_VERIFY_DIR="$DIR" \
    pnpm exec playwright test --config e2e/verify/playwright.config.ts "$@"
}

# The app and the mail server carry our variable, and so do their children: nothing else is touched.
owned() { grep -lzx "COTI_VERIFY_OWNER=${TASK}" /proc/[0-9]*/environ 2>/dev/null | cut -d/ -f3 || true; }

stop_owned() {
  local pids
  for signal in TERM KILL; do
    for _ in {1..50}; do
      pids="$(owned)"
      [[ -n "$pids" ]] || return 0
      # shellcheck disable=SC2086
      kill -s "$signal" $pids 2>/dev/null || true
      sleep 0.1
    done
  done
}

# --- commands ------------------------------------------------------------------------------------

cmd_doctor() {
  local bad=0 engine
  report() { # <ok?> <what> <how to fix it>
    if [[ "$1" -eq 0 ]]; then echo "ok: $2"; else printf 'missing: %s\n  next: %s\n' "$2" "$3" >&2; bad=1; fi
  }
  local code=0
  node -e 'process.exit(+process.versions.node.split(".")[0] >= 22 ? 0 : 1)' 2>/dev/null || code=1
  report $code "node 22+ ($(node --version 2>/dev/null || echo none))" "install Node 22 or newer"
  for bin in pnpm flock curl setsid; do
    code=0; command -v "$bin" >/dev/null || code=1
    report $code "$bin" "install ${bin}"
  done
  code=0; [[ -x node_modules/.bin/next ]] || code=1
  report $code "dependencies" "pnpm install --frozen-lockfile"
  code=0; chromium_installed || code=1
  report $code "Playwright's Chromium" "pnpm exec playwright install chromium"
  code=0; engine="$(container_engine)" || code=1
  report $code "container engine (${engine:-none})" "start Docker or install Podman (rootless, no daemon needed)"

  if command -v coti-data >/dev/null; then echo "ok: coti-data (up --data <n>)"
  else echo "note: coti-data is not installed; only \`up --data\` needs it"; fi

  if load_state; then
    if ! app_answers; then echo "app: started but not answering on ${PORT} (scripts/verify.sh down)"
    elif ! current; then echo "app: up with an old build (scripts/verify.sh up)"
    else echo "app: up at http://localhost:${PORT}${DATA:+ (--data ${DATA})}"; fi
  else
    echo "app: down"
  fi
  mkdir -p "$SCRATCH"
  if by_load; then
    echo "heavy jobs: shared by load with heavy (what is running: heavy --status)"
    flock -n "$TURN" true || echo "note: another command is using .next in this worktree; check, up, walk and e2e will wait"
  else
    echo "heavy jobs: one at a time (heavy is not installed)"
    flock -n "$LOCK" true || echo "note: another heavy job is running; check, test, up, walk and e2e will wait"
  fi
  [[ "$bad" -eq 0 ]] || { echo "status: failed" >&2; exit 1; }
  echo "status: ok"
}

run_check() {
  local code=0
  logged typecheck pnpm typecheck || code=1
  logged lint pnpm lint || code=1
  return "$code"
}

cmd_check() { need_dependencies; take_turn; run_heavy check run_check; }

cmd_test() {
  need_dependencies
  local files=("$@") type=unit-files # own name: a few files need less memory than the whole suite
  [[ $# -gt 0 ]] || files=(tests/unit) type=unit
  run_heavy "$type" logged unit pnpm exec vitest run "${files[@]}"
  grep -E '^ *(Test Files|Tests) ' "${DIR}/logs/unit.log" || true
}

run_build() {
  # NEXT_PUBLIC_* is baked in at build time: empty, so a key in .env does not send analytics.
  NEXT_PUBLIC_POSTHOG_KEY="" NEXT_TELEMETRY_DISABLED=1 pnpm build
}

print_app() {
  local owner="dueno-w0@ejemplo.mx" what="sample business and quotes"
  [[ -z "$DATA" ]] || owner="contratista1@example.com" what="copy shaped like production, plus ${DATA} made-up quotes"
  cat <<INFO
app: http://localhost:${PORT}
owner: ${owner} (${what})
sign-in code: request it in the app, then: curl -s 'http://localhost:$((PORT + 1001))/last?to=${owner}'
evidence: ${DIR}
INFO
}

cmd_up() {
  local data=""
  if [[ $# -gt 0 ]]; then
    [[ "$1" == --data ]] || fail "unknown option '$1' for up" "scripts/verify.sh up --data 300"
    [[ $# -eq 2 && "$2" =~ ^[0-9]{1,4}$ && $((10#$2)) -le 5000 ]] || fail "--data needs how many quotes to add, from 0 to 5000" "scripts/verify.sh up --data 300"
    data=$((10#$2))
    command -v coti-data >/dev/null || fail "--data needs \`coti-data\`, which is not installed on this machine" "scripts/verify.sh up (sample data)"
  fi
  need_dependencies
  take_turn
  local print engine
  print="$(fingerprint)"
  if load_state; then
    if app_answers && current && [[ "$DATA" == "$data" ]]; then echo "status: already up"; print_app; return; fi
    cmd_down
  fi
  engine="$(container_engine)" || fail "there is no container engine for Postgres" "start Docker or install Podman"
  chromium_installed || fail "Playwright's Chromium is missing" "pnpm exec playwright install chromium"
  if ! built "$print"; then
    run_heavy build logged build run_build || exit 1
    [[ "$(fingerprint)" == "$print" ]] || fail "the code changed during the build" "scripts/verify.sh up"
    stamp "$print" >.next/coti-verify-stamp
  fi

  # App on PORT; mail on +1000 (SMTP) and +1001 (HTTP), as in e2e/env.ts; Postgres on +2000. `e2e` uses PORT+2.
  local try
  PORT=""
  for try in {0..49}; do
    local p=$((20000 + ($(cksum <<<"$ROOT" | cut -d' ' -f1) + try) % 200 * 5))
    if port_free $p && port_free $((p + 1000)) && port_free $((p + 1001)) && port_free $((p + 2000)); then PORT=$p; break; fi
  done
  [[ -n "$PORT" ]] || fail "no free ports between 20000 and 22995" "stop what other tasks left up: scripts/verify.sh down in their worktree"
  DB_PORT=$((PORT + 2000)) ENGINE="$engine" FINGERPRINT="$print"
  DATA="$data" DATA_COPY="" DATA_URL=""
  # Own name, so it does not reset a copy that someone made by hand for the same task. Up to 41 characters.
  [[ -z "$DATA" ]] || DATA_COPY="verify-${TASK:0:23}-$(cksum <<<"$TASK" | cut -d' ' -f1)"
  mkdir -p "$RUN" "${DIR}/logs"
  printf '%s=%q\n' PORT "$PORT" DB_PORT "$DB_PORT" ENGINE "$ENGINE" FINGERPRINT "$FINGERPRINT" DATA "$DATA" DATA_COPY "$DATA_COPY" >"$STATE"
  echo "$TASK" >"$ACTIVE"
  # Anything that fails from here on leaves nothing running.
  # Silent: with a closed pipe, a message here would stop the cleanup.
  trap 'trap "" PIPE; cmd_down >/dev/null 2>&1' EXIT

  logged database "$engine" run -d --rm --name "$CONTAINER" -p "127.0.0.1:${DB_PORT}:5432" \
    -e POSTGRES_USER=coti -e POSTGRES_PASSWORD=coti -e POSTGRES_DB=coti "$DB_IMAGE" -c fsync=off 8>&-
  local ready=0
  for _ in {1..60}; do
    if "$engine" exec "$CONTAINER" pg_isready -q -h 127.0.0.1 -U coti 2>/dev/null; then ready=1; break; fi
    sleep 0.5
  done
  [[ $ready -eq 1 ]] || fail "Postgres did not start in 30s" "$engine logs ${CONTAINER}"
  if [[ -n "$DATA" ]]; then
    DATA_URL="$(coti-data new "$DATA_COPY" "$DATA" 8>&-)" || fail "coti-data could not make the copy" "read its message above"
    printf 'DATA_URL=%q\n' "$DATA_URL" >>"$STATE"
  else
    DATABASE_URL="$(database_url "$PORT")" logged create-db node e2e/create-db.mjs
  fi

  COTI_VERIFY_OWNER="$TASK" setsid node e2e/mail-server.mjs $((PORT + 1000)) $((PORT + 1001)) >"${DIR}/logs/mail.log" 2>&1 </dev/null 8>&- &
  COTI_VERIFY_OWNER="$TASK" setsid node e2e/verify/serve.mjs "$PORT" $((PORT + 1000)) "$(app_database)" >"${DIR}/logs/app.log" 2>&1 </dev/null 8>&- &
  local app=$!
  ready=0
  for _ in {1..120}; do
    if app_answers; then ready=1; break; fi
    kill -0 "$app" 2>/dev/null || break
    sleep 0.5
  done
  [[ $ready -eq 1 ]] || { rm -f .next/coti-verify-stamp; tail -n 20 "${DIR}/logs/app.log" >&2; fail "the app did not start" "read ${DIR}/logs/app.log; the next \`up\` builds again"; }
  [[ -n "$DATA" ]] || run_job e2e logged seed walkthrough seed.spec.ts
  trap - EXIT
  echo "status: up"
  print_app
}

cmd_walk() {
  take_turn
  need_app
  local specs=("$@")
  if [[ $# -eq 0 ]]; then
    specs=(walk.spec.ts)
    rm -rf "${DIR}/captures" # captures of an earlier run must not pass for new ones
  fi
  mkdir -p "${DIR}/captures"
  local code=0
  run_heavy e2e walkthrough "${specs[@]}" || code=$?
  echo "captures: ${DIR}/captures ($(find "${DIR}/captures" -name '*.png' | wc -l))"
  [[ $code -eq 0 ]] || fail "the walkthrough failed" "look at ${DIR}/failures and ${DIR}/logs/app.log"
  echo "status: ok (now open the captures and look at them)"
}

# Turns bare words (e.g. `extras`, `quote.spec.ts:149`) into spec paths inside e2e/, so Playwright
# cannot match them against the worktree's folder name and run the whole suite.
resolve_e2e_args() {
  E2E_ARGS=()
  local specs=() spec name base loc matches=() after_dash=0 expect_value=0 arg
  while IFS= read -r spec; do specs+=("$spec"); done < <(find e2e -path e2e/verify -prune -o -name '*.spec.ts' -print | LC_ALL=C sort)

  while [[ $# -gt 0 ]]; do
    arg="$1"
    shift

    if [[ $expect_value -eq 1 ]]; then
      E2E_ARGS+=("$arg")
      expect_value=0
      continue
    fi

    if [[ $after_dash -eq 0 ]]; then
      if [[ "$arg" == "--" ]]; then
        E2E_ARGS+=("$arg")
        after_dash=1
        continue
      fi
      case "$arg" in
        -c | --config | -g | --grep | -G | --grep-invert | -j | --workers | \
        --add-reporter | --browser | --global-timeout | --last-failed-file | \
        --max-failures | --output | --project | --repeat-each | --reporter | \
        --retries | --run-agents | --shard | --test-list | --test-list-invert | \
        --timeout | --trace | --tsconfig | --ui-host | --ui-port | \
        --update-source-method)
          E2E_ARGS+=("$arg")
          expect_value=1
          continue
          ;;
        --debug)
          E2E_ARGS+=("$arg")
          if [[ $# -gt 0 && ("$1" == "inspector" || "$1" == "cli") ]]; then
            E2E_ARGS+=("$1")
            shift
          fi
          continue
          ;;
        -u | --update-snapshots)
          E2E_ARGS+=("$arg")
          if [[ $# -gt 0 && ("$1" == "all" || "$1" == "changed" || "$1" == "missing" || "$1" == "none" || "$1" == "default") ]]; then
            E2E_ARGS+=("$1")
            shift
          fi
          continue
          ;;
        --shuffle)
          E2E_ARGS+=("$arg")
          if [[ $# -gt 0 && "$1" =~ ^[0-9]+$ ]]; then
            E2E_ARGS+=("$1")
            shift
          fi
          continue
          ;;
        -*)
          E2E_ARGS+=("$arg")
          continue
          ;;
      esac
    fi

    if [[ "$arg" == */* ]]; then
      E2E_ARGS+=("$arg")
      continue
    fi

    base="$arg"
    loc=""
    if [[ "$arg" =~ ^(.+)(:[0-9]+(:[0-9]+)?)$ ]]; then
      base="${BASH_REMATCH[1]}"
      loc="${BASH_REMATCH[2]}"
    fi
    [[ -n "$base" ]] || fail "empty spec filter" "scripts/verify.sh e2e e2e/client.spec.ts --project=mobile"

    if [[ -f "e2e/${base}" ]]; then
      E2E_ARGS+=("e2e/${base}${loc}")
      continue
    fi
    if [[ -n "$loc" && -f "e2e/${base}.spec.ts" ]]; then
      E2E_ARGS+=("e2e/${base}.spec.ts${loc}")
      continue
    fi

    matches=()
    for spec in "${specs[@]}"; do
      name="${spec#e2e/}"
      if [[ "$name" == *"$base"* ]]; then
        matches+=("${spec}${loc}")
      fi
    done

    [[ ${#matches[@]} -gt 0 ]] || fail "no spec in e2e/ matches '${arg}'" "available specs: ls e2e/*.spec.ts"
    if [[ -n "$loc" && ${#matches[@]} -gt 1 ]]; then
      fail "'${arg}' matches more than one spec (${matches[*]}); pass the file path for a line number" "scripts/verify.sh e2e e2e/quote.spec.ts:149"
    fi
    E2E_ARGS+=("${matches[@]}")
  done
}

cmd_e2e() {
  [[ $# -gt 0 ]] || fail "say which spec to run" "scripts/verify.sh e2e e2e/client.spec.ts --project=mobile"
  local E2E_ARGS=()
  resolve_e2e_args "$@"
  take_turn
  need_app
  local port=$((PORT + 2)) code=0
  COTI_VERIFY_OWNER="$TASK" E2E_PREBUILT=1 E2E_PORT="$port" E2E_DATABASE_URL="$(database_url "$port")" \
    run_heavy e2e pnpm exec playwright test --reporter=list --output "${DIR}/failures-e2e" "${E2E_ARGS[@]}" || code=$?
  [[ $code -eq 0 ]] || fail "e2e failed" "read the output above; traces, if any, are in ${DIR}/failures-e2e"
  echo "status: ok"
}

cmd_down() {
  if ! load_state; then echo "status: already down"; return; fi
  stop_owned
  "$ENGINE" rm -f -v "$CONTAINER" >/dev/null 2>&1 || true
  if "$ENGINE" container inspect "$CONTAINER" >/dev/null 2>&1; then
    fail "the container ${CONTAINER} is still there" "${ENGINE} rm -f ${CONTAINER}"
  fi
  local p
  for p in "$PORT" $((PORT + 1000)) "$DB_PORT"; do
    port_free "$p" || fail "port ${p} is still in use" "see who has it: ss -ltnp 'sport = :${p}'"
  done
  if [[ -n "$DATA_COPY" ]]; then
    coti-data delete "$DATA_COPY" || fail "the copy of --data is still there" "coti-data delete ${DATA_COPY}"
  fi
  rm -rf "$RUN" "$ACTIVE"
  echo "status: down (evidence stays in ${DIR})"
}

cmd_clean() {
  case "${1:-}" in
    "") ;;
    --dry-run) if [[ -d "$DIR" ]]; then echo "would-remove: ${DIR}"; else echo "status: nothing to remove"; fi; return ;;
    *) fail "unknown option '$1' for clean" "scripts/verify.sh clean [--dry-run]" ;;
  esac
  [[ ! -f "$STATE" ]] || fail "the app is still up" "scripts/verify.sh down"
  [[ -d "$DIR" ]] || { echo "status: nothing to remove"; return; }
  rm -rf "$DIR"
  echo "removed: ${DIR}"
}

cmd="${1:-help}"
shift || true
case "$cmd" in
  doctor | check | test | up | walk | e2e | down | clean)
    case "${1:-}" in
      -h | --help) help_for "$cmd"; exit 0 ;;
    esac
    ;;
esac
case "$cmd" in
  doctor | check | down) [[ $# -eq 0 ]] || fail "'$cmd' takes no arguments" "scripts/verify.sh help" ;;
esac
case "$cmd" in
  -h | --help | help) usage ;;
  doctor | check | test | up | walk | e2e | down | clean) mkdir -p "$SCRATCH"; "cmd_$cmd" "$@" ;;
  *) fail "unknown command '$cmd'" "scripts/verify.sh help" ;;
esac
