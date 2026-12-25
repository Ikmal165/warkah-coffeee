#!/usr/bin/env bash
# Stitch every guest video into ONE "moments" video for the couple (run on your laptop; needs ffmpeg).
#
#   1. Open the event folder in Google Drive, right-click > Download (it arrives as a zip), unzip it.
#   2. bash tools/compile.sh ~/Downloads/demo moments.mp4
#
# Options (put them BEFORE the folder):
#   -t "Aiman & Sofea"     title card at the start (couple's names)
#   -s "23 November 2026"  second line on the title card
#   -n                     show each guest's name at the bottom of their clip
#   -d 3                   title card length in seconds (default 3)
# After the folder: [output.mp4] [WIDTHxHEIGHT]
#   720x1280 (portrait, default: phones)   1280x720 (landscape)   1080x1920 (full-HD portrait, slower)
#
# Example:
#   bash tools/compile.sh -t "Aiman & Sofea" -s "23 November 2026" -n ~/Downloads/demo moments.mp4
#
# Files are named YYYYMMDD-HHMMSS_guest_id.ext, so sorting by name = the order they were recorded,
# whatever the format (iPhone: mp4/mov, some Android phones: webm).
# Different shapes get black bars, clips with no sound get silence, and volume is levelled.
set -euo pipefail

TITLE=""; SUB=""; NAMES=0; TLEN=3
while getopts "t:s:nd:" o; do
  case "$o" in
    t) TITLE="$OPTARG";; s) SUB="$OPTARG";; n) NAMES=1;; d) TLEN="$OPTARG";;
    *) echo "usage: compile.sh [-t title] [-s subtitle] [-n] [-d seconds] <input-folder> [output.mp4] [WIDTHxHEIGHT]"; exit 1;;
  esac
done
shift $((OPTIND-1))

IN="${1:?usage: compile.sh [-t title] [-s subtitle] [-n] [-d seconds] <input-folder> [output.mp4] [WIDTHxHEIGHT]}"
OUT="${2:-moments.mp4}"
SIZE="${3:-720x1280}"
case "$SIZE" in [0-9]*x[0-9]*) ;; *) echo "Size must look like 720x1280"; exit 1;; esac
case "$TLEN" in ''|*[!0-9.]*) echo "-d must be a number"; exit 1;; esac
W="${SIZE%x*}"; H="${SIZE#*x}"

command -v ffmpeg  >/dev/null || { echo "ffmpeg not found (brew install ffmpeg / apt install ffmpeg)"; exit 1; }
command -v ffprobe >/dev/null || { echo "ffprobe not found (it ships with ffmpeg)"; exit 1; }
[ -d "$IN" ] || { echo "Folder not found: $IN"; exit 1; }

# Text needs a font file. Set FONT=/path/to/font.ttf to choose your own.
FONT="${FONT:-}"
if [ -z "$FONT" ]; then
  for f in "$(fc-match -f '%{file}' 'sans:bold' 2>/dev/null || true)" \
           /System/Library/Fonts/Supplemental/Arial\ Bold.ttf /System/Library/Fonts/Helvetica.ttc \
           /Library/Fonts/Arial.ttf /usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf "C:/Windows/Fonts/arialbd.ttf"; do
    if [ -n "$f" ] && [ -f "$f" ]; then FONT="$f"; break; fi
  done
fi
CAN_TEXT=1
FILTERS="$(ffmpeg -hide_banner -filters 2>/dev/null || true)"   # not piped straight into grep -q: that breaks under pipefail
if [ -z "$FONT" ] || ! grep -q drawtext <<<"$FILTERS"; then
  CAN_TEXT=0
  if [ -n "$TITLE" ] || [ "$NAMES" = 1 ]; then echo "Note: no usable font/drawtext found, skipping title card and name captions (set FONT=/path/to/font.ttf)."; fi
fi

TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
: > "$TMP/list.txt"

VF="scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=30,format=yuv420p"
ENC=(-c:v libx264 -preset veryfast -crf 22 -c:a aac -ar 48000 -ac 2 -movflags +faststart)
FS=$((H / 28)); [ "$FS" -lt 18 ] && FS=18       # caption size follows the video height

