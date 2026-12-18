const API_BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/+$/, "");

async function request(path, options = {}) {
  const url = `${API_BASE}${path}`;
  const headers = {
    ...(options.body ? { "Content-Type": "application/json" } : {}),
    ...(options.headers || {}),
  };

  const response = await fetch(url, {
    ...options,
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  const contentType = response.headers.get("content-type") || "";
  const data = contentType.includes("application/json")
    ? await response.json()
    : { success: false, message: await response.text() };

  if (!response.ok || data?.success === false) {
    const err = new Error(data?.message || `Request failed (${response.status})`);
    err.status = response.status;
    err.data = data;
    throw err;
  }

  return data;
}

export const api = {
  getHealth: () => request("/api/health"),

  // Hospitals & capacity
  getHospitals: (params = {}) => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== "")
    ).toString();
    return request(`/api/hospitals${qs ? `?${qs}` : ""}`);
  },
  getHospital: (idOrCode) => request(`/api/hospitals/${encodeURIComponent(idOrCode)}`),
  updateHospitalCapacity: (idOrCode, payload) =>
    request(`/api/hospitals/${encodeURIComponent(idOrCode)}/capacity`, {
      method: "PATCH",
      body: payload,
    }),

  // Routing & matching
  getRoute: (payload) =>
    request("/api/routing/route", { method: "POST", body: payload }),
  getMatchingProfiles: () => request("/api/matching/profiles"),
  recommendHospitals: (payload) =>
    request("/api/matching/recommend", { method: "POST", body: payload }),

  // Emergencies & pre-alerts
  createEmergency: (payload) =>
    request("/api/emergencies", { method: "POST", body: payload }),
  listEmergencies: (params = {}) => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== "")
    ).toString();
    return request(`/api/emergencies${qs ? `?${qs}` : ""}`);
  },
  getEmergency: (incidentId) =>
    request(`/api/emergencies/${encodeURIComponent(incidentId)}`),
  getEmergencyHistory: (incidentId) =>
    request(`/api/emergencies/${encodeURIComponent(incidentId)}/history`),
  dispatchEmergency: (incidentId, payload) =>
    request(`/api/emergencies/${encodeURIComponent(incidentId)}/dispatch`, {
      method: "POST",
      body: payload,
    }),
  acknowledgePreAlert: (incidentId, payload) =>
    request(`/api/emergencies/${encodeURIComponent(incidentId)}/acknowledge`, {
      method: "POST",
      body: payload,
    }),
  rejectPreAlert: (incidentId, payload) =>
    request(`/api/emergencies/${encodeURIComponent(incidentId)}/reject`, {
      method: "POST",
      body: payload,
    }),
  rerouteEmergency: (incidentId, payload) =>
    request(`/api/emergencies/${encodeURIComponent(incidentId)}/reroute`, {
      method: "POST",
      body: payload,
    }),
  updateEmergencyStatus: (incidentId, payload) =>
    request(`/api/emergencies/${encodeURIComponent(incidentId)}/status`, {
      method: "PATCH",
      body: payload,
    }),
  getHospitalPreAlerts: (hospitalCode, status) => {
    const qs = status ? `?status=${encodeURIComponent(status)}` : "";
    return request(
      `/api/emergencies/hospital/${encodeURIComponent(hospitalCode)}/prealerts${qs}`
    );
  },

  // Controlled Demo Simulation
  getDemoStatus: () => request("/api/demo/status"),
  startDemo: (payload = {}) =>
    request("/api/demo/start", { method: "POST", body: payload }),
  resetDemo: () => request("/api/demo/reset", { method: "POST" }),
};
