"""Shared Pippin pose-atlas pipeline helpers.

Generic per-clip pipeline: ffmpeg frame extraction (no resampling), per-clip
corner-sampled chroma key + despill, anchor normalisation, WebP packing and
generated metadata. Adding a clip only needs a new JSON file under clips/.
"""

from __future__ import annotations

import glob
import json
import math
import os
import shutil
import subprocess
import tempfile
from collections import deque
from dataclasses import dataclass
from typing import Any

import numpy as np
from PIL import Image

import imageio_ffmpeg


# ---------------------------------------------------------------------------
# ffmpeg extraction
# ---------------------------------------------------------------------------


def find_ffmpeg() -> str:
    for candidate in (os.environ.get("FFMPEG"), shutil.which("ffmpeg")):
        if candidate and os.path.exists(candidate):
            return candidate
    bundled = imageio_ffmpeg.get_ffmpeg_exe()
    if bundled and os.path.exists(bundled):
        return bundled
    raise RuntimeError(
        "ffmpeg is required for the Pippin atlas pipeline. Install ffmpeg on PATH "
        "(or pip install imageio-ffmpeg for its bundled binary) or set FFMPEG."
    )


def extract_frames(source: str, expected_count: int | None = None, expected_size: tuple[int, int] | None = None) -> list[np.ndarray]:
    """Extract every source frame with ffmpeg at native size (no scaling/filters)."""
    source = os.path.abspath(source)
    if not os.path.exists(source):
        raise FileNotFoundError(f"source clip not found: {source}")
    ffmpeg = find_ffmpeg()
    with tempfile.TemporaryDirectory(prefix="memorisle-frames-") as tmp:
        pattern = os.path.join(tmp, "frame_%04d.png")
        command = [
            ffmpeg,
            "-v",
            "error",
            "-y",
            "-i",
            source,
            "-fps_mode",
            "passthrough",
            "-pix_fmt",
            "rgb24",
            pattern,
        ]
        completed = subprocess.run(command, capture_output=True, text=True)
        if completed.returncode != 0:
            raise RuntimeError(f"ffmpeg failed for {source}: {completed.stderr.strip()}")
        files = sorted(glob.glob(os.path.join(tmp, "frame_*.png")))
        if not files:
            raise RuntimeError(f"ffmpeg extracted no frames from {source}")
        if expected_count is not None and len(files) != expected_count:
            raise RuntimeError(f"{source}: expected {expected_count} frames, ffmpeg extracted {len(files)}")
        frames: list[np.ndarray] = []
        for path in files:
            with Image.open(path) as image:
                rgb = np.array(image.convert("RGB"), dtype=np.uint8)
            if expected_size is not None and (rgb.shape[1], rgb.shape[0]) != expected_size:
                raise RuntimeError(
                    f"{source}: expected {expected_size[0]}x{expected_size[1]}, got {rgb.shape[1]}x{rgb.shape[0]}"
                )
            frames.append(rgb)
        return frames


# ---------------------------------------------------------------------------
# Key colour and frame-0 anchor measurement
# ---------------------------------------------------------------------------


def sample_key_color(frame0: np.ndarray, patch: int = 8) -> np.ndarray:
    """Median of the four corner patches of frame 0 (never a hard-coded colour)."""
    h, w, _ = frame0.shape
    corners = [
        frame0[:patch, :patch],
        frame0[:patch, w - patch : w],
        frame0[h - patch : h, :patch],
        frame0[h - patch : h, w - patch : w],
    ]
    pixels = np.concatenate([c.reshape(-1, 3) for c in corners], axis=0).astype(np.float64)
    return np.median(pixels, axis=0)


def _row_runs(row: np.ndarray) -> list[tuple[int, int]]:
    xs = np.where(row)[0]
    if len(xs) == 0:
        return []
    runs: list[tuple[int, int]] = []
    start = previous = int(xs[0])
    for x in xs[1:]:
        x = int(x)
        if x > previous + 1:
            runs.append((start, previous))
            start = x
        previous = x
    runs.append((start, previous))
    return runs


