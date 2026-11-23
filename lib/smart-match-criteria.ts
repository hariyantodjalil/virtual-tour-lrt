import type { MatchPurposeCategory, SmartMatchInput } from "./smart-match";

type NoteStation = { slug: string; name: string };

export type MatchCriteria = {
  stations: NoteStation[];
  /** Kategori tujuan terpilih; kosong = semua / flexible. */
  categories: MatchPurposeCategory[];
  /** Legacy: satu kategori bila hanya satu yang aktif. */
  category?: MatchPurposeCategory;
  minRent?: number;
  maxRent?: number;
  minArea?: number;
  maxArea?: number;
  minimumPower?: { amount: number; unit: "VA" | "W" };
  zone?: "PAD" | "UNP";
  needsPower?: boolean;
  needsWater?: boolean;
  needsAc?: boolean;
};

const money = "(?:rp\\.?\\s*)?(\\d+(?:[.,]\\d+)*)(?:\\s*(juta|jt|million|ribu|rb|thousand))?";
const rangeSeparator = "\\s*(?:[-\u2013\u2014]|sampai|hingga|to)\\s*";
const budgetWords = "\\b(?:anggaran|budget|sewa|rent|tarif|harga)\\b";
const upperBound = "(?:maks(?:imal|imum)?\\.?|max(?:imum)?\\.?|paling\\s+mahal|di\\s+bawah|hingga|sampai|under|up to)";
const areaUnit = "(?:m\u00b2|m2|meter\\s+persegi|sqm\\b)";

function plainText(value: string) {
  return value.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, " ").trim();
}

function numberValue(value: string): number {
  if (/^\d{1,3}(?:[.,]\d{3})+$/.test(value)) return Number(value.replace(/[.,]/g, ""));
  if (value.includes(".") && value.includes(",")) return Number(value.replace(/\./g, "").replace(",", "."));
  return Number(value.replace(",", "."));
}

function rentValue(value: string, unit: string | undefined, annual: boolean) {
  const multiplier = /^(?:juta|jt|million)$/.test(unit ?? "") ? 1_000_000
    : /^(?:ribu|rb|thousand)$/.test(unit ?? "") ? 1000 : 1;
  const amount = numberValue(value) * multiplier / (annual ? 12 : 1);
  return Number.isFinite(amount) && amount >= 1000 && amount <= 1_000_000_000 ? amount : undefined;
}

function areaValue(value: string) {
  const amount = numberValue(value);
  return Number.isFinite(amount) && amount > 0 && amount <= 10000 ? amount : undefined;
}

function detectBudget(notes: string): Pick<MatchCriteria, "minRent" | "maxRent"> {
  const annual = /(?:per|\/)\s*(?:tahun|year)|\bannual(?:ly)?\b/.test(notes);
  const range = notes.match(new RegExp(budgetWords + "[^\\d.;\\n]{0,38}" + money + rangeSeparator + money, "i"));
  if (range) {
    const low = rentValue(range[1], range[2] ?? range[4], annual);
    const high = rentValue(range[3], range[4] ?? range[2], annual);
    if (low !== undefined && high !== undefined && low <= high) return { minRent: low, maxRent: high };
  }
  const cap = notes.match(new RegExp("(?:" + budgetWords + "\\s*(?:" + upperBound + ")?|" + upperBound + "\\s+(?:(?:rp|budget|sewa)\\.?\\s*)?)\\s*[:=]?\\s*" + money, "i"));
  if (!cap) return {};
  const hasMoneyContext = Boolean(cap[2]) || /\brp(?=[.\s\d])|\bbudget\b|\banggaran\b|\btarif\b|\bharga\b|\bsewa\b|\brent\b/.test(cap[0]);
  return hasMoneyContext ? { maxRent: rentValue(cap[1], cap[2], annual) } : {};
}

