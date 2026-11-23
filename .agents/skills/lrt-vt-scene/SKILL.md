---
name: lrt-vt-scene
description: >-
  Audit and fix LRT Virtual Tour station and train scene connections, hotspot
  placement, chevron direction, opening and arrival views, and unit pins.
  Use for dead ends, wrong camera turns, missing stair or platform arrows,
  multiple pins for one tenant, OneDrive panorama lookup, and batched
  Playwright verification in the lrt-virtualtour repo.
---

# LRT Virtual Tour Scene

Work in `lrt-virtualtour`. Identify the tour slug, environment, and exact scene or tenant before changing data. Use localhost by default. Confirm that the requested scope covers any DEV or PROD writes and never carry CMS credentials, cookies, or personal data into scripts or reports.

## Scene navigation

A directed edge has three independent settings in its `hotspots` JSON entry.

| Setting | Meaning |
| --- | --- |
| `yaw`, `pitch` | Location of the marker in the source panorama |
| `direction` | Chevron rotation. Inspect the path and set the visual direction independently of yaw |
| `targetView` | Camera in the destination panorama for this particular edge |

A scene's `canvasData.initialView` is separate. Review it for the tour start, a direct picker selection, or an unconfigured arrival. Runtime precedence is `targetView`, destination `initialView`, then source marker fallback. See `lib/scene-entry-view.ts` and `components/tour/VirtualTourViewer.tsx`.

1. **Inventory first.** Compare the public graph with CMS if their scene lists differ. Record scene IDs, directed arrows, parallel arrows, missing destinations and arrival views, and scenes unreachable from the real opening scene. Check both directions for a walking route.
2. **Confirm the location.** Inspect source and destination panoramas before placing, retargeting, or removing a marker. Match signs, stairs, platform numbers, landings, or other fixed landmarks. Use the closest existing panorama with a confirmed match. Read [scene editing](references/scene-editing.md) for OneDrive lookup and lower-resolution tile comparison.
3. **Place the arrow.** Put the marker on the actual walkable path or stair opening and align the chevron with that route. Check whether the two directions need separate markers.
4. **Set arrival per arrow.** With one verified reverse marker in B, use `wrap(reverseYaw + 180)` for A to B. Calculate the opposite direction independently. If the user asks for exactly opposite, keep that angle. Otherwise, snapping to a nearby onward marker is optional when it follows the same physical path and is within about 25°. Keep the destination or existing per-edge pitch and HFOV where appropriate. For parallel edges or no reverse edge, resolve the physical approach from the panorama first. Leave uncertain edges unresolved and name the scenes in the report.
5. **Save narrowly.** Use the CMS arrival editor or its `arrival-views` endpoint for camera-only updates. Re-read on conflicts. For wiring changes, preserve unrelated hotspots, scene metadata, blur and spatial data. If data must move between environments, transfer only the requested links and cameras by slug and marker identity. Deploying an image does not move these DB edits.
6. **Verify in batches.** Use [Playwright audit](references/playwright-audit.md) to check multiple real hotspot clicks in one browser session and compare before/after results. Verify direct opening and picker behavior separately if those were changed. Report changed edges, what was exercised in the viewer, and any remaining gaps.

## Commercial unit hotspots

Keep each unit's Pin or Spatial choice. Verify the same unit code in CMS and in the public list. A tenant can have markers in multiple scenes. Use the designated primary hotspot to choose where the public list takes the visitor. Compare that behavior with clicks on the individual markers and preserve the current zoom when focusing a unit from the list. Test published spatial geometry in the public viewer and draft geometry in CMS Preview. Use [scene editing](references/scene-editing.md) for the workflow and code paths.

## Station floorplan pins

When the user asks to complete or place **denah** markers for tenants:

- Add **only** retail/unit icons (`kind: space` | `tenant` | `vending` | `slot_marker`) to `station_floorplans.data.placedAssets`
- **Do not** add `kind: scene` checkpoint cubes to the floorplan for that task
- Public `FloorPlanMap` already hides scene assets, but scene pins still clutter the CMS denah editor — strip them if already present
- Scene “you are here” points belong on `VirtualTourLevel.minimap`, not on unit floorplan `placedAssets`
