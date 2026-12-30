#!/bin/bash
# the results of a run on a branch of their own (the newest replaces the last)
cd "$1" || exit 0; for f in *.png; do [ -f "$f" ] || continue; sips -s format jpeg -s formatOptions 82 "$f" --out "${f%.png}.jpg" > /dev/null 2>&1; [ -s "${f%.png}.jpg" ] && rm "$f"; done
# (what stopped in Safari, if anything did: the Mac's own crash reports)
for f in "$HOME"/Library/Logs/DiagnosticReports/*.ips /Library/Logs/DiagnosticReports/*.ips; do [ -f "$f" ] && cp "$f" "crash-$(basename "$f" | tr ' ' '_')" 2>/dev/null; done; ls -la "$HOME"/Library/Logs/DiagnosticReports /Library/Logs/DiagnosticReports > crashes.txt 2>&1
rm -rf .git; git init -q; git config user.name "Safari check"; git config user.email "noreply@anthropic.com"; git add -A; git commit -q -m "Results of run $GITHUB_RUN_ID"; git push -q -f "https://x-access-token:$TOKEN@github.com/$GITHUB_REPOSITORY" HEAD:refs/heads/$2
