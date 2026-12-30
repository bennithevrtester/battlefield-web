#!/bin/bash
# the results of a run on a branch of their own (the newest replaces the last)
cd "$1" || exit 0; for f in *.png; do [ -f "$f" ] || continue; sips -s format jpeg -s formatOptions 82 "$f" --out "${f%.png}.jpg" > /dev/null 2>&1; [ -s "${f%.png}.jpg" ] && rm "$f"; done
rm -rf .git; git init -q; git config user.name "Safari check"; git config user.email "noreply@anthropic.com"; git add -A; git commit -q -m "Results of run $GITHUB_RUN_ID"; git push -q -f "https://x-access-token:$TOKEN@github.com/$GITHUB_REPOSITORY" HEAD:refs/heads/$2
