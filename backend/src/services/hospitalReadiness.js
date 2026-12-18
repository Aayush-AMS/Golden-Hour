const DEFAULT_STALE_THRESHOLD_MINUTES = 5;

const getStaleThresholdMinutes = () => {
  const parsed = Number(process.env.STALE_THRESHOLD_MINUTES);
  return Number.isFinite(parsed) && parsed > 0
    ? parsed
    : DEFAULT_STALE_THRESHOLD_MINUTES;
};

const getFreshnessMeta = (hospitalDoc, nowMs = Date.now()) => {
  const thresholdMinutes = getStaleThresholdMinutes();
  const thresholdMs = thresholdMinutes * 60 * 1000;

  const rawDate =
    hospitalDoc.lastUpdated ||
    hospitalDoc.lastSimulatedUpdate ||
    hospitalDoc.updatedAt ||
    hospitalDoc.createdAt;

  const lastUpdatedDate = rawDate ? new Date(rawDate) : null;
  const isValidDate =
    lastUpdatedDate !== null && !Number.isNaN(lastUpdatedDate.getTime());

  const ageMs = isValidDate ? Math.max(0, nowMs - lastUpdatedDate.getTime()) : null;
  const isStale = ageMs === null ? true : ageMs > thresholdMs;

  return {
    lastUpdated: isValidDate ? lastUpdatedDate.toISOString() : null,
    isStale,
    freshnessStatus: isStale ? "stale" : "fresh",
    staleAgeSeconds: ageMs === null ? null : Math.floor(ageMs / 1000),
    staleThresholdMinutes: thresholdMinutes,
  };
};

const formatHospitalReadiness = (hospitalDoc, nowMs = Date.now()) => {
  const plain =
    typeof hospitalDoc.toObject === "function"
      ? hospitalDoc.toObject({ versionKey: false })
      : { ...hospitalDoc };

  const freshness = getFreshnessMeta(plain, nowMs);

  return {
    ...plain,
    isSimulatedData: Boolean(plain.isSimulatedData),
    lastUpdateSource: plain.lastUpdateSource || "seed",
    ...freshness,
  };
};

const buildCapacityUpdatePayload = ({
  source,
  hospitals,
  simulated = true,
  note,
  updatedAt = new Date(),
}) => {
  const nowMs = updatedAt.getTime();
  const formattedHospitals = hospitals.map((h) =>
    formatHospitalReadiness(h, nowMs)
  );

  return {
    event: "capacity:update",
    source,
    simulated: Boolean(simulated),
    label: simulated
      ? "SIMULATED_DATA — prototype demonstration only; NOT real-time hospital data."
      : "MANUAL_UPDATE",
    note:
      note ||
      (simulated
        ? "SIMULATED capacity, specialist, and equipment update."
        : "Manual capacity update recorded."),
    updatedAt: updatedAt.toISOString(),
    staleThresholdMinutes: getStaleThresholdMinutes(),
    count: formattedHospitals.length,
    hospitals: formattedHospitals,
  };
};

module.exports = {
  getStaleThresholdMinutes,
  getFreshnessMeta,
  formatHospitalReadiness,
  buildCapacityUpdatePayload,
};