def _run_containing(row: np.ndarray, x: int) -> tuple[int, int] | None:
    runs = _row_runs(row)
    if not runs:
        return None
    for start, end in runs:
        if start <= x <= end:
            return (start, end)
    return min(runs, key=lambda run: min(abs(run[0] - x), abs(run[1] - x)))


def measure_frame0(frame0: np.ndarray, key: np.ndarray, measure: dict[str, Any]) -> dict[str, float]:
    """Measure hat-brim width / feet baseline / torso centre on frame 0.

    The hat brim is the foreground run crossing the frame's horizontal centre in
    the hat band, so a raised paw/flame separated from the head cannot widen the
    measurement. The torso centre ignores rows where an arm held out from the
    body merges the central run wider than the hat brim (e.g. streak's flame
    arm); rows near the feet are always kept so hip/tail overlaps do not shift
    batch-1 measurements.
    """
    f = frame0.astype(np.float64)
    distance = np.sqrt(((f - key) ** 2).sum(axis=2))
    mask = distance > float(measure.get("maskThreshold", 70))
    ys, xs = np.where(mask)
    if len(ys) == 0:
        raise RuntimeError("frame 0 has no foreground pixels")
    top = int(ys.min())
    bottom = int(ys.max())

    hat_lo, hat_hi = measure.get("hatBandFromTop", [45, 80])
    center_x = mask.shape[1] // 2
    hat_rows: list[tuple[int, int, int, int]] = []
    for y in range(top + int(hat_lo), top + int(hat_hi) + 1):
        if 0 <= y < mask.shape[0]:
            run = _run_containing(mask[y], center_x)
            if run:
                start, end = run
                hat_rows.append((end - start + 1, y, start, end))
    if not hat_rows:
        raise RuntimeError("hat-brim band has no foreground pixels")
    max_width = max(row[0] for row in hat_rows)
    near = [row for row in hat_rows if row[0] >= max_width - 1]
    hat_width = float(np.mean([row[0] for row in near]))
    hat_center = float(np.mean([(row[2] + row[3]) / 2 for row in near]))

    torso_lo, torso_hi = measure.get("torsoBandAboveFeet", [125, 75])
    arm_cutoff = int(measure.get("torsoArmCutoffAboveFeet", 90))
    mids: list[float] = []
    unfiltered_mids: list[float] = []
    for y in range(bottom - int(torso_lo), bottom - int(torso_hi) + 1):
        if 0 <= y < mask.shape[0]:
            run = _run_containing(mask[y], int(round(hat_center)))
            if run:
                midpoint = (run[0] + run[1]) / 2
                unfiltered_mids.append(midpoint)
                run_width = run[1] - run[0] + 1
                above_feet = bottom - y
                if above_feet > arm_cutoff and run_width > hat_width:
                    continue
                mids.append(midpoint)
    if not mids:
        mids = unfiltered_mids
    if not mids:
        raise RuntimeError("torso band has no foreground pixels")
    torso_center = float(np.median(mids))
    return {
        "top_y": float(top),
        "bottom_y": float(bottom),
        "feet_baseline_y": float(bottom + 1),
        "hat_brim_width": round(hat_width, 3),
        "hat_brim_center_x": round(hat_center, 3),
        "torso_center_x": round(torso_center, 3),
    }


# ---------------------------------------------------------------------------
# Matte / keying
# ---------------------------------------------------------------------------


def _flood_from_border(candidate: np.ndarray) -> np.ndarray:
    h, w = candidate.shape
    seen = np.zeros_like(candidate, dtype=bool)
    queue: deque[tuple[int, int]] = deque()
    for x in range(w):
        for y in (0, h - 1):
            if candidate[y, x] and not seen[y, x]:
                seen[y, x] = True
                queue.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if candidate[y, x] and not seen[y, x]:
                seen[y, x] = True
                queue.append((y, x))
    while queue:
        y, x = queue.popleft()
        if y > 0 and candidate[y - 1, x] and not seen[y - 1, x]:
            seen[y - 1, x] = True
            queue.append((y - 1, x))
        if y + 1 < h and candidate[y + 1, x] and not seen[y + 1, x]:
            seen[y + 1, x] = True
            queue.append((y + 1, x))
        if x > 0 and candidate[y, x - 1] and not seen[y, x - 1]:
            seen[y, x - 1] = True
            queue.append((y, x - 1))
        if x + 1 < w and candidate[y, x + 1] and not seen[y, x + 1]:
            seen[y, x + 1] = True
            queue.append((y, x + 1))
    return seen


