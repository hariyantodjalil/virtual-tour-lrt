/** Outdoor Jatimulya, interpreted from CP1?CP5 and the transfer corridor panoramas. */
import fs from "node:fs";
import path from "node:path";

const width = 796;
const height = 473;
const scale = 1.45;

function project(x, y, z = 0) {
  // The station axis runs from Gate A at the near end to Gate B at the far end.
  return [380 + (y - x) * 0.866 * scale, 230 + (y + x) * 0.5 * scale - z * scale];
}

function polygon(points, fill, attrs = "") {
  const coords = points.map(point => project(...point).map(n => n.toFixed(1)).join(",")).join(" ");
  return `<polygon points="${coords}" fill="${fill}" ${attrs}/>`;
}

function surface(x0, x1, y0, y1, color, z = 0) {
  return polygon([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], color);
}

function block(x0, x1, y0, y1, z0, z1, [top, front, side]) {
  return [
    polygon([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], side),
    polygon([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], front),
    surface(x0, x1, y0, y1, top, z1),
  ].join("");
}

function line(a, b, color, size) {
  const [x0, y0] = project(...a);
  const [x1, y1] = project(...b);
  return `<path d="M ${x0.toFixed(1)} ${y0.toFixed(1)} L ${x1.toFixed(1)} ${y1.toFixed(1)}" fill="none" stroke="${color}" stroke-width="${size}" stroke-linecap="round"/>`;
}

function roadPath(corners, radius) {
  function pointTowards(from, to) {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const distance = Math.min(radius, length / 2);
    return project(from[0] + (to[0] - from[0]) * distance / length, from[1] + (to[1] - from[1]) * distance / length).join(" ");
  }
  const segments = corners.map((corner, index) => {
    const entry = pointTowards(corner, corners.at(index - 1));
    const exit = pointTowards(corner, corners[(index + 1) % corners.length]);
    return [entry, project(...corner).join(" "), exit];
  });
  return ["M " + segments.at(-1)[2], ...segments.map(([entry, corner, exit]) => "L " + entry + " Q " + corner + " " + exit), "Z"].join(" ");
}

function sign(x, y, z, label, size) {
  const [sx, sy] = project(x, y, z);
  return `<g transform="translate(${sx.toFixed(1)} ${sy.toFixed(1)}) skewY(-29)">
    <rect x="${-size / 2}" y="-8" width="${size}" height="16" rx="2" fill="#273B74"/>
    <text y="3.5" text-anchor="middle" fill="#fff" font-family="Arial, sans-serif" font-size="10" font-weight="700">${label}</text>
  </g>`;
}



function flight(x, front, span, escalator = false) {
  const colors = escalator ? ["#5BA8A8", "#41676C", "#31545A"] : ["#E5E3DD", "#969BA1", "#777F87"];
  const steps = [];
  for (let i = 9; i >= 0; i--) {
    const y = front - i * 3;
    steps.push(block(x, x + span, y - 3, y, 0, (i + 1) * 1.45, colors));
  }
  if (escalator) {
    for (const edge of [x + 0.8, x + span - 0.8]) {
      steps.push(line([edge, front, 4], [edge, front - 30, 17], "#275861", 2.4));
    }
  }
  return steps.join("");
}

function tree(x, y) {
  const [sx, sy] = project(x, y, 9);
  return line([x, y, 0], [x, y, 7], "#88755C", 2)
    + `<ellipse cx="${sx}" cy="${sy}" rx="9" ry="6" fill="#789D77"/>`
    + `<ellipse cx="${sx - 2}" cy="${sy - 2}" rx="5" ry="3" fill="#A1B893"/>`;
}

const green = ["#6B9883", "#476F5D", "#3D6252"];
const gray = ["#ECEAE4", "#A9ADB0", "#858D91"];
const parts = [];

// Ground-level cutaway. The long building edge runs behind the access path.
parts.push(polygon([[-211, -97], [194, -97], [215, -75], [224, -16], [220, 46], [207, 88], [194, 100], [-207, 100], [-219, 88], [-219, -85]],
  "#FBE8CE", 'stroke="#FFF4E3" stroke-width="1.5" stroke-linejoin="round" filter="url(#ground-shadow)"'));
parts.push(surface(-165, 184, -56, -7, "#E5C49C"));
parts.push(surface(-150, 187, -7, 39, "#FFF2DE"));
// The loop rejoins the main road, which continues straight toward Gate B.
const loop = roadPath([[205, 55], [205, -78], [-111, -78], [-111, 55]], 25);
const gateBRoad = line([-83, 55], [-204, 55], "#D3D2CC", 18);
parts.push(`<path d="${loop}" fill="none" stroke="#D3D2CC" stroke-width="18"/>`);
parts.push(gateBRoad);
parts.push(`<path d="${loop}" fill="none" stroke="#F7F3EB" stroke-width="1.4" stroke-dasharray="10 9"/>`);
for (let x = -201; x <= -97; x += 16) {
  parts.push(line([x, 55, 0.2], [x + 8, 55, 0.2], "#F7F3EB", 1.4));
}

