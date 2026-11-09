#!/usr/bin/env bash
# 把 PNG 序列帧编码成带 alpha 的循环 WebM（VP9 / yuva420p）
#
# 用法：
#   ./encode-loop.sh <帧目录> <输出.webm> [fps] [crf]
#   ./encode-loop.sh frames/work out/work.webm 30 28
#
# 帧目录里必须是 0001.png、0002.png… 连续编号，尺寸一致，带 alpha 通道。
#
# 为什么不用 MP4：H.264 不支持 alpha，Chromium 的 <video> 只认
# VP9 / AV1 的 WebM 才能透出背景。

set -euo pipefail

FRAMES="${1:-}"
OUT="${2:-}"
FPS="${3:-30}"
CRF="${4:-28}"
FFMPEG="${FFMPEG:-ffmpeg}"

if [ -z "$FRAMES" ] || [ -z "$OUT" ]; then
  echo "用法: $(basename "$0") <帧目录> <输出.webm> [fps] [crf]" >&2
  exit 1
fi

[ -d "$FRAMES" ] || { echo "帧目录不存在: $FRAMES" >&2; exit 1; }
command -v "$FFMPEG" >/dev/null 2>&1 || { echo "找不到 ffmpeg，可用 FFMPEG=/path/to/ffmpeg 指定" >&2; exit 1; }

COUNT=$(find "$FRAMES" -maxdepth 1 -name '*.png' -type f | wc -l | tr -d ' ')
[ "$COUNT" -gt 0 ] || { echo "帧目录里没有 PNG: $FRAMES" >&2; exit 1; }

echo "编码 $COUNT 帧 → $OUT  (fps=$FPS, crf=$CRF)"

# -auto-alt-ref 0 必须开：VP9 的 alternate reference 帧会破坏 alpha 通道
# alpha_mode 只是给播放器的提示标签，真正决定透明的是 yuva420p 本身
"$FFMPEG" -hide_banner -y \
  -framerate "$FPS" -i "$FRAMES/%04d.png" \
  -c:v libvpx-vp9 -pix_fmt yuva420p \
  -b:v 0 -crf "$CRF" \
  -auto-alt-ref 0 -row-mt 1 \
  -metadata:s:v:0 alpha_mode=1 \
  -an "$OUT"

SIZE=$(du -h "$OUT" | cut -f1)
echo "完成：$OUT ($SIZE)"

# 顺手跑一遍验收
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
if command -v node >/dev/null 2>&1; then
  echo
  node "$SCRIPT_DIR/check-loop.js" "$OUT" --fps "$FPS" || exit 1
fi