# ---- title card ----
if [ "$CAN_TEXT" = 1 ] && [ -n "$TITLE" ]; then
  printf '%s' "$TITLE" > "$TMP/t1.txt"; printf '%s' "$SUB" > "$TMP/t2.txt"
  TF1=$((H / 14)); TF2=$((H / 32))
  DT="drawtext=fontfile='$FONT':textfile='$TMP/t1.txt':fontcolor=0x3b2a20:fontsize=${TF1}:x=(w-text_w)/2:y=(h/2-text_h)"
  if [ -n "$SUB" ]; then DT="$DT,drawtext=fontfile='$FONT':textfile='$TMP/t2.txt':fontcolor=0xb0763b:fontsize=${TF2}:x=(w-text_w)/2:y=(h/2+${TF2})"; fi
  ffmpeg -nostdin -y -loglevel error -f lavfi -i "color=c=0xf6efe6:s=${W}x${H}:r=30:d=${TLEN}" -f lavfi -i "anullsrc=r=48000:cl=stereo" \
    -t "$TLEN" -vf "${DT},setsar=1,format=yuv420p" "${ENC[@]}" "$TMP/0000.mp4"
  echo "file '$TMP/0000.mp4'" >> "$TMP/list.txt"
fi

# ---- clips ----
i=0; skipped=0
while IFS= read -r f; do
  if [ -z "$(ffprobe -v error -select_streams v:0 -show_entries stream=codec_type -of csv=p=0 "$f" 2>/dev/null)" ]; then
    echo "skip (not a readable video): $(basename "$f")"; skipped=$((skipped+1)); continue
  fi
  i=$((i+1)); n=$(printf '%04d' "$i")
  echo "[$i] $(basename "$f")"
  CLIPVF="$VF"
  if [ "$CAN_TEXT" = 1 ] && [ "$NAMES" = 1 ]; then
    # name = the part between the timestamp and the 8-character id: 20261123-190001_Kak_Long_ab12cd34.mp4 -> "Kak Long"
    base="$(basename "$f")"; base="${base%.*}"
    nm="${base#*_}"; nm="${nm%_*}"; nm="${nm//_/ }"
    if [ -n "$nm" ] && [ "$nm" != "guest" ] && [ "$nm" != "$base" ]; then
      printf '%s' "$nm" > "$TMP/n$n.txt"
      CLIPVF="$VF,drawtext=fontfile='$FONT':textfile='$TMP/n$n.txt':fontcolor=white:fontsize=${FS}:borderw=3:bordercolor=black@0.7:x=(w-text_w)/2:y=h-text_h-${FS}*2"
    fi
  fi
  if [ -n "$(ffprobe -v error -select_streams a:0 -show_entries stream=codec_type -of csv=p=0 "$f" 2>/dev/null)" ]; then
    ffmpeg -nostdin -y -loglevel error -i "$f" -vf "$CLIPVF" -af "aresample=48000,loudnorm=I=-16:TP=-1.5" "${ENC[@]}" "$TMP/$n.mp4"
  else
    ffmpeg -nostdin -y -loglevel error -i "$f" -f lavfi -i "anullsrc=r=48000:cl=stereo" -shortest -vf "$CLIPVF" "${ENC[@]}" "$TMP/$n.mp4"
  fi
  echo "file '$TMP/$n.mp4'" >> "$TMP/list.txt"
done < <(find "$IN" -maxdepth 2 -type f \( -iname '*.mp4' -o -iname '*.mov' -o -iname '*.webm' -o -iname '*.m4v' \) | LC_ALL=C sort)

[ "$i" -gt 0 ] || { echo "No videos found in $IN"; exit 1; }

ffmpeg -nostdin -y -loglevel error -f concat -safe 0 -i "$TMP/list.txt" -c copy "$OUT"
msg="$i clips"
if [ "$skipped" -gt 0 ]; then msg="$msg, $skipped skipped"; fi
echo "Done: $OUT ($msg)"
