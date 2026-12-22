// AUTO-GENERATED atlas metadata — edit the atlas pipeline, not this file.
// Frames are cut from reference/gallop.gif (640x360, 10 fps), matted to
// transparency (clipped right-facing tails 05-09 grafted from the drawn f12
// tail), and packed at 2x the 92px max display height into:
//   public/pippin/explorer/right.webp  (8 frames, f05-f12)
//   public/pippin/explorer/turn.webp   (6 frames, f13-f18, played once)
//   public/pippin/explorer/left.webp   (12 frames, f19-f30, drawn left-facing)
//   public/pippin/explorer/poster.webp (still / placeholder = right frame 6)
// Canvas is 482x206 logical px with the torso anchor at its centre.

export type ExplorerAtlasFrame = { src: number; x: number; y: number; w: number; h: number; ox: number; oy: number };
export type ExplorerAtlasSegment = { file: string; w: number; h: number; frames: ExplorerAtlasFrame[] };

export const EXPLORER_CANVAS = { w: 482, h: 206, scale: 0.72 } as const;

export const EXPLORER_ATLASES: Record<'right' | 'turn' | 'left', ExplorerAtlasSegment> = 
{
  "right": {
    "file": "/pippin/explorer/right.webp",
    "w": 970,
    "h": 495,
    "frames": [
      {
        "src": 5,
        "x": 329,
        "y": 342,
        "w": 307,
        "h": 149,
        "ox": -198.9,
        "oy": -65.5
      },
      {
        "src": 6,
        "x": 331,
        "y": 175,
        "w": 305,
        "h": 161,
        "ox": -187.75,
        "oy": -77.97
      },
      {
        "src": 7,
        "x": 0,
        "y": 175,
        "w": 327,
        "h": 163,
        "ox": -212.48,
        "oy": -79.7
      },
      {
        "src": 8,
        "x": 0,
        "y": 0,
        "w": 344,
        "h": 171,
        "ox": -228.13,
        "oy": -86.58
      },
      {
        "src": 9,
        "x": 348,
        "y": 0,
        "w": 361,
        "h": 169,
        "ox": -235.15,
        "oy": -89.17
      },
      {
        "src": 10,
        "x": 640,
        "y": 175,
        "w": 330,
        "h": 154,
        "ox": -193.1,
        "oy": -85.64
      },
      {
        "src": 11,
        "x": 0,
        "y": 342,
        "w": 325,
        "h": 153,
        "ox": -194.14,
        "oy": -76.86
      },
      {
        "src": 12,
        "x": 640,
        "y": 342,
        "w": 312,
        "h": 149,
        "ox": -196.98,
        "oy": -71.26
      }
    ]
  },
  "turn": {
    "file": "/pippin/explorer/turn.webp",
    "w": 841,
    "h": 340,
    "frames": [
      {
        "src": 13,
        "x": 195,
        "y": 180,
        "w": 302,
        "h": 152,
        "ox": -211.18,
        "oy": -72.76
      },
      {
        "src": 14,
        "x": 589,
        "y": 0,
        "w": 252,
        "h": 161,
        "ox": -190.08,
        "oy": -83.03
      },
      {
        "src": 15,
        "x": 198,
        "y": 0,
        "w": 217,
        "h": 171,
        "ox": -151.61,
        "oy": -86.22
      },
      {
        "src": 16,
        "x": 0,
        "y": 0,
        "w": 194,
        "h": 176,
        "ox": -123.32,
        "oy": -86.92
      },
      {
        "src": 17,
        "x": 419,
        "y": 0,
        "w": 166,
        "h": 171,
        "ox": -79.39,
        "oy": -80.47
      },
      {
        "src": 18,
        "x": 0,
        "y": 180,
        "w": 191,
        "h": 160,
        "ox": -100.18,
        "oy": -74.23
      }
    ]
  },
  "left": {
    "file": "/pippin/explorer/left.webp",
    "w": 981,
    "h": 703,
    "frames": [
      {
        "src": 19,
        "x": 255,
        "y": 0,
        "w": 221,
        "h": 176,
        "ox": -141.09,
        "oy": -88.0
      },
      {
        "src": 20,
        "x": 0,
        "y": 0,
        "w": 251,
        "h": 183,
        "ox": -145.7,
        "oy": -97.26
      },
      {
        "src": 21,
        "x": 303,
        "y": 187,
        "w": 275,
        "h": 173,
        "ox": -146.14,
        "oy": -85.78
      },
      {
        "src": 22,
        "x": 646,
        "y": 367,
        "w": 300,
        "h": 170,
        "ox": -152.52,
        "oy": -85.72
      },
      {
        "src": 23,
        "x": 0,
        "y": 367,
        "w": 315,
        "h": 171,
        "ox": -156.06,
        "oy": -88.37
      },
      {
        "src": 24,
        "x": 651,
        "y": 542,
        "w": 330,
        "h": 154,
        "ox": -164.64,
        "oy": -82.76
      },
      {
        "src": 25,
        "x": 0,
        "y": 542,
        "w": 323,
        "h": 161,
        "ox": -163.66,
        "oy": -76.53
      },
      {
        "src": 26,
        "x": 327,
        "y": 542,
        "w": 320,
        "h": 158,
        "ox": -166.83,
        "oy": -73.97
      },
      {
        "src": 27,
        "x": 319,
        "y": 367,
        "w": 323,
        "h": 171,
        "ox": -174.09,
        "oy": -86.58
      },
      {
        "src": 28,
        "x": 480,
        "y": 0,
        "w": 320,
        "h": 176,
        "ox": -172.25,
        "oy": -91.95
      },
      {
        "src": 29,
        "x": 582,
        "y": 187,
        "w": 298,
        "h": 173,
        "ox": -164.84,
        "oy": -87.22
      },
      {
        "src": 30,
        "x": 0,
        "y": 187,
        "w": 299,
        "h": 176,
        "ox": -163.55,
        "oy": -91.23
      }
    ]
  }
};
