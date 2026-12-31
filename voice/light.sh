#!/bin/bash
# Gets the light voices, the ones for phones: Phonon 31m by Gradium (Apache 2.0), from the release on their GitHub page.
# Leaves them in out/people, where dev/site.mjs looks. Needs curl and Python with numpy, coremltools and gguf.
set -euo pipefail
cd "$(dirname "$0")/.."
GET=out/get F=phonon-31m-en-coreml.zip
mkdir -p $GET
[ -s $GET/$F ] || { curl -fsSL --retry 3 -o $GET/$F.part https://github.com/gradium-ai/xn-ptts/releases/download/v0.7.0/$F && mv $GET/$F.part $GET/$F; }
echo "058cde756a5e67bcdb986e7c45fe431d41a1a9073e68aabae314c80631a34b76  $GET/$F" | sha256sum -c
python3 voice/light.py $GET/$F out/people
