#!/usr/bin/env python3
"""Generate Pippin pose acceptance artifacts (contact sheets + report).

Usage:
  python scripts/pippin-atlas/make_acceptance.py [1|2]

Artifacts are written under assets/acceptance/pose-batch-<N>/ (kept untracked):
  contact-<pose>.png : 12 source matte frames (rows 1-2) above 12 matching
                       packed atlas frames (rows 3-4), each over light paper
                       (#F5F0E6) and dark ink (#1B2420), poster marked.
  report.json        : bytes, scale factors, call-site display heights, flags
                       for call sites larger than the atlas supports, and
                       loop-seam diffs with/without the seam cross-fade.
"""

from __future__ import annotations

import json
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
    floating_mark_mask,
    measure_frame0,
    sample_key_color,
    transform_to_canvas,
)
from build_pose_atlases import ANCHOR_PATH, CLIPS_DIR, load_json  # noqa: E402

LIGHT = (245, 240, 230)  # #F5F0E6
DARK = (27, 36, 32)  # #1B2420
COLS = 12

BATCHES = {
    1: {"poses": ["idle", "celebration", "reassure"], "dir": "pose-batch-1"},
    2: {"poses": ["welcome", "study", "tired", "streak", "lightbulb"], "dir": "pose-batch-2"},
}

# Display heights of every RedPanda/QuizPippin call site for the five batch-2
# poses, measured from the classes at the call site. Height-driven utilities
# are exact CSS px; width-driven slots use the shared atlas aspect (416/366).
CALL_SITES = {
    "welcome": [
        {
            "file": "src/components/daily-goal-onboarding.tsx",
            "line": 265,
            "poseSteps": ["name", "reminder"],
            "context": "onboarding persistent actor (desktop sm+)",
            "className": "h-[132px] w-auto sm:h-[156px]",
            "displayHeightPx": 156,
            "mobileDisplayHeightPx": 132,
        },
        {
            "file": "src/preview.tsx",
            "line": 127,
            "context": "pose gallery",
            "className": "h-36 w-auto",
            "displayHeightPx": 144,
            "note": "gallery also renders h-12/h-8/h-5 (48/32/20)",
        },
        {
            "file": "src/pages/login.tsx",
            "line": 701,
            "context": "login card host",
            "className": "h-[96px] w-auto",
            "displayHeightPx": 96,
        },
        {
            "file": "src/public/pages/landing.tsx",
            "line": 222,
            "context": "landing hero",
            "className": "h-[86px] w-auto",
            "displayHeightPx": 86,
        },
        {
            "file": "src/components/zone-walker.tsx",
            "line": 374,
            "context": "zone walker layer",
            "className": "h-12 w-auto",
            "displayHeightPx": 48,
        },
        {
            "file": "src/components/zone-trail.tsx",
            "line": 130,
            "context": "active stop marker",
            "className": "size-10",
            "displayHeightPx": 40,
        },
        {
            "file": "src/components/zone-trail.tsx",
            "line": 220,
            "context": "active status pill",
            "className": "size-4",
            "displayHeightPx": 16,
        },
    ],
    "study": [
        {
            "file": "src/components/daily-goal-onboarding.tsx",
            "line": 265,
            "poseSteps": ["goal"],
            "context": "onboarding persistent actor (desktop sm+)",
            "className": "h-[132px] w-auto sm:h-[156px]",
            "displayHeightPx": 156,
            "mobileDisplayHeightPx": 132,
        },
        {
            "file": "src/preview.tsx",
            "line": 127,
            "context": "pose gallery",
            "className": "h-36 w-auto",
            "displayHeightPx": 144,
        },
        {
            "file": "src/pages/login.tsx",
            "line": 712,
            "context": "login code-step host",
            "className": "h-[96px] w-auto",
            "displayHeightPx": 96,
        },
        {
            "file": "src/public/pages/landing.tsx",
            "line": 546,
            "context": "sample quiz initial pose",
            "className": "h-24 w-auto",
            "displayHeightPx": 96,
        },
    ],
    "tired": [
        {
            "file": "src/pages/not-found.tsx",
            "line": 88,
            "context": "404 scene (desktop max-width 510px grid column -> 46% box)",
            "className": "w-full (46% of 495.9px scene at desktop, aspect 416/366)",
            "displayHeightPx": 200.7,
            "mobileDisplayHeightPx": 138.4,
            "note": "200.7 = 495.9 * 0.46 * 366 / 416; 138.4 at 390x844 (342px scene)",
        },
        {
            "file": "src/preview.tsx",
            "line": 127,
            "context": "pose gallery",
            "className": "h-36 w-auto",
            "displayHeightPx": 144,
        },
        {
            "file": "src/pages/quiz.tsx",
            "line": 119,
            "context": "QuizPippin result slot (<50% score -> tired)",
            "className": "h-[132px] w-[152px] (layer h-full w-auto)",
            "displayHeightPx": 132,
        },
        {
            "file": "src/public/pages/landing.tsx",
            "line": 546,
            "context": "sample quiz wrong answer",
            "className": "h-24 w-auto",
            "displayHeightPx": 96,
        },
    ],
    "streak": [
        {
            "file": "src/preview.tsx",
            "line": 127,
            "context": "pose gallery",
            "className": "h-36 w-auto",
            "displayHeightPx": 144,
        },
        {
            "file": "src/components/session-welcome.tsx",
            "line": 116,
            "context": "welcome-back route end (w-[92px] box, w-full)",
            "className": "w-full in w-[92px] (height follows 416/366 aspect)",
            "displayHeightPx": 80.9,
            "note": "80.9 = 92 * 366 / 416",
        },
    ],
    "lightbulb": [
        {
            "file": "src/preview.tsx",
            "line": 127,
            "context": "pose gallery",
            "className": "h-36 w-auto",
            "displayHeightPx": 144,
        },
        {
            "file": "src/components/quiz-pippin.tsx",
            "line": 93,
            "context": "quiz main header while checking (slot pages/quiz.tsx:599 sm+)",
            "className": "h-[96px] w-[108px] sm:h-[112px] sm:w-[128px] (layer h-full w-auto)",
            "displayHeightPx": 112,
            "mobileDisplayHeightPx": 96,
        },
        {
            "file": "src/public/pages/landing.tsx",
            "line": 546,
            "context": "sample quiz right answer",
            "className": "h-24 w-auto",
            "displayHeightPx": 96,
        },
    ],
}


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
    nearest = min(range(len(base)), key=lambda i: abs(base[i] - poster))
    base[nearest] = poster
    while len(set(base)) < COLS:
        for candidate in range(count):
            if candidate not in base:
                base.append(candidate)
                break
        base.sort()
    return sorted(set(base))[:COLS]


