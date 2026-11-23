/**
 * Generate Lottie JSON vector untuk persona Reno (idle / thinking / talking).
 * Warna brand: helm #D81435, wajah putih, aksen hitam.
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const outDir = join(__dirname, "../public/brand/reno-lottie");
mkdirSync(outDir, { recursive: true });

const RED = [0.847, 0.078, 0.208, 1];
const WHITE = [1, 1, 1, 1];
const BLACK = [0.08, 0.05, 0.06, 1];
const CREAM = [1, 0.98, 0.97, 1];

function staticVal(v) {
  return { a: 0, k: v };
}

function keyframes(frames) {
  // frames: [{ t, s, e? }]
  return {
    a: 1,
    k: frames.map((frame, index) => {
      const next = frames[index + 1];
      const item = {
        t: frame.t,
        s: frame.s,
        i: { x: 0.667, y: 1 },
        o: { x: 0.333, y: 0 },
      };
      if (next) item.e = next.s;
      return item;
    }),
  };
}

function ellipse(size, pos = [0, 0]) {
  return {
    ty: "el",
    p: staticVal(pos),
    s: staticVal(size),
  };
}

function fill(color, opacity = 100) {
  return {
    ty: "fl",
    c: staticVal(color),
    o: staticVal(opacity),
    r: 1,
  };
}

function stroke(color, width = 3, opacity = 100) {
  return {
    ty: "st",
    c: staticVal(color),
    o: staticVal(opacity),
    w: staticVal(width),
    lc: 2,
    lj: 2,
  };
}

function transform({ p = [0, 0], s = [100, 100, 100], r = 0, o = 100, a = [0, 0], animated = {} } = {}) {
  return {
    o: animated.o ?? staticVal(o),
    r: animated.r ?? staticVal(r),
    p: animated.p ?? staticVal(Array.isArray(p[0]) ? p : [...p, 0]),
    a: staticVal([...a, 0].slice(0, 3)),
    s: animated.s ?? staticVal(s),
  };
}

function shapeLayer({ nm, ind, shapes, ks, ip = 0, op = 60 }) {
  return {
    ddd: 0,
    ind,
    ty: 4,
    nm,
    sr: 1,
    ks,
    ao: 0,
    shapes: [
      {
        ty: "gr",
        nm: `${nm} Group`,
        it: [...shapes, { ty: "tr", p: staticVal([0, 0]), a: staticVal([0, 0]), s: staticVal([100, 100]), r: staticVal(0), o: staticVal(100), sk: staticVal(0), sa: staticVal(0), nm: "Transform" }],
      },
    ],
    ip,
    op,
    st: 0,
    bm: 0,
  };
}

function baseDoc(nm, layers, op = 60) {
  return {
    v: "5.7.4",
    fr: 30,
    ip: 0,
    op,
    w: 200,
    h: 200,
    nm,
    ddd: 0,
    assets: [],
    layers,
  };
}

function renoBodyLayers({ bobY = true, tilt = false, blink = true, mouthTalk = false, thinkingDots = false, op = 60 }) {
  const layers = [];
  let ind = 1;

  // Thinking dots (above head)
  if (thinkingDots) {
    for (let i = 0; i < 3; i += 1) {
      const x = 78 + i * 22;
      const delay = i * 8;
      layers.push(
        shapeLayer({
          nm: `Think Dot ${i + 1}`,
          ind: ind++,
          op,
          ks: transform({
            p: [x, 42],
            animated: {
              p: keyframes([
                { t: delay, s: [x, 48, 0] },
                { t: delay + 10, s: [x, 34, 0] },
                { t: delay + 20, s: [x, 48, 0] },
                { t: delay + 40, s: [x, 48, 0] },
                { t: op, s: [x, 48, 0] },
              ]),
              o: keyframes([
                { t: delay, s: [40] },
                { t: delay + 10, s: [100] },
                { t: delay + 20, s: [40] },
                { t: op, s: [40] },
              ]),
            },
          }),
          shapes: [ellipse([14, 14]), fill(RED)],
        }),
      );
    }
  }

  // Infinity crest
  layers.push(
    shapeLayer({
      nm: "Crest",
      ind: ind++,
      op,
      ks: transform({
        p: [100, 58],
        animated: thinkingDots
          ? {
              r: keyframes([
                { t: 0, s: [-8] },
                { t: 30, s: [8] },
                { t: 60, s: [-8] },
              ]),
            }
          : undefined,
      }),
      shapes: [ellipse([52, 28]), fill(RED), ellipse([28, 12]), fill(WHITE)],
    }),
  );

  // Helmet
  const helmetBob = bobY
    ? keyframes([
        { t: 0, s: [100, 112, 0] },
        { t: 30, s: [100, 106, 0] },
        { t: 60, s: [100, 112, 0] },
      ])
    : undefined;
  const helmetTilt = tilt
    ? keyframes([
        { t: 0, s: [-4] },
        { t: 15, s: [5] },
        { t: 30, s: [-3] },
        { t: 45, s: [4] },
        { t: 60, s: [-4] },
      ])
    : undefined;

  layers.push(
    shapeLayer({
      nm: "Helmet",
      ind: ind++,
      op,
      ks: transform({
        p: [100, 112],
        animated: {
          p: helmetBob,
          r: helmetTilt,
        },
      }),
      shapes: [ellipse([120, 112]), fill(RED)],
    }),
  );

  // Visor / face plate
  layers.push(
    shapeLayer({
      nm: "Visor",
      ind: ind++,
      op,
      ks: transform({
        p: [100, 118],
        animated: {
          p: helmetBob
            ? keyframes([
                { t: 0, s: [100, 118, 0] },
                { t: 30, s: [100, 112, 0] },
                { t: 60, s: [100, 118, 0] },
              ])
            : undefined,
          r: helmetTilt,
        },
      }),
      shapes: [ellipse([78, 70]), fill(BLACK)],
    }),
  );

  // Face
  layers.push(
    shapeLayer({
      nm: "Face",
      ind: ind++,
      op,
      ks: transform({
        p: [100, 118],
        animated: {
          p: helmetBob
            ? keyframes([
                { t: 0, s: [100, 118, 0] },
                { t: 30, s: [100, 112, 0] },
                { t: 60, s: [100, 118, 0] },
              ])
            : undefined,
          r: helmetTilt,
        },
      }),
      shapes: [ellipse([62, 54]), fill(CREAM)],
    }),
  );

  // Eyes
  const eyeY = blink
    ? keyframes([
        { t: 0, s: [100, 100, 100] },
        { t: 38, s: [100, 100, 100] },
        { t: 40, s: [100, 8, 100] },
        { t: 42, s: [100, 100, 100] },
        { t: 60, s: [100, 100, 100] },
      ])
    : thinkingDots
      ? keyframes([
          { t: 0, s: [100, 100, 100] },
          { t: 20, s: [100, 100, 100] },
          { t: 30, s: [115, 90, 100] },
          { t: 45, s: [85, 100, 100] },
          { t: 60, s: [100, 100, 100] },
        ])
      : undefined;

  for (const [name, x] of [
    ["Eye L", 84],
    ["Eye R", 116],
  ]) {
    layers.push(
      shapeLayer({
        nm: name,
        ind: ind++,
        op,
        ks: transform({
          p: [x, 112],
          animated: {
            p: helmetBob
              ? keyframes([
                  { t: 0, s: [x, 112, 0] },
                  { t: 30, s: [x, 106, 0] },
                  { t: 60, s: [x, 112, 0] },
                ])
              : undefined,
            s: eyeY,
            r: helmetTilt,
          },
        }),
        shapes: [ellipse([16, 20]), fill(BLACK), ellipse([5, 5], [-3, -4]), fill(WHITE)],
      }),
    );
  }

  // Mouth
  if (mouthTalk) {
    layers.push(
      shapeLayer({
        nm: "Mouth Talk",
        ind: ind++,
        op,
        ks: transform({
          p: [100, 136],
          animated: {
            p: helmetBob
              ? keyframes([
                  { t: 0, s: [100, 136, 0] },
                  { t: 30, s: [100, 130, 0] },
                  { t: 60, s: [100, 136, 0] },
                ])
              : undefined,
            s: keyframes([
              { t: 0, s: [100, 55, 100] },
              { t: 8, s: [110, 140, 100] },
              { t: 16, s: [95, 70, 100] },
              { t: 24, s: [115, 150, 100] },
              { t: 32, s: [100, 60, 100] },
              { t: 40, s: [108, 130, 100] },
              { t: 48, s: [100, 75, 100] },
              { t: 60, s: [100, 55, 100] },
            ]),
            r: helmetTilt,
          },
        }),
        shapes: [ellipse([18, 14]), fill(BLACK)],
      }),
    );
  } else {
    layers.push(
      shapeLayer({
        nm: "Mouth Smile",
        ind: ind++,
        op,
        ks: transform({
          p: [100, 136],
          animated: {
            p: helmetBob
              ? keyframes([
                  { t: 0, s: [100, 136, 0] },
                  { t: 30, s: [100, 130, 0] },
                  { t: 60, s: [100, 136, 0] },
                ])
              : undefined,
            r: helmetTilt,
          },
        }),
        shapes: [ellipse([14, 10]), fill(BLACK)],
      }),
    );
  }

  // Cheek lights
  for (const [name, x] of [
    ["Cheek L", 62],
    ["Cheek R", 138],
  ]) {
    layers.push(
      shapeLayer({
        nm: name,
        ind: ind++,
        op,
        ks: transform({
          p: [x, 148],
          animated: {
            p: helmetBob
              ? keyframes([
                  { t: 0, s: [x, 148, 0] },
                  { t: 30, s: [x, 142, 0] },
                  { t: 60, s: [x, 148, 0] },
                ])
              : undefined,
            o: thinkingDots
              ? keyframes([
                  { t: 0, s: [55] },
                  { t: 30, s: [100] },
                  { t: 60, s: [55] },
                ])
              : undefined,
            r: helmetTilt,
          },
        }),
        shapes: [ellipse([18, 12]), fill(WHITE, 85)],
      }),
    );
  }

  return layers;
}

const idle = baseDoc("reno-idle", renoBodyLayers({ bobY: true, blink: true, mouthTalk: false }));
const thinking = baseDoc(
  "reno-thinking",
  renoBodyLayers({ bobY: true, blink: false, thinkingDots: true, mouthTalk: false }),
);
const talking = baseDoc(
  "reno-talking",
  renoBodyLayers({ bobY: true, tilt: true, blink: true, mouthTalk: true }),
);

for (const [name, doc] of [
  ["reno-idle.json", idle],
  ["reno-thinking.json", thinking],
  ["reno-talking.json", talking],
]) {
  writeFileSync(join(outDir, name), JSON.stringify(doc));
  console.log("wrote", name);
}
