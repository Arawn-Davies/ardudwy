#!/bin/sh
# Run a command again and again until it succeeds (a long download that resumes from what it has kept: a dropped
# connection or a refusal is waited out, never left as a failure). Each failed run is logged with its exit status
# and the end of its output; gives up after MAX runs (default 200), or at once on status 3 (the pipeline's "this
# won't change on another run": ardudwy_pipeline/__main__.py EXIT_FIXED).
#   scripts/until-done.sh LOG -- command args...
set -u
log=$1; shift; [ "$1" = "--" ] && shift
max=${MAX:-200}
n=1
while :; do
  echo "== run $n: $(date '+%Y-%m-%d %H:%M:%S') $*" >> "$log"
  "$@" >> "$log.run" 2>&1
  status=$?
  if [ $status -eq 0 ]; then
    tail -5 "$log.run" >> "$log"; echo "== done after $n run(s)" >> "$log"; rm -f "$log.run"; exit 0
  fi
  { echo "== run $n failed ($status):"; grep -v "May be caused by" "$log.run" | tail -8; } >> "$log"
  rm -f "$log.run"
  # 3: the pipeline's "the same next time" (a mistake in the code or the data, a world over budget): not retried
  [ $status -eq 3 ] && { echo "== stopped: that failure won't change on another run" >> "$log"; exit 3; }
  [ $n -ge "$max" ] && { echo "== gave up after $n runs" >> "$log"; exit 1; }
  n=$((n + 1))
  sleep 60
done