def premultiplied(rgba: np.ndarray) -> np.ndarray:
    alpha = rgba[..., 3].astype(np.float32) / 255.0
    rgb = rgba[..., :3].astype(np.float32) * alpha[..., None]
    return np.dstack([rgb, rgba[..., 3].astype(np.float32)])


def relative_luminance(rgb: np.ndarray | tuple[float, ...] | list[float]) -> float:
    c = np.asarray(rgb, dtype=np.float64) / 255.0
    c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    return float(0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2])


def contrast_ratio(a: np.ndarray | tuple[float, ...], b: np.ndarray | tuple[float, ...]) -> float:
    la, lb = relative_luminance(a), relative_luminance(b)
    hi, lo = max(la, lb), min(la, lb)
    return (hi + 0.05) / (lo + 0.05)


def premultiplied_difference(a: np.ndarray, b: np.ndarray) -> float:
    return float(np.mean(np.abs(premultiplied(a) - premultiplied(b))))


def crossfaded_seam_difference(frames: list[np.ndarray], fade_frames: int) -> float:
    """Seam diff at the wrap of the overlapped loop (period N-K).

    The runtime cross-fade makes the effective loop N-K steps: step m<K blends
    tail frame N-K+m into head frame m with head weight (m+1)/K; steps >=K are
    plain frames. The wrap is last step (frame N-K-1) -> first step
    ((1 - 1/K) * frame N-K + (1/K) * frame 0).
    """
    count = len(frames)
    k = int(fade_frames)
    if k <= 0 or k >= count:
        return premultiplied_difference(frames[-1], frames[0])
    head = premultiplied(frames[0])
    tail = premultiplied(frames[count - k])
    weight = 1.0 / k
    first_blend = tail * (1.0 - weight) + head * weight
    last = premultiplied(frames[count - k - 1])
    return float(np.mean(np.abs(last - first_blend)))


