#!/usr/bin/env python3
"""Build Pippin pose atlases and generated metadata from per-clip config files.

Usage:
  python scripts/pippin-atlas/build_pose_atlases.py [config.json ...]

With no arguments, every scripts/pippin-atlas/clips/*.json config is built.
"""

from __future__ import annotations

import json
import math
import os
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
sys.path.insert(0, str(HERE))

from atlas_lib import (  # noqa: E402
    FrameArtifact,
    apply_matte,
    canvas_metrics,
    encode_webp,
    extract_frames,
    feather_top_alpha,
    measure_frame0,
    pack_frames,
    sample_key_color,
    transform_to_canvas,
    trim_to_alpha,
)

ANCHOR_PATH = HERE / "anchor.json"
CLIPS_DIR = HERE / "clips"
OUTPUT_TS = ROOT / "src" / "lib" / "pose-atlas.ts"


def load_json(path: Path):
    with path.open("r", encoding="utf-8") as handle:
        return json.load(handle)


def build_clip(config_path: Path, anchor_cfg: dict) -> dict:
    config = load_json(config_path)
    pose = str(config["pose"])
    source_rel = str(config["source"])
    source = ROOT / source_rel
    expected_size = (int(anchor_cfg["source"]["width"]), int(anchor_cfg["source"]["height"]))
    expected_count = int(config.get("frameCount", 30))
    corner_patch = int(config.get("cornerPatch", anchor_cfg["measure"].get("cornerPatch", 8)))
    fps = float(config.get("fps", 10))
    mode = str(config.get("mode", "loop"))
    # Every pose has a role: ambient poses loop forever on ambient screens,
    # reaction poses play once and must be handled with onDone where needed.
    role = str(config.get("role") or ("ambient" if mode == "loop" else "reaction"))
    expected_role = "ambient" if mode == "loop" else "reaction"
    if role not in ("ambient", "reaction") or role != expected_role:
        raise RuntimeError(f"{pose}: role '{role}' does not match {mode} mode (expected '{expected_role}')")
    poster_frame = int(config.get("posterFrame", 0))
    max_display_height = float(config["maxDisplayHeight"])
    webp_cfg = config.get("webp", {})
    max_bytes = int(webp_cfg.get("maxBytes", 307200))
    padding = int(config.get("padding", 2))
    feather_px = float(config.get("featherTopPx", 0))
    cross_fade_frames = int(config.get("crossFadeFrames", 0))

    print(f"\n[{pose}] {source_rel}")
    frames = extract_frames(str(source), expected_count=expected_count, expected_size=expected_size)
    key = sample_key_color(frames[0], corner_patch)
    print(f"  sampled key from frame 0 corners: rgb({key[0]:.0f}, {key[1]:.0f}, {key[2]:.0f})")

    measured = measure_frame0(frames[0], key, anchor_cfg["measure"])
    ref = anchor_cfg["reference"]
    scale = float(ref["hatBrimWidth"]) / measured["hat_brim_width"]
    dx = float(ref["torsoCenterX"]) - measured["torso_center_x"] * scale
    dy = float(ref["feetBaselineY"]) - measured["feet_baseline_y"] * scale
    print(
        "  frame0: hat={:.3f}px feet={:.1f} torso={:.3f} -> scale={:.5f} dx={:.2f} dy={:.2f}".format(
            measured["hat_brim_width"], measured["feet_baseline_y"], measured["torso_center_x"], scale, dx, dy
        )
    )
    if pose == anchor_cfg.get("referenceClip"):
        if abs(scale - 1.0) > 0.002 or abs(dx) > 0.25 or abs(dy) > 0.25:
            raise RuntimeError(
                f"reference clip {pose} no longer matches anchor.json (scale={scale}, dx={dx}, dy={dy}); "
                "update scripts/pippin-atlas/anchor.json intentionally."
            )

    frame_range = config.get("frameRange")
    if frame_range:
        first, last = int(frame_range[0]), int(frame_range[1])
        selected = list(range(first, last + 1))
    else:
        selected = list(range(len(frames)))
    if poster_frame not in selected:
        raise RuntimeError(f"{pose}: posterFrame {poster_frame} is outside the packed frames")
    if cross_fade_frames < 0:
        raise RuntimeError(f"{pose}: crossFadeFrames must be >= 0")
    if cross_fade_frames and (mode != "loop" or bool(config.get("pingPong", False))):
        raise RuntimeError(f"{pose}: crossFadeFrames is only supported on plain loop poses")
    if cross_fade_frames and cross_fade_frames >= len(selected) // 2:
        raise RuntimeError(f"{pose}: crossFadeFrames {cross_fade_frames} is too long for {len(selected)} frames")

    matte_cfg = config.get("matte", {"kind": "soft"})
    matted: dict[int, np.ndarray] = {}
    for index in selected:
        rgba = apply_matte(frames[index], key, matte_cfg)
        rgba = feather_top_alpha(rgba, feather_px)
        matted[index] = rgba

    initial_quality = int(webp_cfg.get("quality", 72))
    method = int(webp_cfg.get("method", 4))
    alpha_quality = webp_cfg.get("alphaQuality")
    min_quality = int(webp_cfg.get("minQuality", 52))
    scale_factor = float(config.get("textureScale", 1.0))
    max_scale_attempts = int(webp_cfg.get("maxScaleAttempts", 5))

    output_path = ROOT / str(config["output"])
    poster_path = ROOT / str(config.get("posterOutput", str(config["output"]).replace(".webp", "-poster.webp")))
    output_path.parent.mkdir(parents=True, exist_ok=True)
    poster_path.parent.mkdir(parents=True, exist_ok=True)

    def render_at(scale_value: float):
        metrics_value = canvas_metrics(anchor_cfg, max_display_height, scale_value)
        artifacts_value: list[FrameArtifact] = []
        for index in selected:
            canvas = transform_to_canvas(matted[index], scale, dx, dy, anchor_cfg, metrics_value)
            artifacts_value.append(
                trim_to_alpha(canvas, int(metrics_value["anchor_x"]), int(metrics_value["anchor_y"]), src=index)
            )
        poster_value = artifacts_value[[a.src for a in artifacts_value].index(poster_frame)].canvas
        atlas_value, metadata_value = pack_frames(artifacts_value, padding=padding)
        return metrics_value, atlas_value, metadata_value, poster_value

    final = None
    for scale_attempt in range(max_scale_attempts):
        metrics, atlas, frame_metadata, poster_canvas = render_at(scale_factor)
        quality = initial_quality
        data = encode_webp(atlas, str(output_path), quality, method, alpha_quality)
        lowered = False
        if len(data) > max_bytes:
            # Prefer lowering compression quality before reducing texture resolution.
            while quality > min_quality and len(data) > max_bytes:
                quality = max(min_quality, quality - 6)
                data = encode_webp(atlas, str(output_path), quality, method, alpha_quality)
                lowered = True
            if lowered and len(data) <= max_bytes:
                print(f"  lowered WebP quality to {quality} to stay within {max_bytes} bytes")
        if len(data) <= max_bytes:
            final = {
                "metrics": metrics,
                "atlas": atlas,
                "frames": frame_metadata,
                "data": data,
                "poster_canvas": poster_canvas,
                "quality": quality,
                "scale_factor": scale_factor,
                "scale_attempt": scale_attempt,
            }
            break
        # Bytes scale roughly with pixel area at a fixed quality; estimate the
        # next texture scale from the min-quality encode and keep a margin.
        new_scale = scale_factor * math.sqrt(max_bytes / len(data)) * 0.96
        new_scale = min(scale_factor * 0.96, max(0.3, new_scale))
        print(
            f"  {len(data)} bytes at {quality} quality exceeds {max_bytes}; rescaling texture "
            f"{scale_factor:.3f} -> {new_scale:.3f} and retrying"
        )
        scale_factor = new_scale
    if final is None:
        raise RuntimeError(f"{pose}: atlas still over {max_bytes} bytes after scaling attempts")

    poster_quality = int(config.get("posterQuality", 82))
    poster_data = encode_webp(final["poster_canvas"], str(poster_path), poster_quality, method=4)
    if len(final["data"]) != output_path.stat().st_size:
        # encode_webp wrote the final atlas; keep bytes report authoritative.
        pass
    print(
        "  atlas {}x{} {} bytes (quality {}, texture scale {}x{}, source scale {:.4f})".format(
            int(final["atlas"].shape[1]),
            int(final["atlas"].shape[0]),
            len(final["data"]),
            final["quality"],
            final["scale_factor"],
            scale_factor,
            scale,
        )
    )
    print(f"  poster {poster_path.relative_to(ROOT)} {len(poster_data)} bytes (frame {poster_frame})")

    result = {
        "pose": pose,
        "source": source_rel,
        "keyColor": [round(float(v), 2) for v in key],
        "measured": measured,
        "sourceScale": round(scale, 6),
        "translate": {"dx": round(dx, 3), "dy": round(dy, 3)},
        "mode": mode,
        "role": role,
        "fps": fps,
        "frameMs": round(1000.0 / fps, 4),
        "posterFrame": poster_frame,
        "maxDisplayHeight": max_display_height,
        "featherTopPx": feather_px,
        "pingPong": bool(config.get("pingPong", False)),
        "crossFadeFrames": cross_fade_frames,
        "frameRange": frame_range,
        "glow": config.get("codeGlow"),
        "canvas": {"w": int(final["atlas"].shape[1]), "h": int(final["atlas"].shape[0])},
        "metrics": final["metrics"],
        "frames": final["frames"],
        "atlasBytes": len(final["data"]),
        "posterBytes": len(poster_data),
        "quality": final["quality"],
        "textureScale": round(final["scale_factor"], 4),
        "atlasScaleAttempts": final["scale_attempt"] + 1,
        "file": "/" + str(output_path.relative_to(ROOT)).replace(os.sep, "/").replace("public/", "", 1),
        "poster": "/" + str(poster_path.relative_to(ROOT)).replace(os.sep, "/").replace("public/", "", 1),
    }
    return result


