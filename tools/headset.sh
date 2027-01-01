#!/bin/sh
# cost and looks of a headset frame: TAG=name [MODEL='Quest 3'] sh tools/headset.sh   (MODEL 'Quest' is the first one)
cd "$(dirname "$0")/.."; INIT="$(cat tools/xr-init.js)" UA="Mozilla/5.0 (X11; Linux x86_64; ${MODEL:-Quest}) AppleWebKit/537.36 (KHTML, like Gecko) OculusBrowser/${OB:-23.2}.0 Chrome/104.0 VR Safari/537.36" timeout ${TMO:-240} node tools/play.mjs tools/headset.mjs 2>&1
