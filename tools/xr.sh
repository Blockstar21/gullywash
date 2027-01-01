#!/bin/sh
# the pretend headset test, with a Quest's settings: sh tools/xr.sh
cd "$(dirname "$0")/.."; INIT="$(cat tools/xr-init.js)" Q=${Q:-low} UA="Mozilla/5.0 (X11; Linux x86_64; ${MODEL:-Quest 3}) AppleWebKit/537.36 (KHTML, like Gecko) OculusBrowser/35.0 Chrome/130.0 VR Safari/537.36" timeout 170 node tools/play.mjs tools/xr.mjs 2>&1