def render_metadata(results: list[dict]) -> str:
    order = {
        "idle": 0,
        "celebration": 1,
        "reassure": 2,
        "welcome": 3,
        "study": 4,
        "tired": 5,
        "streak": 6,
        "lightbulb": 7,
    }
    results = sorted(results, key=lambda item: (order.get(item["pose"], 99), item["pose"]))
    # Roles for every RedPanda pose (atlas entries below override/extend these).
    # Reaction poses play once; ambient poses loop. Keep this list in sync with
    # src/components/red-panda.tsx (the pose-atlas unit test guards call sites).
    base_roles = {
        "idle": "ambient",
        "welcome": "ambient",
        "explorer": "ambient",
        "study": "ambient",
        "streak": "ambient",
        "celebration": "reaction",
        "lightbulb": "reaction",
        "encourage": "ambient",
        "reassure": "reaction",
        "tired": "ambient",
        "rest": "ambient",
        "walk": "ambient",
        "dance": "reaction",
        "cheer": "ambient",
        "lost": "ambient",
    }
    pose_roles = dict(base_roles)
    for item in results:
        pose_roles[item["pose"]] = item["role"]
    entries = []
    for item in results:
        frames = [
            {"src": f["src"], "x": f["x"], "y": f["y"], "w": f["w"], "h": f["h"], "ox": f["ox"], "oy": f["oy"]}
            for f in item["frames"]
        ]
        entry = {
            "pose": item["pose"],
            "file": item["file"],
            "poster": item["poster"],
            "posterFrame": item["posterFrame"],
            "mode": item["mode"],
            "role": item["role"],
            "fps": item["fps"],
            "frameMs": item["frameMs"],
            "canvas": {"w": item["metrics"]["w"], "h": item["metrics"]["h"]},
            "anchor": {"x": item["metrics"]["anchor_x"], "y": item["metrics"]["anchor_y"]},
            "aspect": round(item["metrics"]["w"] / item["metrics"]["h"], 6),
            "maxDisplayHeight": item["maxDisplayHeight"],
            "textureScale": item["textureScale"],
            "sourceScale": item["sourceScale"],
            "pingPong": item["pingPong"],
            "crossFadeFrames": item["crossFadeFrames"],
        }
        if item.get("glow"):
            entry["glow"] = item["glow"]
        entry["frames"] = frames
        entries.append(entry)

    lines = [
        "// AUTO-GENERATED pose atlas metadata — edit scripts/pippin-atlas configs, not this file.",
        "// Built by scripts/pippin-atlas/build_pose_atlases.py (npm run atlas:pippin).",
        "// Shared anchor/viewport: scripts/pippin-atlas/anchor.json (reference clip: idle frame 0).",
        "// Frames are trimmed in the shared anchor space; ox/oy are offsets from the anchor in canvas px.",
        "// Canvas height is 2x the largest display height used by call sites of that pose (scaled down",
        "// and reported by the pipeline only if a lossy WebP would exceed the 300 KB budget).",
        "",
        "export type PoseAtlasMode = 'loop' | 'once' | 'once-then-loop';",
        "export type PoseRole = 'ambient' | 'reaction';",
        "export type PoseAtlasFrame = { src: number; x: number; y: number; w: number; h: number; ox: number; oy: number };",
        "export type PoseAtlas = {",
        "  pose: string;",
        "  file: string;",
        "  poster: string;",
        "  posterFrame: number;",
        "  mode: PoseAtlasMode;",
        "  role: PoseRole;",
        "  fps: number;",
        "  frameMs: number;",
        "  canvas: { w: number; h: number };",
        "  anchor: { x: number; y: number };",
        "  aspect: number;",
        "  maxDisplayHeight: number;",
        "  textureScale: number;",
        "  sourceScale: number;",
        "  pingPong: boolean;",
        "  crossFadeFrames: number;",
        "  glow?: 'warm';",
        "  frames: PoseAtlasFrame[];",
        "};",
        "",
        "export const POSE_ATLASES = " + json.dumps({entry["pose"]: entry for entry in entries}, indent=2) + " as const satisfies Partial<Record<string, PoseAtlas>>;",
        "",
        "// Role of every RedPanda pose: ambient poses loop forever (safe on ambient",
        "// screens); reaction poses play once and hold their last frame, so screens",
        "// that keep them mounted must handle onDone (see pose-atlas.test.ts).",
        "export const POSE_ROLES = " + json.dumps(pose_roles, indent=2) + " as const satisfies Record<string, PoseRole>;",
        "",
        "export type PoseAtlasId = keyof typeof POSE_ATLASES;",
        "",
        "export function getPoseAtlas(pose: string): PoseAtlas | undefined {",
        "  return (POSE_ATLASES as Record<string, PoseAtlas | undefined>)[pose];",
        "}",
        "",
        "export function getPoseRole(pose: string): PoseRole | undefined {",
        "  return (POSE_ROLES as Record<string, PoseRole | undefined>)[pose];",
        "}",
        "",
    ]
    return "\n".join(lines)