def main() -> int:
    batch = int(sys.argv[1]) if len(sys.argv) > 1 else 2
    if batch not in BATCHES:
        print(f"unknown batch {batch}; expected one of {sorted(BATCHES)}", file=sys.stderr)
        return 1
    batch_cfg = BATCHES[batch]
    poses = batch_cfg["poses"]
    out_dir = ROOT / "assets" / "acceptance" / batch_cfg["dir"]
    out_dir.mkdir(parents=True, exist_ok=True)

    anchor_cfg = load_json(ANCHOR_PATH)
    build_report_path = HERE / "build-report.json"
    build_report = load_json(build_report_path) if build_report_path.exists() else None
    build_by_pose = {c["pose"]: c for c in (build_report or {}).get("clips", [])}

    # Generated metadata is the source of truth for packed frame rects and modes.
    ts_text = (ROOT / "src" / "lib" / "pose-atlas.ts").read_text(encoding="utf-8")
    marker = "export const POSE_ATLASES = "
    start = ts_text.index(marker) + len(marker)
    end = ts_text.index(" as const satisfies", start)
    metadata_all = json.loads(ts_text[start:end])

    report: dict = {
        "batch": batch,
        "generatedBy": "scripts/pippin-atlas/make_acceptance.py",
        "backgrounds": {"light": "#F5F0E6", "dark": "#1B2420"},
        "budgetBytes": 307200,
        "anchor": anchor_cfg,
        "clips": {},
        "flaggedCallSites": [],
        "loopSeams": {},
    }
    poster_labels = {}

    for pose in poses:
        config = load_json(CLIPS_DIR / f"{pose}.json")
        source = ROOT / config["source"]
        frames = extract_frames(
            str(source),
            expected_count=int(config.get("frameCount", 30)),
            expected_size=(640, 360),
        )
        key = sample_key_color(frames[0], int(config.get("cornerPatch", 8)))
        measured = measure_frame0(frames[0], key, anchor_cfg["measure"])
        ref = anchor_cfg["reference"]
        scale = float(ref["hatBrimWidth"]) / measured["hat_brim_width"]
        dx = float(ref["torsoCenterX"]) - measured["torso_center_x"] * scale
        dy = float(ref["feetBaselineY"]) - measured["feet_baseline_y"] * scale

        build_info = build_by_pose.get(pose, {})
        metadata = metadata_all[pose]
        texture_scale = float(build_info.get("textureScale", metadata.get("textureScale", 1.0)))
        canvas_w, canvas_h = int(metadata["canvas"]["w"]), int(metadata["canvas"]["h"])
        anchor_x, anchor_y = int(metadata["anchor"]["x"]), int(metadata["anchor"]["y"])
        metrics = build_info.get("metrics") or {
            "w": canvas_w,
            "h": canvas_h,
            "anchor_x": anchor_x,
            "anchor_y": anchor_y,
            "k": canvas_h / float(anchor_cfg["viewport"]["h"]),
        }

        feather_px = float(config.get("featherTopPx", 0))
        matte_cfg = config.get("matte", {"kind": "soft"})
        frame_range = config.get("frameRange")
        if frame_range:
            selected = list(range(int(frame_range[0]), int(frame_range[1]) + 1))
        else:
            selected = list(range(len(frames)))
        full_frames: dict[int, np.ndarray] = {}
        source_mattes: dict[int, np.ndarray] = {}
        for index in selected:
            matte_rgba = apply_matte(frames[index], key, matte_cfg)
            source_mattes[index] = matte_rgba
            rgba = feather_top_alpha(matte_rgba, feather_px)
            full_frames[index] = transform_to_canvas(rgba, scale, dx, dy, anchor_cfg, metrics)

        atlas_path = ROOT / str(config["output"])
        poster_path = ROOT / str(config.get("posterOutput", str(config["output"]).replace(".webp", "-poster.webp")))
        atlas_image = np.array(Image.open(atlas_path).convert("RGBA"), dtype=np.uint8)
        poster_bytes = poster_path.stat().st_size if poster_path.exists() else 0
        frame_by_src = {int(f["src"]): f for f in metadata["frames"]}
        poster_frame = int(config.get("posterFrame", metadata.get("posterFrame", 0)))

        atlas_frames: dict[int, np.ndarray] = {}
        for index in selected:
            frame_meta = frame_by_src.get(index)
            atlas_frames[index] = (
                reconstruct_atlas_frame(atlas_image, frame_meta, canvas_w, canvas_h, anchor_x, anchor_y)
                if frame_meta
                else np.zeros_like(full_frames[index])
            )

        chosen = pick_indices(len(selected), poster_frame)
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
        draw.text(
            (margin_left + 8, 6),
            f"Pippin pose atlas - {pose}  |  contact sheet: source matte (top 2 rows) vs packed WebP atlas (bottom 2 rows), over light #F5F0E6 / dark #1B2420",
            fill=(235, 232, 224),
            font=font,
        )
        row_labels = ["source / light", "source / dark", "atlas / light", "atlas / dark"]
        for r, label in enumerate(row_labels):
            y = 28 + r * (cell_h + row_gap + label_h)
            draw.text((4, y + cell_h // 2 - 10), label.replace(" / ", "\n/ "), fill=(180, 190, 180), font=small)

        for col, source_index in enumerate(chosen_sources):
            x = margin_left + col * cell_w
            source_canvas = full_frames[source_index]
            atlas_canvas = atlas_frames[source_index]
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

        contact_path = out_dir / f"contact-{pose}.png"
        sheet.save(contact_path)
        poster_labels[pose] = poster_frame

        cross_fade_frames = int(config.get("crossFadeFrames", metadata.get("crossFadeFrames", 0)))
        mode = str(metadata.get("mode", config.get("mode", "loop")))
        role = str(metadata.get("role", config.get("role")))
        loop_seam = None
        # Every looping clip reports the seam with and without cross-fade.
        if mode == "loop":
            source_canvases = [full_frames[i] for i in selected]
            atlas_canvases = [atlas_frames[i] for i in selected]
            without_source = premultiplied_difference(source_canvases[-1], source_canvases[0])
            without_atlas = premultiplied_difference(atlas_canvases[-1], atlas_canvases[0])
            if cross_fade_frames > 0:
                with_source = crossfaded_seam_difference(source_canvases, cross_fade_frames)
                with_atlas = crossfaded_seam_difference(atlas_canvases, cross_fade_frames)
                with_note = (
                    f"overlap cross-fade over {cross_fade_frames} frames ({cross_fade_frames * 100} ms): "
                    "effective loop is N-K steps, first K steps blend tail frame N-K+m into head frame m"
                )
            else:
                with_source = without_source
                with_atlas = without_atlas
                with_note = "no cross-fade configured; plain loop uses the same seam as without cross-fade"
            source_rgb = float(np.mean(np.abs(frames[selected[-1]].astype(np.float32) - frames[selected[0]].astype(np.float32))))
            loop_seam = {
                "crossFadeFrames": cross_fade_frames,
                "crossFadeMs": cross_fade_frames * 100,
                "definition": "mean absolute pixel difference, last loop frame vs first loop frame, premultiplied RGBA 0-255",
                "sourceRgbMeanAbsDiff": round(source_rgb, 4),
                "withoutCrossFade": {
                    "sourceMatteMeanAbsDiff": round(without_source, 4),
                    "atlasMeanAbsDiff": round(without_atlas, 4),
                },
                "withCrossFade": {
                    "sourceMatteMeanAbsDiff": round(with_source, 4),
                    "atlasMeanAbsDiff": round(with_atlas, 4),
                    "note": with_note,
                },
            }
            report["loopSeams"][pose] = loop_seam

        call_sites = CALL_SITES.get(pose, [])
        max_display = float(metadata.get("maxDisplayHeight", config["maxDisplayHeight"]))
        supported_height = canvas_h / 2.0
        exceeding = []
        for site in call_sites:
            if float(site["displayHeightPx"]) > supported_height + 1e-6:
                flag = {
                    "pose": pose,
                    "file": site["file"],
                    "line": site.get("line"),
                    "context": site.get("context"),
                    "displayHeightPx": site["displayHeightPx"],
                    "atlasSupportedDisplayHeightPx": round(supported_height, 2),
                    "atlasCanvasHeightPx": canvas_h,
                    "textureScale": round(texture_scale, 4),
                    "note": "flagged, not upscaled: browser box stays at call-site CSS size; atlas has no 2x pixels for it after budget scaling",
                }
                exceeding.append(flag)
                report["flaggedCallSites"].append(flag)

        max_call_site = max((float(site["displayHeightPx"]) for site in call_sites), default=0.0)
        clip_report = {
            "source": config["source"],
            "role": role,
            "mode": mode,
            "fps": metadata.get("fps", config.get("fps", 10)),
            "frameMs": metadata.get("frameMs", 100),
            "frames": len(selected),
            "keyColor": [round(float(v), 1) for v in key],
            "posterFrame": poster_frame,
            "poster": str(poster_path.relative_to(ROOT)).replace("\\", "/"),
            "posterBytes": poster_bytes,
            "atlas": str(atlas_path.relative_to(ROOT)).replace("\\", "/"),
            "atlasBytes": atlas_path.stat().st_size,
            "atlasDimensions": [int(atlas_image.shape[1]), int(atlas_image.shape[0])],
            "quality": build_info.get("quality", metadata.get("quality")),
            "sourceScale": round(scale, 6),
            "textureScale": round(texture_scale, 6),
            "maxDisplayHeight": max_display,
            "canvas": {"w": canvas_w, "h": canvas_h},
            "anchor": {"x": anchor_x, "y": anchor_y},
            "featherTopPx": feather_px,
            "matte": matte_cfg,
            "pingPong": bool(metadata.get("pingPong", config.get("pingPong", False))),
            "crossFadeFrames": cross_fade_frames,
            "callSites": call_sites,
            "largestCallSiteDisplayHeightPx": max_call_site,
            "atlasSupportedDisplayHeightPx": round(supported_height, 2),
            "callSitesExceedingAtlas": exceeding,
            "contactSheet": str(contact_path.relative_to(ROOT)).replace("\\", "/"),
            "selectedFrames": chosen_sources,
        }
        if loop_seam is not None:
            clip_report["loopSeam"] = loop_seam

        if pose == "tired":
            # Z-mark legibility: measure opaque floating Z pixels (non-main
            # connected components) before and after the matte-stage tint.
            before_cfg = {k: v for k, v in matte_cfg.items() if k != "tintFloatingMarks"}
            tint_cfg = matte_cfg.get("tintFloatingMarks") or {}
            alpha_threshold = int(tint_cfg.get("alphaThreshold", 16))
            min_pixels = int(tint_cfg.get("minPixels", 10))
            before_frames: list[np.ndarray] = []
            after_frames: list[np.ndarray] = []
            for index in selected:
                before_rgba = apply_matte(frames[index], key, before_cfg)
                after_rgba = source_mattes[index] if "tintFloatingMarks" in matte_cfg else before_rgba
                marks = floating_mark_mask(before_rgba[..., 3], alpha_threshold, min_pixels)
                core = marks & (before_rgba[..., 3] >= 250)
                if core.any():
                    before_frames.append(before_rgba[core][:, :3].astype(np.float64))
                    after_frames.append(after_rgba[core][:, :3].astype(np.float64))
            if before_frames:
                before_px = np.concatenate(before_frames, axis=0)
                after_px = np.concatenate(after_frames, axis=0)
                bg = np.array(LIGHT, dtype=np.float64)
                before_med = np.median(before_px, axis=0)
                after_med = np.median(after_px, axis=0)
                before_frame_medians = [contrast_ratio(np.median(chunk, axis=0), bg) for chunk in before_frames]
                after_frame_medians = [contrast_ratio(np.median(chunk, axis=0), bg) for chunk in after_frames]
                before_px_contrasts = np.array([contrast_ratio(px, bg) for px in before_px])
                after_px_contrasts = np.array([contrast_ratio(px, bg) for px in after_px])
                clip_report["zMarkContrast"] = {
                    "background": "#F5F0E6",
                    "threshold": 3.0,
                    "method": (
                        "WCAG 2.1 relative-luminance contrast of opaque (alpha >= 250) floating Z-mark pixels "
                        "(non-main alpha components >= minPixels) composited over #F5F0E6; median across all frames"
                    ),
                    "opaqueZPixels": int(len(before_px)),
                    "before": {
                        "medianColor": [round(float(v), 1) for v in before_med],
                        "contrast": round(contrast_ratio(before_med, bg), 2),
                        "pixelContrastMin": round(float(before_px_contrasts.min()), 2),
                        "pixelContrastMax": round(float(before_px_contrasts.max()), 2),
                        "frameMedianContrastMin": round(float(min(before_frame_medians)), 2),
                        "frameMedianContrastMax": round(float(max(before_frame_medians)), 2),
                    },
                    "after": {
                        "medianColor": [round(float(v), 1) for v in after_med],
                        "tintColor": tint_cfg.get("color"),
                        "contrast": round(contrast_ratio(after_med, bg), 2),
                        "pixelContrastMin": round(float(after_px_contrasts.min()), 2),
                        "pixelContrastMax": round(float(after_px_contrasts.max()), 2),
                        "frameMedianContrastMin": round(float(min(after_frame_medians)), 2),
                        "frameMedianContrastMax": round(float(max(after_frame_medians)), 2),
                    },
                    "passesThreshold": round(contrast_ratio(after_med, bg), 2) >= 3.0,
                }
                print(
                    f"tired: Z mark contrast {clip_report['zMarkContrast']['before']['contrast']}:1 -> "
                    f"{clip_report['zMarkContrast']['after']['contrast']}:1 over #F5F0E6",
                    flush=True,
                )

        if pose == "reassure":
            interior_pink_total = 0
            interior_pink_missing = 0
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
            clip_report["pinkVerification"] = {
                "interiorPinkPixels": interior_pink_total,
                "interiorPinkTransparent": interior_pink_missing,
                "note": "pink paw pads, nose/ear-inner interior pixels stay opaque through the magenta key",
            }
            print(f"reassure: interior pink pixels preserved {interior_pink_total}, missing {interior_pink_missing}", flush=True)

        report["clips"][pose] = clip_report
        print(
            f"{pose}: {clip_report['atlasBytes']} B atlas, {poster_bytes} B poster, "
            f"canvas {canvas_w}x{canvas_h}, source scale {scale:.5f}, texture {texture_scale:.4f}, "
            f"supported {supported_height:.1f}px, flags {len(exceeding)}, sheet {contact_path.name}",
            flush=True,
        )

    if batch == 1 and "idle" in report["clips"]:
        idle = report["clips"]["idle"]
        report["idleLoopSeamDiff"] = idle.get("loopSeam", {}).get("withoutCrossFade", {})

    (out_dir / "report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    readme = (
        f"Pose batch {batch} acceptance artifacts (untracked).\n"
        "- contact-<pose>.png: 12 source matte frames above 12 matching packed atlas frames, each over light #F5F0E6 and dark #1B2420; * marks the poster frame.\n"
        "- report.json: bytes, scale factors, call-site display heights, oversized-call-site flags, and loop-seam diffs with and without cross-fade.\n"
    )
    if batch == 2:
        readme += (
            "- Loop seam values: withoutCrossFade is last frame vs first frame (premultiplied RGBA 0-255); "
            "withCrossFade is the wrap of the overlapped N-K loop (study/tired 3-frame fade, streak 2-frame fade; welcome has no fade).\n"
            "- study/tired/streak/lightbulb were rescaled by the 300 KB budget; call sites above atlasSupportedDisplayHeightPx are flagged in flaggedCallSites instead of upscaled.\n"
            "- tired: report.json includes zMarkContrast before/after over #F5F0E6; Z marks are tinted in the matte stage only.\n"
            "- streak: matte uses a key-hue-band despill (streak.json) preserving warmer flame yellow-green; see streak-flame-frames-2-6-4x.png for the 4x edge check.\n"
        )
    (out_dir / "README.txt").write_text(readme, encoding="utf-8")
    print(f"Wrote {out_dir.relative_to(ROOT)}/report.json")
    if report["flaggedCallSites"]:
        print("Flagged call sites (larger than atlas supports):")
        for flag in report["flaggedCallSites"]:
            print(
                f"  {flag['pose']}: {flag['file']}:{flag['line']} {flag['displayHeightPx']}px > "
                f"{flag['atlasSupportedDisplayHeightPx']}px ({flag['context']})"
            )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
