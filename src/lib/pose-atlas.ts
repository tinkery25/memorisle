// AUTO-GENERATED pose atlas metadata — edit scripts/pippin-atlas configs, not this file.
// Built by scripts/pippin-atlas/build_pose_atlases.py (npm run atlas:pippin).
// Shared anchor/viewport: scripts/pippin-atlas/anchor.json (reference clip: idle frame 0).
// Frames are trimmed in the shared anchor space; ox/oy are offsets from the anchor in canvas px.
// Canvas height is 2x the largest display height used by call sites of that pose (scaled down
// and reported by the pipeline only if a lossy WebP would exceed the 300 KB budget).

export type PoseAtlasMode = 'loop' | 'once' | 'once-then-loop';
export type PoseAtlasFrame = { src: number; x: number; y: number; w: number; h: number; ox: number; oy: number };
export type PoseAtlas = {
  pose: string;
  file: string;
  poster: string;
  posterFrame: number;
  mode: PoseAtlasMode;
  fps: number;
  frameMs: number;
  canvas: { w: number; h: number };
  anchor: { x: number; y: number };
  aspect: number;
  maxDisplayHeight: number;
  textureScale: number;
  sourceScale: number;
  pingPong: boolean;
  glow?: 'warm';
  frames: PoseAtlasFrame[];
};