def main() -> int:
    anchor_cfg = load_json(ANCHOR_PATH)
    config_paths = [Path(arg) for arg in sys.argv[1:]]
    if not config_paths:
        config_paths = sorted(CLIPS_DIR.glob("*.json"))
    if not config_paths:
        print("No clip configs found.", file=sys.stderr)
        return 1
    results: list[dict] = []
    seen_poses: set[str] = set()
    for path in config_paths:
        result = build_clip(path, anchor_cfg)
        if result["pose"] in seen_poses:
            raise RuntimeError(f"duplicate pose config: {result['pose']}")
        seen_poses.add(result["pose"])
        results.append(result)

    OUTPUT_TS.write_text(render_metadata(results), encoding="utf-8")
    (HERE / "build-report.json").write_text(json.dumps({"anchor": anchor_cfg, "clips": results}, indent=2), encoding="utf-8")
    print(f"\nWrote {OUTPUT_TS.relative_to(ROOT)}")
    print("\nSummary:")
    for item in sorted(results, key=lambda r: r["pose"]):
        print(
            "  {:11s} {:7d} B atlas + {:6d} B poster | {:2d} frames | canvas {}x{} | source scale {:.5f} | max display {:.0f}px | texture {}x".format(
                item["pose"],
                item["atlasBytes"],
                item["posterBytes"],
                len(item["frames"]),
                item["metrics"]["w"],
                item["metrics"]["h"],
                item["sourceScale"],
                item["maxDisplayHeight"],
                item["textureScale"],
            )
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
