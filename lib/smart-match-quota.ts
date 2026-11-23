export type SmartMatchQuota = {
  limit: number;
  remaining: number;
  resetsAt: string;
  /** Staff (ADMIN/EDITOR) — tanpa batas harian; MITRA tetap berkuota. */
  unlimited?: boolean;
};
