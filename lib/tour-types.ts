import type { PrivacyBlur } from "./privacy-blur-types";
import type { FacilityIconId } from "./facility-icons";
import type { PannellumMultiRes } from "./panorama-multires";
import type { PanoramaMultiResProfiles } from "./panorama-profile";

export type Hotspot = {
  pinId?: string;
  pitch: number;
  yaw: number;
  type: "scene" | "space" | "info" | "ad";
  text: string;
  scale?: number;
  direction?:
    | "right"
    | "left"
    | "up"
    | "down"
    | "up-right"
    | "up-left"
    | "down-right"
    | "down-left";
  sceneId?: string;
  /** Overrides the destination scene's initial view for this connection. */
  targetView?: SceneInitialView;
  spaceCode?: string;
  description?: string;
  /** Ikon fasilitas (toilet, mushola, dll.) — hanya untuk type info */
  facilityIcon?: FacilityIconId;
  creativeUrl?: string;
  creativeTitle?: string;
};

export type SceneInitialView = {
  yaw: number;
  pitch: number;
  hfov?: number;
};

export type PanoramaScene = {
  id: string;
  title: string;
  panoramaUrl: string;
  multiRes?: PannellumMultiRes;
  multiResProfiles?: PanoramaMultiResProfiles;
  multiResProfilesHd?: PanoramaMultiResProfiles;
  hotspots: Hotspot[];
  privacyBlurs?: PrivacyBlur[];
  /** Spatial Area polygons (read-only publik) */
  spatialEntities?: import("@/lib/spatial/types").SpatialEntity[];
  initialView?: SceneInitialView;
  thumbnailUrl?: string;
  levelId?: string | null;
  areaId?: string | null;
  levelSlug?: string;
};

export type TourAreaPublic = {
  id: string;
  slug: string;
  label: string;
  order: number;
  sceneIds: string[];
};

export type TourLevelPublic = {
  id: string;
  slug: string;
  label: string;
  color: string;
  order: number;
  areas: TourAreaPublic[];
  /** Scene tanpa area (fallback) — urutan sceneId */
  sceneIds: string[];
};

export type StationInfo = {
  slug: string;
  name: string;
  code?: string;
  line: string;
  order: number;
  dailyPassengers: number;
  address: string;
  commercialContactPhone?: string;
  /** Scene awal saat virtual tour dibuka (dari StationVirtualTour.data.defaultSceneId). */
  defaultSceneId?: string;
  levels: TourLevelPublic[];
  scenes: PanoramaScene[];
};
