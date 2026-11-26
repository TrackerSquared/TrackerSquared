import type { TrackerWithStats } from "../../types/tracker";
import { calculateEffectiveBuffer, calculateReserveBuffer } from "../../utils/bonusConversion.ts";
import { bufferOf, bufferRatioOf, uploadAsBuffer } from "../../utils/buffer.ts";

// Fleet-wide totals for the summary: current values and their change over the
// range. A tracker missing a starting value counts as unchanged. Buffer is the
// sum of each tracker's buffer at its own buffer ratio.
export interface FleetTotals {
  upload: number;
  download: number;
  buffer: number;
  bonusPoints: number;
  bonusBuffer: number;
  effectiveBuffer: number;
  uploadDelta: number;
  downloadDelta: number;
  bufferDelta: number;
  bonusPointsDelta: number;
  bonusBufferDelta: number;
  effectiveBufferDelta: number;
  // Fleet ratio now and at the start of the range; null with nothing downloaded.
  ratio: number | null;
  previousRatio: number | null;
  seedsize: number;
  seedsizeDelta: number;
  seeding: number;
  seedingDelta: number;
  // Mean of the trackers' average seedtimes (seconds), and the mean of their
  // changes; null when no tracker reports one.
  avgSeedtime: number | null;
  avgSeedtimeDelta: number | null;
}

export function sumFleet(trackersWithStats: TrackerWithStats[]): FleetTotals {
  const t: FleetTotals = {
    upload: 0, download: 0, buffer: 0, bonusPoints: 0, bonusBuffer: 0, effectiveBuffer: 0,
    uploadDelta: 0, downloadDelta: 0, bufferDelta: 0, bonusPointsDelta: 0, bonusBufferDelta: 0, effectiveBufferDelta: 0,
    ratio: null, previousRatio: null, seedsize: 0, seedsizeDelta: 0, seeding: 0, seedingDelta: 0,
    avgSeedtime: null, avgSeedtimeDelta: null,
  };
  const seedtimes: number[] = [];
  const seedtimeChanges: number[] = [];

  for (const { tracker, stats } of trackersWithStats) {
    if (!stats) continue;
    const curUp = stats.current.upload ?? 0;
    const curDown = stats.current.download ?? 0;
    const curBP = stats.current.bonus_points ?? 0;
    const prevUp = stats.previous.upload ?? curUp;
    const prevDown = stats.previous.download ?? curDown;
    const prevBP = stats.previous.bonus_points ?? curBP;

    t.upload += curUp;
    t.download += curDown;
    t.bonusPoints += curBP;
    t.uploadDelta += stats.delta.upload ?? 0;
    t.downloadDelta += stats.delta.download ?? 0;
    t.bonusPointsDelta += stats.delta.bonus_points ?? 0;

    const ratio = bufferRatioOf(tracker.definition);
    const uploadTarget = tracker.definition?.bonus_conversion?.upload;
    const curBonusBuf = uploadAsBuffer(calculateReserveBuffer(curBP, uploadTarget), ratio);
    t.bonusBuffer += curBonusBuf;
    t.bonusBufferDelta += curBonusBuf - uploadAsBuffer(calculateReserveBuffer(prevBP, uploadTarget), ratio);

    const curRealBuf = bufferOf(curUp, curDown, ratio) ?? 0;
    const prevRealBuf = bufferOf(prevUp, prevDown, ratio) ?? 0;
    t.buffer += curRealBuf;
    t.bufferDelta += bufferOf(stats.delta.upload ?? 0, stats.delta.download ?? 0, ratio) ?? 0;
    const curEff = calculateEffectiveBuffer(curRealBuf, curBP, uploadTarget, ratio, { upload: curUp, download: curDown }) ?? curRealBuf;
    const prevEff = calculateEffectiveBuffer(prevRealBuf, prevBP, uploadTarget, ratio, { upload: prevUp, download: prevDown }) ?? prevRealBuf;
    t.effectiveBuffer += curEff;
    t.effectiveBufferDelta += curEff - prevEff;

    // A change only counts where both ends are known.
    const { seedsize, seeding } = stats.current;
    t.seedsize += seedsize ?? 0;
    t.seeding += seeding ?? 0;
    if (seedsize != null && stats.previous.seedsize != null) t.seedsizeDelta += seedsize - stats.previous.seedsize;
    if (seeding != null && stats.previous.seeding != null) t.seedingDelta += seeding - stats.previous.seeding;

    const seedtime = stats.current.average_seedtime;
    if (seedtime != null) {
      seedtimes.push(seedtime);
      const before = stats.previous.average_seedtime;
      if (before != null) seedtimeChanges.push(seedtime - before);
    }
  }

  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  t.avgSeedtime = mean(seedtimes);
  t.avgSeedtimeDelta = mean(seedtimeChanges);

  t.ratio = t.download > 0 ? t.upload / t.download : null;
  const prevDownload = t.download - t.downloadDelta;
  t.previousRatio = prevDownload > 0 ? (t.upload - t.uploadDelta) / prevDownload : null;
  return t;
}