export const POSE_ATLASES = {
  "idle": {
    "pose": "idle",
    "file": "/pippin/poses/idle.webp",
    "poster": "/pippin/poses/idle-poster.webp",
    "posterFrame": 0,
    "mode": "loop",
    "fps": 10.0,
    "frameMs": 100.0,
    "canvas": {
      "w": 255,
      "h": 224
    },
    "anchor": {
      "x": 123,
      "y": 219
    },
    "aspect": 1.138393,
    "maxDisplayHeight": 112.0,
    "textureScale": 1.0,
    "sourceScale": 1.0,
    "pingPong": false,
    "frames": [
      {
        "src": 0,
        "x": 145,
        "y": 868,
        "w": 140,
        "h": 168,
        "ox": -54,
        "oy": -168
      },
      {
        "src": 1,
        "x": 287,
        "y": 868,
        "w": 140,
        "h": 168,
        "ox": -54,
        "oy": -168
      },
      {
        "src": 2,
        "x": 584,
        "y": 697,
        "w": 141,
        "h": 168,
        "ox": -54,
        "oy": -168
      },
      {
        "src": 3,
        "x": 2,
        "y": 697,
        "w": 141,
        "h": 169,
        "ox": -54,
        "oy": -169
      },
      {
        "src": 4,
        "x": 577,
        "y": 525,
        "w": 142,
        "h": 169,
        "ox": -54,
        "oy": -169
      },
      {
        "src": 5,
        "x": 431,
        "y": 525,
        "w": 144,
        "h": 169,
        "ox": -55,
        "oy": -169
      },
      {
        "src": 6,
        "x": 582,
        "y": 351,
        "w": 146,
        "h": 170,
        "ox": -56,
        "oy": -170
      },
      {
        "src": 7,
        "x": 432,
        "y": 351,
        "w": 148,
        "h": 170,
        "ox": -57,
        "oy": -170
      },
      {
        "src": 8,
        "x": 142,
        "y": 351,
        "w": 150,
        "h": 171,
        "ox": -58,
        "oy": -171
      },
      {
        "src": 9,
        "x": 312,
        "y": 177,
        "w": 152,
        "h": 172,
        "ox": -59,
        "oy": -172
      },
      {
        "src": 10,
        "x": 2,
        "y": 177,
        "w": 153,
        "h": 172,
        "ox": -60,
        "oy": -172
      },
      {
        "src": 11,
        "x": 613,
        "y": 2,
        "w": 154,
        "h": 172,
        "ox": -61,
        "oy": -172
      },
      {
        "src": 12,
        "x": 157,
        "y": 177,
        "w": 153,
        "h": 172,
        "ox": -61,
        "oy": -172
      },
      {
        "src": 13,
        "x": 2,
        "y": 2,
        "w": 154,
        "h": 173,
        "ox": -63,
        "oy": -173
      },
      {
        "src": 14,
        "x": 158,
        "y": 2,
        "w": 152,
        "h": 173,
        "ox": -63,
        "oy": -173
      },
      {
        "src": 15,
        "x": 312,
        "y": 2,
        "w": 150,
        "h": 173,
        "ox": -63,
        "oy": -173
      },
      {
        "src": 16,
        "x": 464,
        "y": 2,
        "w": 147,
        "h": 173,
        "ox": -63,
        "oy": -173
      },
      {
        "src": 17,
        "x": 466,
        "y": 177,
        "w": 144,
        "h": 172,
        "ox": -62,
        "oy": -172
      },
      {
        "src": 18,
        "x": 612,
        "y": 177,
        "w": 139,
        "h": 172,
        "ox": -60,
        "oy": -172
      },
      {
        "src": 19,
        "x": 2,
        "y": 351,
        "w": 138,
        "h": 172,
        "ox": -60,
        "oy": -172
      },
      {
        "src": 20,
        "x": 294,
        "y": 351,
        "w": 136,
        "h": 171,
        "ox": -58,
        "oy": -171
      },
      {
        "src": 21,
        "x": 143,
        "y": 525,
        "w": 134,
        "h": 170,
        "ox": -56,
        "oy": -170
      },
      {
        "src": 22,
        "x": 2,
        "y": 525,
        "w": 139,
        "h": 170,
        "ox": -59,
        "oy": -170
      },
      {
        "src": 23,
        "x": 145,
        "y": 697,
        "w": 141,
        "h": 169,
        "ox": -59,
        "oy": -169
      },
      {
        "src": 24,
        "x": 2,
        "y": 868,
        "w": 141,
        "h": 168,
        "ox": -59,
        "oy": -168
      },
      {
        "src": 25,
        "x": 439,
        "y": 697,
        "w": 143,
        "h": 168,
        "ox": -59,
        "oy": -168
      },
      {
        "src": 26,
        "x": 578,
        "y": 868,
        "w": 145,
        "h": 167,
        "ox": -59,
        "oy": -167
      },
      {
        "src": 27,
        "x": 429,
        "y": 868,
        "w": 147,
        "h": 167,
        "ox": -59,
        "oy": -167
      },
      {
        "src": 28,
        "x": 288,
        "y": 697,
        "w": 149,
        "h": 168,
        "ox": -59,
        "oy": -168
      },
      {
        "src": 29,
        "x": 279,
        "y": 525,
        "w": 150,
        "h": 169,
        "ox": -59,
        "oy": -169
      }
    ]
  },
  "celebration": {
    "pose": "celebration",
    "file": "/pippin/poses/celebration.webp",
    "poster": "/pippin/poses/celebration-poster.webp",
    "posterFrame": 10,
    "mode": "once",
    "fps": 10.0,
    "frameMs": 100.0,
    "canvas": {
      "w": 269,
      "h": 237
    },
    "anchor": {
      "x": 130,
      "y": 232
    },
    "aspect": 1.135021,
    "maxDisplayHeight": 190.0,
    "textureScale": 0.6243,
    "sourceScale": 1.043948,
    "pingPong": false,
    "frames": [
      {
        "src": 0,
        "x": 314,
        "y": 850,
        "w": 150,
        "h": 183,
        "ox": -57,
        "oy": -182
      },
      {
        "src": 1,
        "x": 159,
        "y": 850,
        "w": 153,
        "h": 183,
        "ox": -59,
        "oy": -182
      },
      {
        "src": 2,
        "x": 2,
        "y": 850,
        "w": 155,
        "h": 184,
        "ox": -61,
        "oy": -183
      },
      {
        "src": 3,
        "x": 1070,
        "y": 654,
        "w": 156,
        "h": 184,
        "ox": -62,
        "oy": -183
      },
      {
        "src": 4,
        "x": 651,
        "y": 850,
        "w": 152,
        "h": 177,
        "ox": -60,
        "oy": -176
      },
      {
        "src": 5,
        "x": 805,
        "y": 850,
        "w": 154,
        "h": 166,
        "ox": -64,
        "oy": -165
      },
      {
        "src": 6,
        "x": 961,
        "y": 850,
        "w": 155,
        "h": 156,
        "ox": -68,
        "oy": -155
      },
      {
        "src": 7,
        "x": 1118,
        "y": 850,
        "w": 155,
        "h": 154,
        "ox": -68,
        "oy": -153
      },
      {
        "src": 8,
        "x": 466,
        "y": 850,
        "w": 183,
        "h": 182,
        "ox": -82,
        "oy": -182
      },
      {
        "src": 9,
        "x": 611,
        "y": 451,
        "w": 177,
        "h": 197,
        "ox": -85,
        "oy": -203
      },
      {
        "src": 10,
        "x": 436,
        "y": 451,
        "w": 173,
        "h": 198,
        "ox": -83,
        "oy": -207
      },
      {
        "src": 11,
        "x": 790,
        "y": 451,
        "w": 174,
        "h": 197,
        "ox": -80,
        "oy": -213
      },
      {
        "src": 12,
        "x": 230,
        "y": 451,
        "w": 204,
        "h": 199,
        "ox": -79,
        "oy": -219
      },
      {
        "src": 13,
        "x": 2,
        "y": 654,
        "w": 202,
        "h": 194,
        "ox": -76,
        "oy": -223
      },
      {
        "src": 14,
        "x": 641,
        "y": 654,
        "w": 213,
        "h": 191,
        "ox": -75,
        "oy": -223
      },
      {
        "src": 15,
        "x": 856,
        "y": 654,
        "w": 212,
        "h": 191,
        "ox": -75,
        "oy": -223
      },
      {
        "src": 16,
        "x": 426,
        "y": 654,
        "w": 213,
        "h": 192,
        "ox": -75,
        "oy": -223
      },
      {
        "src": 17,
        "x": 966,
        "y": 451,
        "w": 213,
        "h": 194,
        "ox": -74,
        "oy": -223
      },
      {
        "src": 18,
        "x": 2,
        "y": 451,
        "w": 226,
        "h": 201,
        "ox": -87,
        "oy": -223
      },
      {
        "src": 19,
        "x": 891,
        "y": 228,
        "w": 232,
        "h": 211,
        "ox": -101,
        "oy": -222
      },
      {
        "src": 20,
        "x": 678,
        "y": 228,
        "w": 211,
        "h": 219,
        "ox": -104,
        "oy": -222
      },
      {
        "src": 21,
        "x": 454,
        "y": 2,
        "w": 218,
        "h": 224,
        "ox": -110,
        "oy": -223
      },
      {
        "src": 22,
        "x": 674,
        "y": 2,
        "w": 216,
        "h": 224,
        "ox": -106,
        "oy": -223
      },
      {
        "src": 23,
        "x": 230,
        "y": 2,
        "w": 222,
        "h": 224,
        "ox": -108,
        "oy": -223
      },
      {
        "src": 24,
        "x": 2,
        "y": 2,
        "w": 226,
        "h": 224,
        "ox": -110,
        "oy": -223
      },
      {
        "src": 25,
        "x": 232,
        "y": 228,
        "w": 229,
        "h": 220,
        "ox": -112,
        "oy": -219
      },
      {
        "src": 26,
        "x": 2,
        "y": 228,
        "w": 228,
        "h": 221,
        "ox": -115,
        "oy": -220
      },
      {
        "src": 27,
        "x": 892,
        "y": 2,
        "w": 232,
        "h": 222,
        "ox": -118,
        "oy": -221
      },
      {
        "src": 28,
        "x": 463,
        "y": 228,
        "w": 213,
        "h": 220,
        "ox": -121,
        "oy": -219
      },
      {
        "src": 29,
        "x": 206,
        "y": 654,
        "w": 218,
        "h": 193,
        "ox": -124,
        "oy": -192
      }
    ]
  },
  "encourage": {
    "pose": "encourage",
    "file": "/pippin/poses/encourage.webp",
    "poster": "/pippin/poses/encourage-poster.webp",
    "posterFrame": 14,
    "mode": "once",
    "fps": 10.0,
    "frameMs": 100.0,
    "canvas": {
      "w": 355,
      "h": 312
    },
    "anchor": {
      "x": 171,
      "y": 305
    },
    "aspect": 1.137821,
    "maxDisplayHeight": 156.0,
    "textureScale": 1.0,
    "sourceScale": 0.981622,
    "pingPong": false,
    "glow": "warm",
    "frames": [
      {
        "src": 0,
        "x": 890,
        "y": 2,
        "w": 197,
        "h": 221,
        "ox": -75,
        "oy": -221
      },
      {
        "src": 1,
        "x": 2,
        "y": 225,
        "w": 197,
        "h": 221,
        "ox": -75,
        "oy": -221
      },
      {
        "src": 2,
        "x": 201,
        "y": 225,
        "w": 196,
        "h": 221,
        "ox": -75,
        "oy": -221
      },
      {
        "src": 3,
        "x": 403,
        "y": 890,
        "w": 197,
        "h": 219,
        "ox": -75,
        "oy": -219
      },
      {
        "src": 4,
        "x": 203,
        "y": 890,
        "w": 198,
        "h": 219,
        "ox": -76,
        "oy": -219
      },
      {
        "src": 5,
        "x": 2,
        "y": 890,
        "w": 199,
        "h": 219,
        "ox": -77,
        "oy": -218
      },
      {
        "src": 6,
        "x": 846,
        "y": 669,
        "w": 203,
        "h": 219,
        "ox": -79,
        "oy": -218
      },
      {
        "src": 7,
        "x": 446,
        "y": 1111,
        "w": 206,
        "h": 218,
        "ox": -80,
        "oy": -217
      },
      {
        "src": 8,
        "x": 426,
        "y": 669,
        "w": 208,
        "h": 219,
        "ox": -81,
        "oy": -219
      },
      {
        "src": 9,
        "x": 636,
        "y": 669,
        "w": 208,
        "h": 219,
        "ox": -80,
        "oy": -219
      },
      {
        "src": 10,
        "x": 215,
        "y": 669,
        "w": 209,
        "h": 219,
        "ox": -80,
        "oy": -219
      },
      {
        "src": 11,
        "x": 467,
        "y": 448,
        "w": 218,
        "h": 219,
        "ox": -90,
        "oy": -219
      },
      {
        "src": 12,
        "x": 2,
        "y": 448,
        "w": 231,
        "h": 219,
        "ox": -102,
        "oy": -219
      },
      {
        "src": 13,
        "x": 2,
        "y": 2,
        "w": 234,
        "h": 221,
        "ox": -105,
        "oy": -221
      },
      {
        "src": 14,
        "x": 238,
        "y": 2,
        "w": 233,
        "h": 221,
        "ox": -105,
        "oy": -221
      },
      {
        "src": 15,
        "x": 842,
        "y": 225,
        "w": 233,
        "h": 219,
        "ox": -106,
        "oy": -219
      },
      {
        "src": 16,
        "x": 235,
        "y": 448,
        "w": 230,
        "h": 219,
        "ox": -106,
        "oy": -219
      },
      {
        "src": 17,
        "x": 399,
        "y": 225,
        "w": 229,
        "h": 220,
        "ox": -106,
        "oy": -219
      },
      {
        "src": 18,
        "x": 602,
        "y": 890,
        "w": 228,
        "h": 218,
        "ox": -106,
        "oy": -218
      },
      {
        "src": 19,
        "x": 832,
        "y": 890,
        "w": 227,
        "h": 218,
        "ox": -106,
        "oy": -218
      },
      {
        "src": 20,
        "x": 2,
        "y": 1111,
        "w": 225,
        "h": 218,
        "ox": -105,
        "oy": -218
      },
      {
        "src": 21,
        "x": 687,
        "y": 448,
        "w": 215,
        "h": 219,
        "ox": -94,
        "oy": -219
      },
      {
        "src": 22,
        "x": 630,
        "y": 225,
        "w": 210,
        "h": 220,
        "ox": -88,
        "oy": -220
      },
      {
        "src": 23,
        "x": 473,
        "y": 2,
        "w": 209,
        "h": 221,
        "ox": -87,
        "oy": -221
      },
      {
        "src": 24,
        "x": 2,
        "y": 669,
        "w": 211,
        "h": 219,
        "ox": -88,
        "oy": -219
      },
      {
        "src": 25,
        "x": 229,
        "y": 1111,
        "w": 215,
        "h": 218,
        "ox": -90,
        "oy": -218
      },
      {
        "src": 26,
        "x": 879,
        "y": 1111,
        "w": 220,
        "h": 216,
        "ox": -93,
        "oy": -216
      },
      {
        "src": 27,
        "x": 654,
        "y": 1111,
        "w": 223,
        "h": 217,
        "ox": -95,
        "oy": -217
      },
      {
        "src": 28,
        "x": 904,
        "y": 448,
        "w": 212,
        "h": 219,
        "ox": -83,
        "oy": -219
      },
      {
        "src": 29,
        "x": 684,
        "y": 2,
        "w": 204,
        "h": 221,
        "ox": -76,
        "oy": -221
      }
    ]
  }
} as const satisfies Partial<Record<string, PoseAtlas>>;

export type PoseAtlasId = keyof typeof POSE_ATLASES;

export function getPoseAtlas(pose: string): PoseAtlas | undefined {
  return (POSE_ATLASES as Record<string, PoseAtlas | undefined>)[pose];
}