export function readMatchCriteria(input: SmartMatchInput, stations: NoteStation[]): MatchCriteria {
  const notes = input.notes?.toLowerCase() ?? "";
  const normalized = " " + plainText(notes) + " ";
  const mentioned = stations.filter(station => {
    const name = plainText(station.name);
    const slug = plainText(station.slug);
    return Boolean(name && normalized.includes(" " + name + " ")) || Boolean(slug && normalized.includes(" " + slug + " "));
  });
  const areaRange = notes.match(new RegExp("(\\d+(?:[.,]\\d+)?)" + rangeSeparator + "(\\d+(?:[.,]\\d+)?)\\s*" + areaUnit, "i"));
  const singleArea = notes.match(new RegExp("(\\d+(?:[.,]\\d+)?)\\s*" + areaUnit, "i"));
  const maxAreaOnly = singleArea && new RegExp(upperBound + "\\s*" + singleArea[1].replace(/[.,]/g, "[.,]") + "\\s*" + areaUnit, "i").test(notes);
  const minimumPower = powerCapacity(notes);
  const budget = detectBudget(notes);
  const unpaid = /\b(?:unpaid|tanpa tiket|non[ -]?paid)\b/.test(notes);
  const paid = /\b(?:paid|area berbayar|setelah tap in)\b/.test(notes.replace(/\bnon[ -]?paid\b/g, ""));
  const zone = unpaid === paid ? undefined : unpaid ? "UNP" : "PAD";
  const utilities = "(?:listrik|daya|power|air conditioning|pendingin ruangan|air|water|ac)";
  const connectedNeeds = new RegExp(
    "(?:\\bbutuh|\\bperlu|\\bwajib|\\bharus ada|\\bdengan|\\brequires?|\\bneeds?)\\s+"
      + "(?:akses\\s+|sambungan\\s+)?"
      + "(" + utilities + "(?:\\s*(?:,|dan|and|serta|&|\\+)\\s*(?:akses\\s+|sambungan\\s+)?" + utilities + ")*)",
    "g",
  );
  const requiredUtilities = [...notes.matchAll(connectedNeeds)].map(match => match[1]).join(" ");
  const selectedStations = input.stations.length
    ? stations.filter((station) => input.stations.includes(station.slug))
    : mentioned;
  const purposeFromForm = input.categories.includes("flexible")
    ? []
    : input.categories.filter((category): category is MatchPurposeCategory => category !== "flexible");
  const inferred = purposeFromForm.length === 0 ? inferCategories(notes) : purposeFromForm;

  return {
    stations: selectedStations,
    categories: inferred,
    category: inferred.length === 1 ? inferred[0] : undefined,
    minRent: input.maxRent === undefined ? budget.minRent : undefined,
    maxRent: input.maxRent ?? budget.maxRent,
    minArea: input.minArea ?? (areaRange ? areaValue(areaRange[1]) : singleArea && !maxAreaOnly ? areaValue(singleArea[1]) : undefined),
    maxArea: areaRange ? areaValue(areaRange[2]) : maxAreaOnly && singleArea ? areaValue(singleArea[1]) : undefined,
    minimumPower,
    zone: input.zone ?? zone,
    needsPower: input.needsPower || Boolean(minimumPower) || /\b(?:listrik|daya|power)\b/.test(requiredUtilities) || undefined,
    needsWater: input.needsWater || /\b(?:air(?!\s+conditioning)|water)\b/.test(requiredUtilities) || undefined,
    needsAc: /\b(?:ac|pendingin ruangan|air conditioning)\b/.test(requiredUtilities) || undefined,
  };
}

function inferCategories(notes: string): MatchPurposeCategory[] {
  const candidates = [
    ["food", /\b(?:kopi|coffee|kafe|cafe|bakery|kuliner|makanan|minuman|restoran|food|beverage)\b/],
    ["retail", /\b(?:ritel|retail|minimarket|toko|fashion)\b/],
    ["services", /\b(?:jasa|salon|barber|laundry)\b/],
    ["atm", /\batm\b/],
    ["vending", /\bvending\b/],
  ] as const;
  return candidates
    .filter(([, pattern]) => pattern.test(notes))
    .map(([category]) => category);
}

export function powerCapacity(value: string | null): MatchCriteria["minimumPower"] {
  const match = value?.toLowerCase().match(/\b(\d+(?:[.,]\d+)*)\s*(kva|kw|va|watt|w)\b/);
  if (!match) return undefined;
  const amount = numberValue(match[1]) * (match[2].startsWith("k") ? 1000 : 1);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000) return undefined;
  return { amount, unit: match[2].endsWith("va") ? "VA" : "W" };
}

export function providerMatchCriteria(input: SmartMatchInput, criteria?: MatchCriteria) {
  return {
    categories: input.categories,
    stationRestricted: input.stations.length > 0 || Boolean(criteria?.stations.length),
    minArea: input.minArea,
    maxArea: criteria?.maxArea,
    minRent: criteria?.minRent,
    maxRent: input.maxRent,
    minimumPower: criteria?.minimumPower,
    zone: input.zone,
    needsPower: input.needsPower,
    needsWater: input.needsWater,
    needsAc: criteria?.needsAc,
  };
}
