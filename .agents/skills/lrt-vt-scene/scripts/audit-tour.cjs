#!/usr/bin/env node

// Shared by the standalone CLI and Playwright MCP. Keep this function self-contained.
async function auditTour(page, options) {
  const timeout = options.timeoutMs ?? 20000;
  await page.addInitScript(() => {
    let pannellum;
    const tagMarkers = (scene) => {
      for (const spot of scene?.hotSpots ?? []) {
        if (spot.cssClass !== "lrt-scene-hotspot" || typeof spot.createTooltipFunc !== "function") continue;
        const create = spot.createTooltipFunc;
        spot.createTooltipFunc = function (element, ...args) {
          create.call(this, element, ...args);
          element.dataset.lrtAuditMarker = [spot.yaw, spot.pitch].join("|");
        };
      }
    };
    Object.defineProperty(window, "pannellum", {
      configurable: true,
      get: () => pannellum,
      set(value) {
        pannellum = value;
        const create = value?.viewer;
        if (typeof create !== "function") return;
        value.viewer = function (container, config) {
          Object.values(config.scenes ?? {}).forEach(tagMarkers);
          const viewer = create.call(this, container, config);
          const addScene = viewer.addScene;
          if (typeof addScene === "function") {
            viewer.addScene = function (id, scene) {
              tagMarkers(scene);
              return addScene.call(this, id, scene);
            };
          }
          window.__lrtSceneAuditViewer = viewer;
          return viewer;
        };
      },
    });
  });

  const openTour = async () => {
    const response = await page.goto(options.url, { waitUntil: "domcontentloaded", timeout });
    if (!response?.ok() || !/\/(?:station|train)\/[^/]+\/?$/.test(new URL(page.url()).pathname)) {
      throw new Error("Open a public station/train viewer. HTTP " + (response?.status() ?? "unknown"));
    }
    await page.waitForFunction(() => window.__lrtSceneAuditViewer?.isLoaded?.(), null, { timeout });
  };
  await openTour();
  const rows = await page.evaluate(() => {
    const flight = [...document.scripts].map((script) => {
      const match = script.textContent.trim().match(/^self\.__next_f\.push\((.*)\)$/s);
      if (!match) return "";
      try {
        const item = JSON.parse(match[1]);
        return item[0] === 1 ? item[1] : "";
      } catch {
        return "";
      }
    }).join("");
    function findTour(node) {
      if (!node || typeof node !== "object") return null;
      const tour = node.stationInfo ?? node.trainInfo;
      if (Array.isArray(tour?.scenes)) return tour;
      for (const entry of Object.values(node)) {
        const result = findTour(entry);
        if (result) return result;
      }
      return null;
    }
    for (const line of flight.split("\n")) {
      if (!line.includes('"stationInfo"') && !line.includes('"trainInfo"')) continue;
      try {
        const tour = findTour(JSON.parse(line.slice(line.indexOf(":") + 1)));
        if (tour) return tour.scenes.map((scene) => ({
          id: scene.id,
          title: scene.title,
          initialView: scene.initialView,
          arrows: scene.hotspots.filter((entry) => entry.type === "scene"),
        }));
      } catch {
        // A different Flight record may hold the tour.
      }
    }
    throw new Error("Public scene data could not be read. Check the current Next.js payload.");
  });

  const state = () => page.evaluate(() => {
    const viewer = window.__lrtSceneAuditViewer;
    return { scene: viewer.getScene(), yaw: viewer.getYaw(), pitch: viewer.getPitch(), hfov: viewer.getHfov() };
  });
  const first = await state();
  const byId = new Map(rows.map((row) => [row.id, row]));
  const edges = rows.flatMap((row) => row.arrows.map((arrow) => ({
    from: row.id,
    to: typeof arrow.sceneId === "string" && !arrow.sceneId.startsWith("$") ? arrow.sceneId : null,
    markerYaw: arrow.yaw,
    markerPitch: arrow.pitch,
    direction: typeof arrow.direction === "string" && !arrow.direction.startsWith("$") ? arrow.direction : null,
    targetYaw: Number.isFinite(arrow.targetView?.yaw) ? arrow.targetView.yaw : null,
  })));
  const byPair = new Map();
  for (const edge of edges) {
    const key = JSON.stringify([edge.from, edge.to]);
    if (!byPair.has(key)) byPair.set(key, []);
    byPair.get(key).push(edge);
  }
  const arrowsBetween = (from, to) => byPair.get(JSON.stringify([from, to])) ?? [];
  const reachable = new Set([first.scene]);
  for (const id of reachable) {
    for (const arrow of byId.get(id)?.arrows ?? []) {
      if (byId.has(arrow.sceneId)) reachable.add(arrow.sceneId);
    }
  }
  const inventory = {
    first,
    scenes: rows.length,
    arrows: edges.length,
    publishedArrivalViews: edges.filter((edge) => edge.targetYaw !== null).length,
    unreachable: rows.filter((row) => !reachable.has(row.id)).map((row) => row.id),
    noOutgoing: rows.filter((row) => !row.arrows.some((arrow) => byId.has(arrow.sceneId))).map((row) => row.id),
    orphaned: edges.filter((edge) => !byId.has(edge.to)),
    withoutReverse: edges.filter((edge) => byId.has(edge.to) && !arrowsBetween(edge.to, edge.from).length),
    parallel: [...byPair.values()].filter((group) => group[0].to && group.length > 1),
    edges,
  };

  const tests = options.all
    ? edges.filter((edge) => byId.has(edge.to))
    : options.cases ?? [];
  const wrap = (angle) => ((angle + 180) % 360 + 360) % 360 - 180;
  const round = (value) => Math.round(value * 10) / 10;
  const waitLoaded = (scene) => page.waitForFunction((id) => {
    const viewer = window.__lrtSceneAuditViewer;
    return viewer?.getScene() === id && viewer.isLoaded();
  }, scene, { timeout });
  const results = [];
  const deadline = Date.now() + (options.budgetMs ?? 170000);
  let stoppedReason = null;
  let needsRecovery = false;
  for (const test of tests) {
    if (Date.now() >= deadline) {
      stoppedReason = "Batch time budget reached.";
      break;
    }
    let phase = "resolve arrow";
    try {
      if (!byId.has(test.from) || !byId.has(test.to)) throw new Error("Unknown source or destination scene.");
      if (test.from === test.to) throw new Error("Self-link cannot change scenes.");
      const candidates = arrowsBetween(test.from, test.to).filter((edge) =>
        test.markerYaw === undefined || Math.abs(wrap(edge.markerYaw - test.markerYaw)) < 0.05
      ).filter((edge) => test.markerPitch === undefined || Math.abs(edge.markerPitch - test.markerPitch) < 0.05);
      if (candidates.length !== 1) throw new Error(candidates.length ? "Ambiguous arrow. Specify its source yaw and, if needed, pitch." : "Arrow is missing.");
      const edge = candidates[0];

      if (needsRecovery) {
        phase = "reload viewer";
        await openTour();
        needsRecovery = false;
      }
      phase = "position source";
      await page.waitForFunction(() => window.__lrtSceneAuditViewer?.isLoaded?.(), null, { timeout });
      await page.evaluate(({ from, markerYaw, markerPitch }) => {
        const viewer = window.__lrtSceneAuditViewer;
        viewer.stopAutoRotate?.();
        if (viewer.getScene() !== from) viewer.loadScene(from, markerPitch, markerYaw);
        else viewer.lookAt(markerPitch, markerYaw, viewer.getHfov(), false);
      }, edge);
      await waitLoaded(test.from);
      phase = "click visible marker";
      const marker = page.locator("[data-lrt-audit-marker=" + JSON.stringify([edge.markerYaw, edge.markerPitch].join("|")) + "]").filter({
        has: page.locator(".lrt-scene-nav"),
      });
      const label = await marker.locator(".lrt-scene-nav").getAttribute("aria-label", { timeout });
      await marker.click({ timeout });
      phase = "load destination";
      await waitLoaded(test.to);
      // Wait for the viewer's brief dive overlay to finish before the next action.
      await page.waitForTimeout(450);
      const actual = await state();
      if (actual.scene !== test.to) throw new Error("The viewer moved after the destination finished loading.");

      const reverse = arrowsBetween(test.to, test.from);
      const storedYaw = edge.targetYaw ?? byId.get(test.to).initialView?.yaw;
      const expectedYaw = test.expectedYaw ?? (Number.isFinite(storedYaw) ? storedYaw : edge.markerYaw);
      const yawError = round(Math.abs(wrap(actual.yaw - expectedYaw)));
      const straightYaw = reverse.length === 1 ? wrap(reverse[0].markerYaw + 180) : null;
      results.push({
        ...edge,
        label,
        actual,
        expectedYaw,
        yawError,
        offStraight: straightYaw === null ? null : round(Math.abs(wrap(actual.yaw - straightYaw))),
        pass: yawError <= 3,
      });
    } catch (error) {
      if (phase !== "resolve arrow") needsRecovery = true;
      results.push({ ...test, pass: false, phase, error: error.message.split("\n")[0], actual: await state().catch(() => null) });
      if (phase === "reload viewer") {
        stoppedReason = "Viewer could not be reopened.";
        break;
      }
    }
  }
  return { url: page.url(), inventory, results, stoppedReason, untested: tests.slice(results.length) };
}

