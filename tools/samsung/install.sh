#!/bin/bash
# Build, sign, register and install a Samsung app on a TV in Developer mode, then start it.
#   tools/samsung/install.sh <mymovie|kinogo> <tv-ip> <certificate-profile> [--debug <pc-ip>:<port>]
# The certificate profile is a Samsung one made for that TV (VS Code: "Tizen: Create Certificate").
# 2017-2018 TVs (Tizen 4.0 and older) only accept apps after the certificate's device profile has been
# copied onto the TV (what Samsung's Device Manager calls "Permit to install applications"); this
# script does that before every install.
set -e
APP=$1; TV=$2; PROFILE=$3; shift 3
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
SDB=${SDB:-/c/tizen-studio2/tools/sdb.exe}
TZ="$(cygpath -w "$HOME/.tizen-extension-platform/server/sdktools/data/tools/ide/bin/tizen.bat")"
case "$APP" in
  mymovie) node "$ROOT/tools/samsung/build.js" "$@"; DIR="$ROOT/samsung/build"; WGT=MyMovie.wgt; ID=MyMovieTV1.MyMovie ;;
  kinogo)  node "$ROOT/tools/samsung/build-kinogo.js" "$@"; DIR="$ROOT/samsung/kinogo/build"; WGT=Kinogo.wgt; ID=KinogoTV01.Kinogo ;;
  *) echo "app: mymovie or kinogo"; exit 1 ;;
esac
T="$TV:26101"
$SDB connect "$TV" | tail -1
cmd //c "$TZ" package -t wgt -s "$PROFILE" -- "$(cygpath -w "$DIR")" | grep -i -E "error|location"
MSYS_NO_PATHCONV=1 $SDB -s "$T" push "$(cygpath -w "$HOME/SamsungCertificate/$PROFILE/device-profile.xml")" /home/owner/share/tmp/sdk_tools/device-profile.xml | tail -1
cmd //c "$TZ" install -n "$WGT" -s "$T" -- "$(cygpath -w "$DIR")" | grep -E "install (completed|failed)|Failed"
cmd //c "$TZ" run -p "$ID" -s "$T" | grep -i -E "launched|fail"
