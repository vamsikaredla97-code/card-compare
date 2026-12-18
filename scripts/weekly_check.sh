#!/bin/bash
# Weekly re-check (run by launchd every Monday). REPORT ONLY: changes nothing on the site, in the data, or on Sarvam.
# Writes checks/YYYY-MM-DD.txt and shows a Mac notification with what changed.
cd "$(dirname "$0")/.."
export PATH="/usr/bin:/bin:/usr/local/bin:/opt/homebrew/bin:$PATH"
d=$(date +%F); mkdir -p checks; out="checks/$d.txt"
cp data/audit.json "checks/.audit-before.json" 2>/dev/null
{ python3 -I scripts/audit_cards.py | head -3; echo; python3 -I scripts/apply_audit.py --dry-run; } > "$out" 2>&1
cp checks/.audit-before.json data/audit.json 2>/dev/null   # leave the repo's audit file as it was
off=$(grep -o 'WOULD TAKE OFF (bank says it has stopped): [0-9]*' "$out" | grep -o '[0-9]*$')
dbt=$(grep -o 'NEWLY DOUBTFUL[^:]*: [0-9]*' "$out" | grep -o '[0-9]*$')
if [ -z "$off" ]; then msg="The check didn't finish. See card-compare/$out"
elif [ "$off" = 0 ] && [ "$dbt" = 0 ]; then msg="All cards still on sale. Nothing to do."
else msg="$off card(s) the bank stopped, $dbt doubtful. Open card-compare/$out, then ask Claude to apply it."; fi
osascript -e "display notification \"$msg\" with title \"Card Compare weekly check\"" 2>/dev/null
echo "$msg" >> "$out"