// The sidewalk follows the back road and bends around Gate A.
parts.push(surface(-96, 190, -67, -59, "#F4DDBB"));
parts.push(surface(181, 190, -59, 23, "#F4DDBB"));
parts.push(surface(23, 86, -71, -65, "#C57369"));
for (const x of [27, 40, 53, 66, 79]) parts.push(line([x, -70, 0.2], [x, -66, 0.2], "#F4DAD1", 1.25));

for (const x of [-144, -80, -16, 45, 105, 168]) {
  parts.push(block(x, x + 4, -35, -30, 0, 15, gray));
}
parts.push(block(-153, 176, -38, -28, 15, 25, ["#E5E1D9", "#C2C0B9", "#A7A8A6"]));

parts.push(surface(-85, 187, 39, 46, "#D2DCBD"));
for (const x of [-81, -35, 11, 60, 110, 168]) parts.push(tree(x, 42));
parts.push(surface(-135, 124, 70, 90, "#D8D4CC"));
for (let x = -126; x < 122; x += 14) {
  parts.push(line([x, 75, 0.2], [x, 86, 0.2], "#F6F1E8", 1.3));
}

// Gate B at the west end. Low rails and roof ribs indicate the covered approach.
parts.push(surface(-205, -119, -3, 20, "#EADCC7"));
for (const x of [-198, -179, -160, -141]) {
  parts.push(block(x, x + 1.5, 17, 19, 0, 15, gray));
  parts.push(line([x, -2, 15], [x, 18, 15], "#9CA3A5", 1.6));
}
parts.push(line([-201, 18, 15], [-139, 18, 15], "#858D91", 1.8));
parts.push(block(-146, -111, -28, -18, 0, 17, green));
parts.push(flight(-139, 5, 16));

// The central ramp turns toward the lift. The bicycle rack sits beyond the lift, before the road crossing.
parts.push(surface(-93, -65, 5, 24, "#E8D6B8"));
for (const x of [-89, -81, -73]) {
  parts.push(line([x, 9], [x, 9, 3], "#8F969B", 1.6) + line([x, 9, 3], [x, 19, 3], "#8F969B", 1.6) + line([x, 19, 3], [x, 19], "#8F969B", 1.6));
}
parts.push(block(-66, -45, -23, -7, 0, 18, gray));
parts.push(polygon([[-62, -7, 0.2], [-50, -7, 0.2], [-50, -7, 13], [-62, -7, 13]], "#73818B"));
parts.push(polygon([[-62, -7], [-51, -7], [-51, 10], [28, 10], [28, 22], [-62, 22]], "#E1D5C6"));
const rails = [
  [[28, 22], [-62, 22], [-62, -6]],
  [[28, 10], [-51, 10], [-51, -6]],
];
for (const [front, corner, lift] of rails) {
  for (const [x, y] of [front, [0, front[1]], [-27, front[1]], corner, lift]) {
    parts.push(line([x, y], [x, y, 5], "#939BA0", 1.4));
  }
  parts.push(line([...front, 5], [...corner, 5], "#939BA0", 1.8));
  parts.push(line([...corner, 5], [...lift, 5], "#939BA0", 1.8));
}

// Gate A, viewed from the plaza. The two flights run in parallel into the building.
parts.push(block(105, 165, -29, -18, 0, 18, green));
parts.push(block(106, 111, -19, 6, 0, 13, green));
parts.push(block(159, 165, -19, 6, 0, 13, green));
parts.push(flight(114, 11, 17, true));
parts.push(flight(136, 11, 17));
parts.push(surface(104, 180, 15, 37, "#F4DBB3"));

parts.push(sign(-124, -24, 24, "Gate B", 57));
parts.push(sign(-80, 13, 12, "Parkir sepeda", 74));
parts.push(sign(56, -66, 13, "Halte bus", 62));
parts.push(sign(136, -23, 26, "Gate A", 57));

const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-labelledby="title desc">
  <title id="title">Denah Outdoor - Stasiun LRT Jatimulya</title>
  <desc id="desc">Denah skematik lantai dasar dengan halte bus di jalan belakang, ramp berbentuk L menuju lift, parkir sepeda, dan jalan yang melintas di bawah stasiun di dekat Gate B.</desc>
  <defs>
    <filter id="ground-shadow" x="-10%" y="-15%" width="120%" height="135%">
      <feDropShadow dx="0" dy="5" stdDeviation="5" flood-color="#46382A" flood-opacity="0.24"/>
    </filter>
  </defs>
  ${parts.join("\n")}
</svg>
`;

const output = path.resolve("assets/floorplans/jatimulya/outdoor.svg");
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, svg, "utf8");
console.log(output);