function cliOptions(args) {
  const [url, ...rest] = args;
  const pageUrl = new URL(url);
  if (!["http:", "https:"].includes(pageUrl.protocol) || pageUrl.username || pageUrl.password ||
      !/^\/(?:station|train)\/[^/]+\/?$/.test(pageUrl.pathname)) {
    throw new Error("Provide an HTTP(S) public /station/<slug> or /train/<slug> URL without credentials.");
  }
  const options = { url: pageUrl.href, cases: [] };
  let mcp = false;
  for (let i = 0; i < rest.length; i++) {
    const flag = rest[i];
    if (flag === "--all") options.all = true;
    else if (flag === "--mcp") mcp = true;
    else if (flag === "--timeout-ms" || flag === "--budget-ms") {
      const ms = Number(rest[++i]);
      if (!Number.isInteger(ms) || ms < 1000) throw new Error("Invalid time limit: " + flag);
      options[flag === "--timeout-ms" ? "timeoutMs" : "budgetMs"] = ms;
    } else if (flag === "--path" || flag === "--case") {
      const values = rest[++i]?.split(",") ?? [];
      if (values.length < 2 || !values[0] || !values[1]) throw new Error("A path or case needs at least two scene IDs.");
      if (flag === "--path") {
        if (values.some((id) => !id)) throw new Error("Scene IDs in a path cannot be empty.");
        for (let n = 1; n < values.length; n++) options.cases.push({ from: values[n - 1], to: values[n] });
      } else {
        if (values.length > 5) throw new Error("Use --case FROM,TO[,MARKER_YAW[,EXPECTED_YAW[,MARKER_PITCH]]].");
        const [from, to] = values;
        const scenario = { from, to };
        ["markerYaw", "expectedYaw", "markerPitch"].forEach((key, n) => {
          const value = values[n + 2];
          if (value === undefined || value === "") return;
          if (!Number.isFinite(Number(value))) throw new Error("Invalid coordinate in case: " + key);
          scenario[key] = Number(value);
        });
        options.cases.push(scenario);
      }
    } else throw new Error("Unknown argument: " + flag);
  }
  if (options.all && options.cases.length) throw new Error("Use --all or a list of cases/paths.");
  return { options, mcp };
}

async function main(args) {
  if (!args.length || args.includes("--help")) {
    console.log("node audit-tour.cjs URL [--all | --path A,B,C | --case A,B[,MARKER_YAW[,EXPECTED_YAW[,MARKER_PITCH]]]] [--timeout-ms 20000] [--budget-ms 170000] [--mcp]");
    return;
  }
  const { options, mcp } = cliOptions(args);
  if (mcp) {
    console.log("async (current) => { const page = await current.context().newPage(); try { return await (" +
      auditTour.toString() + ")(page, " + JSON.stringify(options) + "); } finally { await page.close(); } }");
    return;
  }
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- skrip .cjs memuat Playwright secara dinamis
  const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
  const browser = await chromium.launch({ headless: true, args: ["--enable-unsafe-swiftshader"] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const report = await auditTour(page, options);
    console.log(JSON.stringify(report, null, 2));
    if (report.untested.length || report.results.some((row) => !row.pass)) process.exitCode = 1;
  } finally {
    await browser.close();
  }
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { auditTour };