def _largest_component(mask: np.ndarray) -> np.ndarray:
    h, w = mask.shape
    seen = np.zeros_like(mask, dtype=bool)
    best: list[tuple[int, int]] = []
    for y in range(h):
        for x in range(w):
            if not mask[y, x] or seen[y, x]:
                continue
            queue: deque[tuple[int, int]] = deque([(y, x)])
            seen[y, x] = True
            points: list[tuple[int, int]] = []
            while queue:
                cy, cx = queue.popleft()
                points.append((cy, cx))
                if cy > 0 and mask[cy - 1, cx] and not seen[cy - 1, cx]:
                    seen[cy - 1, cx] = True
                    queue.append((cy - 1, cx))
                if cy + 1 < h and mask[cy + 1, cx] and not seen[cy + 1, cx]:
                    seen[cy + 1, cx] = True
                    queue.append((cy + 1, cx))
                if cx > 0 and mask[cy, cx - 1] and not seen[cy, cx - 1]:
                    seen[cy, cx - 1] = True
                    queue.append((cy, cx - 1))
                if cx + 1 < w and mask[cy, cx + 1] and not seen[cy, cx + 1]:
                    seen[cy, cx + 1] = True
                    queue.append((cy, cx + 1))
            if len(points) > len(best):
                best = points
    out = np.zeros_like(mask, dtype=bool)
    for y, x in best:
        out[y, x] = True
    return out


