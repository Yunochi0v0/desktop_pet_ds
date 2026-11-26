#!/usr/bin/env python3
"""Build workbench animation spritesheets + manifest from 素材/像素动画.

The source folder is read-only. Output goes to src/hall/assets/anim/:
  team/{idle,work,terminal,approval}.webp
  ds/{idle,work,approval}.webp
  kimi/{idle,work,approval}.webp
  glm/{idle,work,approval}.webp
  manifest.json
  manifest.js   (same object as window.WB_ANIM_MANIFEST, for file:// pages)

Requires Pillow (`python3 -m pip install pillow`).

Rules follow 素材/Prompt-Pet-多模型多角色-实现提示词.md §8.5:
- single clips add the first frame at the end (seamless loop)
- team clips already have first == last
- work <-> terminal shared W0 is preserved (both start/end on W0)
- approval overlays stay baked (frames-clean is a later task)
"""

from __future__ import annotations

import json
from pathlib import Path

from PIL import Image, ImageSequence

HOME = Path.home()
SRC = HOME / "Desktop" / "素材" / "像素动画"
ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "src" / "hall" / "assets" / "anim"

FRAME_W, FRAME_H = 1280, 720


def png_frames(directory: Path) -> list[Image.Image]:
    files = sorted(directory.glob("*.png"))
    if not files:
        raise SystemExit(f"no frames: {directory}")
    frames = [Image.open(p).convert("RGB") for p in files]
    for frame in frames:
        if frame.size != (FRAME_W, FRAME_H):
            raise SystemExit(f"bad frame size {frame.size}: {directory}")
    return frames


def gif_frames(path: Path) -> list[Image.Image]:
    image = Image.open(path)
    frames = [frame.convert("RGB").copy() for frame in ImageSequence.Iterator(image)]
    for frame in frames:
        if frame.size != (FRAME_W, FRAME_H):
            raise SystemExit(f"bad frame size {frame.size}: {path}")
    return frames


def looped(frames: list[Image.Image], durations: list[int]) -> tuple[list[Image.Image], list[int]]:
    """Append the first frame so the last -> first loop has no jump."""
    if len(durations) != len(frames):
        raise SystemExit("duration/frame count mismatch")
    return frames + [frames[0].copy()], durations + [durations[-1]]


def alternating(key: int, mid: int, count: int) -> list[int]:
    return [key if i % 2 == 0 else mid for i in range(count)]


def sheet(frames: list[Image.Image], target: Path) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    canvas = Image.new("RGB", (FRAME_W * len(frames), FRAME_H))
    for i, frame in enumerate(frames):
        canvas.paste(frame, (i * FRAME_W, 0))
    # Pixel art: lossless WebP is both smaller and cleaner than q=90.
    canvas.save(target, "WEBP", lossless=True, method=6)


def clip(sheet_rel: str, state: str, frames: list[Image.Image], ms: list[int]) -> dict:
    if len(ms) != len(frames):
        raise SystemExit(f"{sheet_rel}: {len(frames)} frames but {len(ms)} durations")
    same = frames[0].tobytes() == frames[-1].tobytes()
    return {
        "state": state,
        "sheet": sheet_rel,
        "frames": len(frames),
        "ms": ms,
        "loop": True,
        "firstLastSame": same,
        "overlay": False,
    }


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    clips: dict[str, dict[str, dict]] = {}

    # ---- team: living room, first == last in source -------------------------
    team_specs = [
        ("idle", SRC / "客厅" / "待机" / "frames", [220] * 8),
        ("work", SRC / "客厅" / "工作" / "frames", [240] * 8),
        ("terminal", SRC / "客厅" / "DS看终端" / "frames", [240] * 8),
        ("approval", SRC / "客厅" / "批准" / "frames", [260] * 10),
    ]
    clips["team"] = {}
    for state, directory, ms in team_specs:
        frames = png_frames(directory)
        rel = f"team/{state}.webp"
        sheet(frames, OUT / rel)
        clips["team"][state] = clip(rel, state, frames, ms)
        print(f"team/{state}: {len(frames)} frames")

    # ---- single DS: final GIF has the full 8/8/10 sequence ------------------
    ds_specs = [
        ("idle", "ds-idle-final.gif", alternating(360, 180, 8)),
        ("work", "ds-work-final.gif", alternating(320, 150, 8)),
        ("approval", "ds-approval-final.gif", alternating(320, 150, 10)),
    ]
    clips["ds"] = {}
    for state, name, ms in ds_specs:
        frames = gif_frames(SRC / "DeepSeek" / name)
        frames, ms = looped(frames, ms)
        rel = f"ds/{state}.webp"
        sheet(frames, OUT / rel)
        clips["ds"][state] = clip(rel, state, frames, ms)
        print(f"ds/{state}: {len(frames)} frames")

    # ---- single Kimi / GLM: 8 idle, 8 work, 5+loop approval ---------------
    # 最终 approval GIF 只用源目录里的 1/2/3/4/6 五帧；§8.5 也写明
    # GLM/Kimi approval 以实际 clip 为准（6 帧含末帧回环）。
    for character in ("kimi", "glm"):
        source = SRC / ("Kimi" if character == "kimi" else "GLM")
        clips[character] = {}
        specs = [
            ("idle", "dir", alternating(320, 160, 8)),
            ("work", "dir", alternating(280, 140, 8)),
            ("approval", "gif", [900, 520, 600, 260, 600]),
        ]
        for state, kind, ms in specs:
            if kind == "gif":
                frames = gif_frames(source / f"{character}-approval-final.gif")
            else:
                frames = png_frames(source / state)
            frames, ms = looped(frames, ms)
            rel = f"{character}/{state}.webp"
            sheet(frames, OUT / rel)
            clips[character][state] = clip(rel, state, frames, ms)
            print(f"{character}/{state}: {len(frames)} frames")

    manifest = {
        "version": 1,
        "frame": {"w": FRAME_W, "h": FRAME_H, "aspect": "16:9"},
        "generated": "2026-11-18",
        "source": "~/Desktop/素材/像素动画",
        "contract": "Prompt-Pet-多模型多角色-实现提示词.md §8.5",
        "clips": clips,
        "characters": {"ds": "ds", "kimi": "kimi", "glm": "glm"},
        "fallback": {"solo": "ds", "team": "team"},
        "teamTerminalForNonPreset": True,
    }
    text = json.dumps(manifest, ensure_ascii=False, indent=2)
    (OUT / "manifest.json").write_text(text + "\n", encoding="utf-8")
    (OUT / "manifest.js").write_text(
        "/* generated by scripts/build-anim-assets.py; do not edit by hand */\n"
        "window.WB_ANIM_MANIFEST = " + text + ";\n",
        encoding="utf-8",
    )
    print(f"manifest: {OUT / 'manifest.json'}")


if __name__ == "__main__":
    main()
