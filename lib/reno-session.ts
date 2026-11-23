/** Query penanda deep-link unit dari kartu rekomendasi Smart Match (bukan daftar unit). */
export const RENO_SMART_MATCH_FROM = "smart-match";
export const RENO_FROM_QUERY = "from";

export function isSmartMatchUnitLink(from: string | null | undefined): boolean {
  return from === RENO_SMART_MATCH_FROM;
}

export function smartMatchUnitHref(stationSlug: string, unitId: string): string {
  const query = new URLSearchParams({
    unit: unitId,
    [RENO_FROM_QUERY]: RENO_SMART_MATCH_FROM,
  });
  return `/station/${encodeURIComponent(stationSlug)}?${query.toString()}`;
}
