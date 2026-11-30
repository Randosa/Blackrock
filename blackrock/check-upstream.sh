#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
source blackrock/upstream.env

release=$(curl --fail --location --silent --show-error --retry 3 --max-time 60 \
  'https://gitlab.com/api/v4/projects/ironfox-oss%2FIronFox/releases/permalink/latest')
read -r latest revision < <(jq -er '[.tag_name, .commit.id] | @tsv' <<< "$release")
[[ "$latest" =~ ^v[0-9]+(\.[0-9]+)+$ && "$revision" =~ ^[a-f0-9]{40}$ ]]
mirror=$(git ls-remote --tags https://github.com/ironfox-oss/IronFox.git \
  "refs/tags/$latest" "refs/tags/$latest^{}" | tail -1 | cut -f1)
[[ "$revision" == "$mirror" ]] || { echo "Official release and GitHub mirror disagree."; exit 1; }
if [[ "$latest $revision" != "$BLACKROCK_IRONFOX_TAG $BLACKROCK_IRONFOX_COMMIT" ]]; then
  echo "Review upstream release $latest ($revision). Current base is $BLACKROCK_IRONFOX_TAG."
  exit 1
fi
echo "The pinned IronFox release is current ($latest, $revision)."
