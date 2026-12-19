#!/bin/sh
# Publishes Card Compare to its hosting project (a Vercel project shared with an earlier prototype), served at /cardcompare.
# Copies site files into the hosting folder and points their absolute paths there. The hosting project serves site/api/.
set -e
SRC="$(cd "$(dirname "$0")/.." && pwd)/site"
DST="$(cd "$(dirname "$0")/../../credit-card-voice-agent/site" && pwd)/cardcompare"
mkdir -p "$DST"
for f in index.html leads.html architecture.html hub.css theme.css marketplace.js flows.js chat.js call.js; do cp "$SRC/$f" "$DST/$f"; done
sed -i '' -e 's#"/hub.css"#"/cardcompare/hub.css"#; s#"/theme.css"#"/cardcompare/theme.css"#; s#"/marketplace.js"#"/cardcompare/marketplace.js"#; s#"/flows.js"#"/cardcompare/flows.js"#; s#"/chat.js"#"/cardcompare/chat.js"#' "$DST/index.html"
sed -i '' -e "s#from '/call.js'#from '/cardcompare/call.js'#" "$DST/flows.js" "$DST/chat.js"
grep -n "cardcompare" "$DST/index.html" "$DST/flows.js" "$DST/chat.js" | head
