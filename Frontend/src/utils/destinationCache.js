const STORAGE_PREFIX = "gh_last_dest_";
const LATEST_KEY = `${STORAGE_PREFIX}latest`;

export function saveLastDestination(snapshot) {
  if (!snapshot?.incidentId || !snapshot?.assignedHospital?.code) return;
  try {
    const payload = {
      ...snapshot,
      cachedAt: new Date().toISOString(),
    };
    const serialized = JSON.stringify(payload);
    localStorage.setItem(`${STORAGE_PREFIX}${snapshot.incidentId}`, serialized);
    localStorage.setItem(LATEST_KEY, serialized);
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export function loadLastDestination(incidentId = null) {
  try {
    const key = incidentId ? `${STORAGE_PREFIX}${incidentId}` : LATEST_KEY;
    const raw =
      localStorage.getItem(key) ||
      (incidentId ? localStorage.getItem(LATEST_KEY) : null);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.assignedHospital?.code ? parsed : null;
  } catch {
    return null;
  }
}
