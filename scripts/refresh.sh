#!/bin/bash
# One command to re-check every card against its bank's page and publish the result.
# 1 audit every card -> 2 take off cards the bank clearly stopped; mark doubtful ones (warning shown, never shortlisted)
# 3 rebuild the site data and Aparna's knowledge base -> 4 copy to the Kosha site folder.
# Publishing (git push) and uploading the knowledge base to Sarvam stay manual, so a person reads the report first.
set -e
cd "$(dirname "$0")/.."
python3 -I scripts/audit_cards.py > data/audit-report.txt
python3 -I scripts/apply_audit.py | tee data/refresh-report.txt
python3 -I scripts/build_marketplace.py | grep -E "^total|left off|unconfirmed" | tee -a data/refresh-report.txt
python3 -I scripts/build_compare_kb.py | tee -a data/refresh-report.txt
cp sarvam/knowledge-base.md ~/Desktop/card-compare-knowledge-base.md
./scripts/export_to_kosha.sh >/dev/null
echo "Fee mismatches and other flags for a person to read: data/audit-report.txt"
echo "If anything was taken off or marked doubtful: commit, push the Kosha repo, and re-upload ~/Desktop/card-compare-knowledge-base.md to Sarvam."