def _rgb_to_hsv(rgb: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Vectorised RGB (0-255) -> hue degrees [0,360), saturation [0,1], value [0,1]."""
    f = np.clip(np.asarray(rgb, dtype=np.float64), 0.0, 255.0)
    r, g, b = f[..., 0], f[..., 1], f[..., 2]
    mx = np.max(f, axis=-1)
    mn = np.min(f, axis=-1)
    delta = mx - mn
    hue = np.zeros_like(mx)
    nz = delta > 1e-6
    rmax = (mx == r) & nz
    gmax = (mx == g) & nz & ~rmax
    bmax = (mx == b) & nz & ~rmax & ~gmax
    hue[rmax] = ((g[rmax] - b[rmax]) / delta[rmax]) % 6.0
    hue[gmax] = (b[gmax] - r[gmax]) / delta[gmax] + 2.0
    hue[bmax] = (r[bmax] - g[bmax]) / delta[bmax] + 4.0
    hue = (hue * 60.0) % 360.0
    sat = np.where(mx > 1e-6, delta / np.maximum(mx, 1e-6), 0.0)
    return hue, sat, mx / 255.0


def _hue_distance(hue: np.ndarray, target: float) -> np.ndarray:
    return np.abs(((hue - target + 180.0) % 360.0) - 180.0)


def _despill_green(rgb: np.ndarray) -> np.ndarray:
    """Clamp excess green above max(red, blue), preserving yellow/gold hues."""
    out = rgb.copy()
    limit = np.maximum(out[..., 0], out[..., 2])
    out[..., 1] = np.minimum(out[..., 1], limit)
    return out


def _matte_soft(
    rgb: np.ndarray,
    key: np.ndarray,
    noise: float,
    full: float,
    despill: str,
    spill_full: float | None = None,
    hue_margin: float = 60.0,
) -> np.ndarray:
    f = rgb.astype(np.float64)
    d = np.sqrt(((f - key) ** 2).sum(axis=2))
    use_hue_band = despill == "key-hue" or spill_full is not None
    key_hue = 0.0
    if use_hue_band:
        key_hue = float(_rgb_to_hsv(np.asarray(key, dtype=np.float64).reshape(1, 3))[0][0])
        src_hue, src_sat, _ = _rgb_to_hsv(f)
        in_key_band = (_hue_distance(src_hue, key_hue) <= hue_margin) & (src_sat > 0.15)
        if spill_full is not None:
            ramp = np.where(in_key_band, float(spill_full), float(full))
        else:
            ramp = np.full_like(d, float(full))
        alpha = np.clip((d - noise) / np.maximum(1e-6, ramp - noise), 0.0, 1.0)
    else:
        alpha = np.clip((d - noise) / max(1e-6, full - noise), 0.0, 1.0)
    out = f.copy()
    partial = (alpha > 0.001) & (alpha < 0.999)
    out[partial] = key + (f[partial] - key) / alpha[partial][:, None]
    out = np.clip(out, 0.0, 255.0)
    if despill == "green":
        out = _despill_green(out)
    elif despill == "key-hue":
        # Only touch pixels still sitting in the sampled key's green hue band;
        # warmer flame yellow-green / yellow / orange is preserved untouched.
        out_hue, out_sat, _ = _rgb_to_hsv(out)
        in_key_band = (_hue_distance(out_hue, key_hue) <= hue_margin) & (out_sat > 0.15)
        limit = np.maximum(out[..., 0], out[..., 2])
        out[..., 1] = np.where(in_key_band, np.minimum(out[..., 1], limit), out[..., 1])
    elif despill not in ("none", ""):
        raise ValueError(f"unknown despill mode: {despill}")
    alpha8 = np.clip(alpha * 255.0 + 0.5, 0, 255).astype(np.uint8)
    rgba = np.zeros((*rgb.shape[:2], 4), dtype=np.uint8)
    rgba[..., :3] = np.clip(out + 0.5, 0, 255).astype(np.uint8)
    rgba[..., 3] = alpha8
    return rgba


def _matte_soft_glow_protected(
    rgb: np.ndarray,
    key: np.ndarray,
    noise: float,
    full: float,
    despill: str,
    protect_solid: bool,
) -> np.ndarray:
    f = rgb.astype(np.float64)
    d = np.sqrt(((f - key) ** 2).sum(axis=2))
    alpha = np.clip((d - noise) / max(1e-6, full - noise), 0.0, 1.0)
    r, g, b = f[..., 0], f[..., 1], f[..., 2]
    solid = np.zeros_like(alpha, dtype=bool)
    if protect_solid:
        # Background plus additive glow/sparkle pixels are connected to the
        # frame border through green-dominant blends; the opaque character
        # stays enclosed behind its dark outline.
        candidate = (d < max(40.0, noise)) | ((g >= 185.0) & ((r <= 205.0) | (b <= 170.0)))
        solid = ~_flood_from_border(candidate)
        alpha[solid] = 1.0
    out = f.copy()
    partial = (~solid) & (alpha > 0.001) & (alpha < 0.999)
    out[partial] = key + (f[partial] - key) / alpha[partial][:, None]
    if despill == "green":
        out = _despill_green(out)
    alpha8 = np.clip(alpha * 255.0 + 0.5, 0, 255).astype(np.uint8)
    rgba = np.zeros((*rgb.shape[:2], 4), dtype=np.uint8)
    rgba[..., :3] = np.clip(out + 0.5, 0, 255).astype(np.uint8)
    rgba[..., 3] = alpha8
    rgba[~solid & (alpha <= 0.001), 3] = 0
    return rgba


def _matte_hard_subject(rgb: np.ndarray, key: np.ndarray, threshold: float, despill: str) -> np.ndarray:
    f = rgb.astype(np.float64)
    d = np.sqrt(((f - key) ** 2).sum(axis=2))
    background = _flood_from_border(d < threshold)
    subject = _largest_component(~background)
    out = f.copy()
    if despill == "magenta-edge":
        h, w = subject.shape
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
        boundary = subject & ~interior
        r, g, b = out[..., 0], out[..., 1], out[..., 2]
        spill = boundary & (r > g + 8.0) & (b > g + 6.0)
        # Pull the magenta excess (red+blue over green) on 1px boundary pixels
        # halfway back toward the outline's green channel. Interior pinks
        # (paw pads, ear inner, nose) and all other interior colours are exact.
        out[..., 0] = np.where(spill, g + (r - g) * 0.55, r)
        out[..., 2] = np.where(spill, g + (b - g) * 0.55, b)
    rgba = np.zeros((*rgb.shape[:2], 4), dtype=np.uint8)
    rgba[..., :3] = np.clip(out + 0.5, 0, 255).astype(np.uint8)
    rgba[..., 3] = np.where(subject, 255, 0).astype(np.uint8)
    return rgba


def apply_matte(frame: np.ndarray, key: np.ndarray, matte: dict[str, Any]) -> np.ndarray:
    kind = matte.get("kind", "soft")
    despill = str(matte.get("despill", "green"))
    if kind == "soft":
        rgba = _matte_soft(
            frame,
            key,
            float(matte.get("noiseFloor", 36)),
            float(matte.get("fullDistance", 120)),
            despill,
            float(matte["spillFullDistance"]) if matte.get("spillFullDistance") is not None else None,
            float(matte.get("despillHueMargin", 60)),
        )
        tint = matte.get("tintFloatingMarks")
        if tint:
            rgba = tint_floating_marks(
                rgba,
                tint.get("color", [96, 88, 74]),
                int(tint.get("alphaThreshold", 16)),
                int(tint.get("minPixels", 10)),
            )
        return rgba
    if kind == "soft-glow-protected":
        return _matte_soft_glow_protected(
            frame,
            key,
            float(matte.get("noiseFloor", 36)),
            float(matte.get("fullDistance", 260)),
            despill,
            bool(matte.get("protectSolid", True)),
        )
    if kind == "hard-subject":
        return _matte_hard_subject(frame, key, float(matte.get("backgroundThreshold", 120)), despill)
    raise ValueError(f"unknown matte kind: {kind}")


def floating_mark_mask(alpha: np.ndarray, alpha_threshold: int = 16, min_pixels: int = 10) -> np.ndarray:
    """Mask of floating foreground marks (everything except the largest body component).

    Used by clip-specific matte polish (e.g. tired's floating Z marks): the
    Pippin body is the largest connected alpha component; separate glyphs such
    as Z marks are disconnected components, filtered to drop tiny key noise.
    """
    mask = alpha >= int(alpha_threshold)
    h, w = mask.shape
    seen = np.zeros_like(mask, dtype=bool)
    components: list[list[tuple[int, int]]] = []
    for y in range(h):
        for x in range(w):
            if not mask[y, x] or seen[y, x]:
                continue
            queue: deque[tuple[int, int]] = deque([(y, x)])
            seen[y, x] = True
            points: list[tuple[int, int]] = []
            while queue:
                cy, cx = queue.popleft()
                points.append((cy, cx))
                if cy > 0 and mask[cy - 1, cx] and not seen[cy - 1, cx]:
                    seen[cy - 1, cx] = True
                    queue.append((cy - 1, cx))
                if cy + 1 < h and mask[cy + 1, cx] and not seen[cy + 1, cx]:
                    seen[cy + 1, cx] = True
                    queue.append((cy + 1, cx))
                if cx > 0 and mask[cy, cx - 1] and not seen[cy, cx - 1]:
                    seen[cy, cx - 1] = True
                    queue.append((cy, cx - 1))
                if cx + 1 < w and mask[cy, cx + 1] and not seen[cy, cx + 1]:
                    seen[cy, cx + 1] = True
                    queue.append((cy, cx + 1))
            components.append(points)
    components.sort(key=len, reverse=True)
    out = np.zeros_like(mask, dtype=bool)
    for points in components[1:]:
        if len(points) >= int(min_pixels):
            for y, x in points:
                out[y, x] = True
    return out


def tint_floating_marks(
    rgba: np.ndarray,
    color: list[int] | tuple[int, int, int],
    alpha_threshold: int = 16,
    min_pixels: int = 10,
) -> np.ndarray:
    """Recolour floating glyph marks (Z marks) in the matte, keeping alpha intact."""
    mask = floating_mark_mask(rgba[..., 3], alpha_threshold, min_pixels)
    if not mask.any():
        return rgba
    out = rgba.copy()
    out[mask, 0] = int(color[0])
    out[mask, 1] = int(color[1])
    out[mask, 2] = int(color[2])
    return out


def feather_top_alpha(rgba: np.ndarray, feather_px: float) -> np.ndarray:
    """Feather alpha over the top N source rows so top-edge sparkles have no cut line."""
    if feather_px <= 0:
        return rgba
    out = rgba.copy()
    h = out.shape[0]
    count = min(h, int(math.ceil(feather_px)))
    y = np.arange(count, dtype=np.float64) + 0.5
    t = np.clip(y / float(feather_px), 0.0, 1.0)
    factor = t * t * (3.0 - 2.0 * t)
    out[:count, :, 3] = np.clip(out[:count, :, 3].astype(np.float64) * factor[:, None] + 0.5, 0, 255).astype(np.uint8)
    return out


# ---------------------------------------------------------------------------
# Normalisation transform into the shared anchor/viewport space
# ---------------------------------------------------------------------------


def canvas_metrics(anchor_cfg: dict[str, Any], max_display_height: float, scale_factor: float = 1.0) -> dict[str, float]:
    viewport = anchor_cfg["viewport"]
    target_height = 2.0 * float(max_display_height) * float(scale_factor)
    canvas_h = max(1, int(round(target_height)))
    canvas_w = max(1, int(round(canvas_h * float(viewport["w"]) / float(viewport["h"]))))
    k = canvas_h / float(viewport["h"])
    anchor_x = int(round((float(viewport["anchorX"]) - float(viewport["x"])) * k))
    anchor_y = int(round((float(viewport["anchorY"]) - float(viewport["y"])) * k))
    return {
        "k": k,
        "w": canvas_w,
        "h": canvas_h,
        "anchor_x": anchor_x,
        "anchor_y": anchor_y,
    }


def transform_to_canvas(
    rgba: np.ndarray,
    scale: float,
    dx: float,
    dy: float,
    anchor_cfg: dict[str, Any],
    metrics: dict[str, float],
) -> np.ndarray:
    """Premultiplied resample into the shared anchor/viewport canvas (no edge halos)."""
    viewport = anchor_cfg["viewport"]
    out_w = int(metrics["w"])
    out_h = int(metrics["h"])
    k = float(metrics["k"])
    alpha = rgba[..., 3].astype(np.float32) / 255.0
    premult = np.empty_like(rgba, dtype=np.uint8)
    for channel in range(3):
        premult[..., channel] = np.clip(rgba[..., channel].astype(np.float32) * alpha + 0.5, 0, 255).astype(np.uint8)
    premult[..., 3] = rgba[..., 3]
    image = Image.fromarray(premult, "RGBA")
    inv_scale = 1.0 / (k * scale)
    affine = (
        inv_scale,
        0.0,
        (float(viewport["x"]) - dx) / scale,
        0.0,
        inv_scale,
        (float(viewport["y"]) - dy) / scale,
    )
    try:
        transformed = image.transform((out_w, out_h), Image.Transform.AFFINE, affine, resample=Image.Resampling.LANCZOS)
    except ValueError:
        transformed = image.transform((out_w, out_h), Image.Transform.AFFINE, affine, resample=Image.Resampling.BICUBIC)
    arr = np.array(transformed, dtype=np.float32)
    alpha_out = arr[..., 3] / 255.0
    result = np.zeros((out_h, out_w, 4), dtype=np.uint8)
    visible = alpha_out > 0.0001
    rgb = np.zeros((out_h, out_w, 3), dtype=np.float32)
    rgb[visible] = arr[..., :3][visible] / alpha_out[visible, None]
    result[..., :3] = np.clip(rgb + 0.5, 0, 255).astype(np.uint8)
    result[..., 3] = np.clip(arr[..., 3] + 0.5, 0, 255).astype(np.uint8)
    return result


@dataclass
class FrameArtifact:
    src: int
    canvas: np.ndarray  # full shared canvas RGBA
    crop: tuple[int, int, int, int]  # x, y, w, h in canvas px
    ox: int
    oy: int


def trim_to_alpha(canvas: np.ndarray, anchor_x: int, anchor_y: int, src: int, alpha_min: int = 1) -> FrameArtifact:
    ys, xs = np.where(canvas[..., 3] >= alpha_min)
    if len(ys) == 0:
        return FrameArtifact(src=src, canvas=canvas, crop=(0, 0, 1, 1), ox=-anchor_x, oy=-anchor_y)
    x0, x1 = int(xs.min()), int(xs.max())
    y0, y1 = int(ys.min()), int(ys.max())
    return FrameArtifact(
        src=src,
        canvas=canvas,
        crop=(x0, y0, x1 - x0 + 1, y1 - y0 + 1),
        ox=x0 - anchor_x,
        oy=y0 - anchor_y,
    )


# ---------------------------------------------------------------------------
# Packing + WebP
# ---------------------------------------------------------------------------


def _shelf_layout(frames: list[FrameArtifact], target_w: int, padding: int):
    order = sorted(range(len(frames)), key=lambda i: (-frames[i].crop[3], -frames[i].crop[2], frames[i].src))
    placements: dict[int, tuple[int, int]] = {}
    x = padding
    y = padding
    row_h = 0
    used_w = 0
    for index in order:
        _, _, w, h = frames[index].crop
        if x > padding and x + w + padding > target_w:
            x = padding
            y += row_h + padding
            row_h = 0
        placements[index] = (x, y)
        x += w + padding
        row_h = max(row_h, h)
        used_w = max(used_w, x)
    return placements, max(1, used_w), max(1, y + row_h + padding)


def pack_frames(frames: list[FrameArtifact], padding: int = 2) -> tuple[np.ndarray, list[dict[str, int]]]:
    """Shelf-pack trimmed frames into one transparent WebP sheet (best of a few widths)."""
    total_area = sum(f.crop[2] * f.crop[3] for f in frames)
    max_w = max(f.crop[2] for f in frames)
    estimate = max(max_w + 2 * padding, int(math.ceil(math.sqrt(total_area * 1.18))))
    candidates = sorted(
        {
            max(max_w + 2 * padding, int(round(estimate * factor)))
            for factor in (0.62, 0.72, 0.82, 0.92, 1.0, 1.1, 1.22, 1.36)
        }
    )
    best = None
    for target_w in candidates:
        placements, atlas_w, atlas_h = _shelf_layout(frames, target_w, padding)
        area = atlas_w * atlas_h
        if best is None or area < best[0]:
            best = (area, atlas_w, atlas_h, placements)
    assert best is not None
    _, atlas_w, atlas_h, placements = best
    atlas = np.zeros((atlas_h, atlas_w, 4), dtype=np.uint8)
    metadata: list[dict[str, int]] = []
    for index, frame in enumerate(frames):
        cx, cy, cw, ch = frame.crop
        px, py = placements[index]
        atlas[py : py + ch, px : px + cw] = frame.canvas[cy : cy + ch, cx : cx + cw]
        metadata.append({"src": frame.src, "x": px, "y": py, "w": cw, "h": ch, "ox": frame.ox, "oy": frame.oy})
    return atlas, metadata


def encode_webp(image: np.ndarray, path: str, quality: int, method: int = 4, alpha_quality: int | None = None) -> bytes:
    options = {"quality": int(quality), "method": int(method), "exact": False}
    if alpha_quality is not None:
        options["alpha_quality"] = int(alpha_quality)
    Image.fromarray(image, "RGBA").save(path, "WEBP", **options)
    with open(path, "rb") as handle:
        return handle.read()
