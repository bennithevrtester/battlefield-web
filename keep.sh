#!/bin/bash
# the results of a run on a branch of their own (the newest replaces the last)
cd "$1" || exit 0; for f in *.png; do [ -f "$f" ] || continue; sips -s format jpeg -s formatOptions 82 "$f" --out "${f%.png}.jpg" > /dev/null 2>&1; [ -s "${f%.png}.jpg" ] && rm "$f"; done
# (what stopped in Safari, if anything did: the Mac's own crash reports)
for f in "$HOME"/Library/Logs/DiagnosticReports/*.ips /Library/Logs/DiagnosticReports/*.ips; do [ -f "$f" ] && cp "$f" "crash-$(basename "$f" | tr ' ' '_')" 2>/dev/null; done; ls -la "$HOME"/Library/Logs/DiagnosticReports /Library/Logs/DiagnosticReports > crashes.txt 2>&1
# (and what WebKit itself wrote into the Mac's log: why did its graphics process end?)
log show --last 75m --style compact --predicate 'eventMessage CONTAINS[c] "GPUProcess" OR eventMessage CONTAINS[c] "gpuProcessExited" OR eventMessage CONTAINS[c] "unresponsive" OR eventMessage CONTAINS[c] "memory limit" OR eventMessage CONTAINS[c] "jetsam" OR (eventMessage CONTAINS "WebKit.GPU" AND (eventMessage CONTAINS "exited" OR eventMessage CONTAINS "SIG" OR eventMessage CONTAINS "crash" OR eventMessage CONTAINS "termin"))' 2>/dev/null | cut -c1-400 | tail -600 > log-webkit.txt
log show --last 75m --style compact --predicate 'process == "com.apple.WebKit.GPU" AND (messageType == error OR messageType == fault)' 2>/dev/null | cut -c1-400 | tail -400 > log-gpu.txt
rm -rf .git; git init -q; git config user.name "Safari check"; git config user.email "noreply@anthropic.com"; git add -A; git commit -q -m "Results of run $GITHUB_RUN_ID"; git push -q -f "https://x-access-token:$TOKEN@github.com/$GITHUB_REPOSITORY" HEAD:refs/heads/$2
