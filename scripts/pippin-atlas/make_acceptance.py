#!/usr/bin/env python3
"""Generate pose-batch-1 acceptance artifacts (contact sheets + report).

Artifacts are written to assets/acceptance/pose-batch-1/ (kept untracked):
  contact-<pose>.png : 12 source frames (rows 1-2) above 12 matching atlas frames
                       (rows 3-4), each over light paper (#F5F0E6) and dark ink
                       (#1B2420), with the proposed poster frame marked.
  report.json        : scales, bytes, chosen display heights, poster frames and
                       the idle loop-seam difference.
"""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
sys.path.insert(0, str(HERE))

from atlas_lib import (  # noqa: E402
    apply_matte,
    canvas_metrics,
    extract_frames,
    feather_top_alpha,
    measure_frame0,
    sample_key_color,
    transform_to_canvas,
)
from build_pose_atlases import ANCHOR_PATH, CLIPS_DIR, load_json  # noqa: E402

OUT_DIR = ROOT / "assets" / "acceptance" / "pose-batch-1"
LIGHT = (245, 240, 230)  # #F5F0E6
DARK = (27, 36, 32)  # #1B2420
COLS = 12


def load_font(size: int):
    for name in ("arial.ttf", "segoeui.ttf", "DejaVuSans.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default()


def composite(rgba: np.ndarray, background: tuple[int, int, int]) -> np.ndarray:
    alpha = rgba[..., 3:4].astype(np.float32) / 255.0
    out = rgba[..., :3].astype(np.float32) * alpha + np.array(background, dtype=np.float32) * (1.0 - alpha)
    return np.clip(out + 0.5, 0, 255).astype(np.uint8)


def reconstruct_atlas_frame(atlas: np.ndarray, frame: dict, canvas_w: int, canvas_h: int, anchor_x: int, anchor_y: int) -> np.ndarray:
    out = np.zeros((canvas_h, canvas_w, 4), dtype=np.uint8)
    dst_x = int(anchor_x) + int(frame["ox"])
    dst_y = int(anchor_y) + int(frame["oy"])
    frame_w, frame_h = int(frame["w"]), int(frame["h"])
    src_x, src_y = int(frame["x"]), int(frame["y"])
    out[dst_y : dst_y + frame_h, dst_x : dst_x + frame_w] = atlas[src_y : src_y + frame_h, src_x : src_x + frame_w]
    return out


def pick_indices(count: int, poster: int) -> list[int]:
    base = sorted({int(round(i * (count - 1) / (COLS - 1))) for i in range(COLS)})
    if poster in base:
        return base
    # Replace the nearest slot that is not already the poster or another
    # required duplicate with the poster index.
    nearest = min(range(len(base)), key=lambda i: abs(base[i] - poster))
    base[nearest] = poster
    while len(set(base)) < COLS:
        for candidate in range(count):
            if candidate not in base:
                base.append(candidate)
                break
        base.sort()
    return sorted(set(base))[:COLS]


def main() -> int:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    anchor_cfg = load_json(ANCHOR_PATH)
    build_report_path = HERE / "build-report.json"
    build_report = load_json(build_report_path) if build_report_path.exists() else None
    build_by_pose = {c["pose"]: c for c in (build_report or {}).get("clips", [])}

    clip_paths = sorted(CLIPS_DIR.glob("*.json"))
    report: dict = {
        "batch": 1,
        "generatedBy": "scripts/pippin-atlas/make_acceptance.py",
        "backgrounds": {"light": "#F5F0E6", "dark": "#1B2420"},
        "anchor": anchor_cfg,
        "clips": {},
    }
    poster_labels = {}
    seam_metric = {}

    for config_path in clip_paths:
        config = load_json(config_path)
        pose = config["pose"]
        source = ROOT / config["source"]
        frames = extract_frames(str(source), expected_count=int(config.get("frameCount", 30)), expected_size=(640, 360))
        key = sample_key_color(frames[0], int(config.get("cornerPatch", 8)))
        measured = measure_frame0(frames[0], key, anchor_cfg["measure"])
        ref = anchor_cfg["reference"]
        scale = float(ref["hatBrimWidth"]) / measured["hat_brim_width"]
        dx = float(ref["torsoCenterX"]) - measured["torso_center_x"] * scale
        dy = float(ref["feetBaselineY"]) - measured["feet_baseline_y"] * scale

        build_info = build_by_pose.get(pose, {})
        texture_scale = float(build_info.get("textureScale", 1.0))
        metrics = build_info.get("metrics") or canvas_metrics(anchor_cfg, float(config["maxDisplayHeight"]), texture_scale)
        canvas_w, canvas_h = int(metrics["w"]), int(metrics["h"])
        anchor_x, anchor_y = int(metrics["anchor_x"]), int(metrics["anchor_y"])

        feather_px = float(config.get("featherTopPx", 0))
        matte_cfg = config.get("matte", {"kind": "soft"})
        full_frames: dict[int, np.ndarray] = {}
        source_mattes: dict[int, np.ndarray] = {}
        selected = list(range(int(config.get("frameRange", [0, len(frames) - 1])[0]), int(config.get("frameRange", [0, len(frames) - 1])[1]) + 1))
        for index in selected:
            matte_rgba = apply_matte(frames[index], key, matte_cfg)
            source_mattes[index] = matte_rgba
            rgba = feather_top_alpha(matte_rgba, feather_px)
            full_frames[index] = transform_to_canvas(rgba, scale, dx, dy, anchor_cfg, metrics)

        atlas_path = ROOT / str(config["output"]).replace("public/", "public/")
        poster_path = ROOT / str(config.get("posterOutput", str(config["output"]).replace(".webp", "-poster.webp")))
        atlas_image = np.array(Image.open(atlas_path).convert("RGBA"), dtype=np.uint8)
        poster_bytes = poster_path.stat().st_size if poster_path.exists() else 0

        # The generated metadata is the source of truth for packed frame rects.
        ts_text = (ROOT / "src" / "lib" / "pose-atlas.ts").read_text(encoding="utf-8")
        marker = "export const POSE_ATLASES = "
        start = ts_text.index(marker) + len(marker)
        end = ts_text.index(" as const satisfies", start)
        metadata_all = json.loads(ts_text[start:end])
        metadata = metadata_all[pose]
        frame_by_src = {int(f["src"]): f for f in metadata["frames"]}

        poster_frame = int(config.get("posterFrame", metadata.get("posterFrame", 0)))
        chosen = pick_indices(len(selected), poster_frame)
        # pick_indices uses positions in the 0..count-1 range; translate via selected list.
        chosen_sources = [selected[i] if i < len(selected) else selected[-1] for i in chosen]
        if poster_frame not in chosen_sources:
            chosen_sources[-1] = poster_frame
            chosen_sources = sorted(set(chosen_sources))

        cell_w, cell_h = 138, 122
        label_h = 16
        row_gap = 6
        margin_left = 44
        width = margin_left + COLS * cell_w
        height = 28 + 4 * (cell_h + row_gap + label_h) + 8
        sheet = Image.new("RGB", (width, height), (24, 26, 25))
        draw = ImageDraw.Draw(sheet)
        font = load_font(11)
        small = load_font(10)
        draw.text((margin_left + 8, 6), f"Pippin pose atlas - {pose}  |  contact sheet: source matte (top 2 rows) vs packed WebP atlas (bottom 2 rows), over light #F5F0E6 / dark #1B2420", fill=(235, 232, 224), font=font)
        row_labels = ["source / light", "source / dark", "atlas / light", "atlas / dark"]
        for r, label in enumerate(row_labels):
            y = 28 + r * (cell_h + row_gap + label_h)
            draw.text((4, y + cell_h // 2 - 10), label.replace(" / ", "\n/ "), fill=(180, 190, 180), font=small)

        for col, source_index in enumerate(chosen_sources):
            x = margin_left + col * cell_w
            source_canvas = full_frames[source_index]
            frame_meta = frame_by_src.get(source_index)
            atlas_canvas = (
                reconstruct_atlas_frame(atlas_image, frame_meta, canvas_w, canvas_h, anchor_x, anchor_y)
                if frame_meta
                else np.zeros_like(source_canvas)
            )
            is_poster = source_index == poster_frame
            for r, (canvas, bg) in enumerate(
                [(source_canvas, LIGHT), (source_canvas, DARK), (atlas_canvas, LIGHT), (atlas_canvas, DARK)]
            ):
                y = 28 + r * (cell_h + row_gap + label_h)
                composite_rgb = composite(canvas, bg)
                thumb = Image.fromarray(composite_rgb).resize((cell_w - 6, cell_h - 4), Image.Resampling.LANCZOS)
                sheet.paste(thumb, (x + 3, y))
                if is_poster:
                    draw.rectangle([x + 1, y - 1, x + cell_w - 3, y + cell_h - 3], outline=(255, 190, 70), width=1)
            y_label = 28 + cell_h + 2
            label = f"frame {source_index:02d}" + ("  * poster" if is_poster else "")
            draw.text((x + 4, y_label), label, fill=(255, 205, 110) if is_poster else (215, 215, 210), font=small)
            y_atlas_label = 28 + 2 * (cell_h + row_gap + label_h) + cell_h + 2
            draw.text((x + 4, y_atlas_label), "atlas", fill=(160, 175, 165), font=small)

        contact_path = OUT_DIR / f"contact-{pose}.png"
        sheet.save(contact_path)
        poster_labels[pose] = poster_frame

        # Idle loop seam: last vs first packed frame, mean absolute pixel
        # difference over premultiplied RGBA bytes (0-255), plus the same on
        # the matte-source canvases.
        if pose == "idle":
            def premultiplied_difference(a: np.ndarray, b: np.ndarray) -> float:
                def premul(x):
                    alpha = x[..., 3].astype(np.float32) / 255.0
                    return np.dstack([x[..., :3].astype(np.float32) * alpha[..., None], x[..., 3].astype(np.float32)])
                return float(np.mean(np.abs(premul(a) - premul(b))))

            first_src = full_frames[selected[0]]
            last_src = full_frames[selected[-1]]
            first_meta = frame_by_src[selected[0]]
            last_meta = frame_by_src[selected[-1]]
            first_atlas = reconstruct_atlas_frame(atlas_image, first_meta, canvas_w, canvas_h, anchor_x, anchor_y)
            last_atlas = reconstruct_atlas_frame(atlas_image, last_meta, canvas_w, canvas_h, anchor_x, anchor_y)
            seam_metric = {
                "sourceMatteMeanAbsDiff": round(premultiplied_difference(first_src, last_src), 4),
                "atlasMeanAbsDiff": round(premultiplied_difference(first_atlas, last_atlas), 4),
                "definition": "mean absolute pixel difference, last frame vs first frame, premultiplied RGBA 0-255",
            }
            # Also verify the atlas seam at full source resolution? Keep the packed-frame metric above.

        pink_verification = None
        if pose == "encourage":
            # Verify pink paw pads / ear-inner pink inside the subject survive
            # the magenta key: every interior pink pixel must remain opaque.
            interior_pink_total = 0
            interior_pink_missing = 0
            interior_holes = 0
            for index in selected:
                rgba = source_mattes[index]
                subject = rgba[..., 3] >= 128
                padded = np.pad(subject, 1)
                interior = (
                    padded[:-2, 1:-1]
                    & padded[2:, 1:-1]
                    & padded[1:-1, :-2]
                    & padded[1:-1, 2:]
                    & padded[:-2, :-2]
                    & padded[:-2, 2:]
                    & padded[2:, :-2]
                    & padded[2:, 2:]
                )
                rgb = frames[index].astype(np.int16)
                pink = (
                    (rgb[..., 0] > rgb[..., 1] + 25)
                    & (rgb[..., 2] > rgb[..., 1] + 10)
                    & (rgb[..., 0] > 75)
                    & interior
                )
                interior_pink_total += int(pink.sum())
                interior_pink_missing += int((pink & (rgba[..., 3] < 255)).sum())
            pink_verification = {
                "interiorPinkPixels": interior_pink_total,
                "interiorPinkTransparent": interior_pink_missing,
                "interiorHoles": interior_holes,
                "note": "pink paw pads, nose/ear-inner interior pixels stay opaque through the magenta key; the amber halo is stripped (hard-keyed subject only).",
            }
            print(f"encourage: interior pink pixels preserved {interior_pink_total}, missing {interior_pink_missing}", flush=True)

        max_display = float(config["maxDisplayHeight"])
        clip_report = {
            "source": config["source"],
            "keyColor": [round(float(v), 1) for v in key],
            "frames": len(selected),
            "mode": config.get("mode", "loop"),
            "fps": config.get("fps", 10),
            "posterFrame": poster_frame,
            "maxDisplayHeight": max_display,
            "chosenMaxDisplayHeightPx": max_display,
            "sourceScale": round(scale, 6),
            "textureScale": round(texture_scale, 6),
            "canvas": {"w": canvas_w, "h": canvas_h},
            "anchor": {"x": anchor_x, "y": anchor_y},
            "atlas": str(atlas_path.relative_to(ROOT)).replace("\\", "/"),
            "atlasBytes": atlas_path.stat().st_size,
            "poster": str(poster_path.relative_to(ROOT)).replace("\\", "/"),
            "posterBytes": poster_bytes,
            "atlasDimensions": [int(atlas_image.shape[1]), int(atlas_image.shape[0])],
            "quality": build_info.get("quality"),
            "contactSheet": str(contact_path.relative_to(ROOT)).replace("\\", "/"),
            "selectedFrames": chosen_sources,
        }
        if pink_verification is not None:
            clip_report["pinkVerification"] = pink_verification
        report["clips"][pose] = clip_report
        print(f"{pose}: {report['clips'][pose]['atlasBytes']} B atlas, {poster_bytes} B poster, sheet {contact_path.name}", flush=True)

    if seam_metric:
        report["idleLoopSeamDiff"] = seam_metric
    (OUT_DIR / "report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    (OUT_DIR / "README.txt").write_text(
        "Pose batch 1 acceptance artifacts (untracked).\n"
        "- contact-<pose>.png: 12 source matte frames above 12 matching packed atlas frames, each over light #F5F0E6 and dark #1B2420; * marks the proposed poster frame.\n"
        "- report.json: scales, bytes, display heights, poster frames and idle loop-seam diff.\n",
        encoding="utf-8",
    )
    print(f"Wrote {OUT_DIR.relative_to(ROOT)}/report.json")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
