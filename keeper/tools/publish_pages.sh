#!/bin/sh
# Builds KEEPER and puts it in the keeper/ folder of the gh-pages branch.
# Everything else on that branch (Stockholms ölkarta) is left alone.
# Supabase values come from .env or the environment; without them only the demo works.
set -e
cd "$(dirname "$0")/.."
npm run build
git fetch origin gh-pages
tree=$(mktemp -d)
git worktree add --detach "$tree" FETCH_HEAD
trap 'git worktree remove --force "$tree"' EXIT
rm -rf "$tree/keeper"
cp -R dist "$tree/keeper"
cd "$tree"
git add -A keeper
git diff --cached --quiet && { echo "Nothing changed."; exit 0; }
git commit -m "Publish KEEPER"
git push origin HEAD:gh-pages
