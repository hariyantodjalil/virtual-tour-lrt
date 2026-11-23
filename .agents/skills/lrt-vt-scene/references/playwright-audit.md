# Batch Playwright scene audit

Run from the repo root. The script does not edit CMS data or hotspots. Opening a station page can register its usual page-view event. It runs all selected cases in one browser page by clicking the rendered arrow. It captures the actual Pannellum scene and camera. For Codex or Cursor without shell-based browser access, use the MCP form below.

## Run locally

Use the existing `playwright` package when Node can resolve it. Otherwise point `PLAYWRIGHT_MODULE` at an installed `playwright` or `playwright-core` package and use its installed Chromium. If neither exists, install it in a temporary directory instead of changing the app's package files.

```powershell
$tooling = Join-Path $env:TEMP 'lrt-scene-playwright'
npm install --prefix $tooling playwright
$env:PLAYWRIGHT_MODULE = Join-Path $tooling 'node_modules/playwright'
node (Join-Path $env:PLAYWRIGHT_MODULE 'cli.js') install chromium
```

Examples:

```powershell
$audit = '.agents/skills/lrt-vt-scene/scripts/audit-tour.cjs'
$url = 'http://localhost:3000/station/bekasi-barat'
node $audit $url
node $audit $url --path 'gate-a-entrance,unpaid-corridor-2,gate-a-entrance' --case 'paid-mid-1-left-2,check-point-5-peron-2,-26,-177'
node $audit $url --all
```

- With no cases, the script reports the actual tour opening, graph reachability, arrows without a reverse or destination, parallel arrows, and configured camera coverage. `--path A,B,C` tests A to B and B to C. Set multiple `--path` or `--case` options in one call.
- `--case FROM,TO[,MARKER_YAW[,EXPECTED_YAW[,MARKER_PITCH]]]` supports an independent expected destination angle. Use source yaw and pitch to pick a specific arrow when two targets are the same. Leave unused coordinates blank if specifying a later one. Without an override, the expected yaw comes from the current runtime precedence. Use the inventory angles, rather than hardcoding station-wide constants.
- `--all` runs every public edge with a valid destination. Prefer a selected path for a quick smoke test, then use `--all` for broad verification. For slow or VPN-dependent imagery, increase `--timeout-ms`. Failed clicks or yaw comparisons set a nonzero CLI exit code and remain in the JSON report. After a read/load/click error the next case starts with a fresh viewer, and the failure includes the phase where it occurred. The batch stops if the viewer cannot reopen or it reaches the time budget. Check `untested` and `stoppedReason` in the report, and use `--budget-ms` if a longer run is appropriate.
- For train tours use `/train/<slug>` and carriage scene IDs. Pair a forward route with the reverse route when testing arrival direction across carriages.

## Run with Playwright MCP

Add `--mcp` to the same command to emit the function for `browser_run_code_unsafe`. Pass the generated function as `code` or save it to an ignored temporary location under the MCP workspace and pass its relative path as `filename`. The script opens a new page in the existing Playwright context and closes that page at the end. Use the execute-code tool only for this reviewed project script.

```powershell
node $audit $url --path 'gate-a-entrance,unpaid-corridor-2,gate-a-entrance' --mcp
```

## Interpret results

- Compare before and after against the same URL and viewport. A missing panorama or script selector is a test blocker. Check tile access and the current viewer code before classifying it as a broken link.
- `actual.scene` and `yawError` verify that clicking reaches the configured scene and yaw. Use `offStraight` to compare against the opposite of a unique reverse marker. Set an explicit expected yaw when testing a separately confirmed arrival direction. A pass against the stored angle does not verify the marker's physical placement or chevron.
- The script positions the camera at the source arrow before clicking. For a continuous walkthrough, also check that the next arrow is apparent from the arrival view. Check the initial viewport and picker separately. Capture a screenshot and inspect signage, the chevron and nearby geometry when a route is ambiguous.
- The graph reader uses the current public Next.js Flight payload and the viewer probe wraps Pannellum during page initialization. These are project-specific inspection points. If they change, update the script against the current code. Avoid relying on React Fiber or assuming the breadcrumb is synchronized after a direct viewer setup.
