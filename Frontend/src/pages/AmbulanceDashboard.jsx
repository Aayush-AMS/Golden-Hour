import { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Navigation,
  RefreshCw,
  ShieldCheck,
  WifiOff,
} from "lucide-react";
import { api } from "../services/api";
import { getSocket } from "../services/socket";
import { useGoldenHour } from "../hooks/useGoldenHour";
import {
  loadLastDestination,
  saveLastDestination,
} from "../utils/destinationCache";
import MumbaiMap from "../components/MumbaiMap";
import {
  FreshnessBadge,
  SimulatedBadge,
  StatusBadge,
} from "../components/StatusBadges";

export default function AmbulanceDashboard() {
  const {
    hospitals,
    emergencies,
    isOnline,
    socketStatus,
    selectedIncidentId,
    setSelectedIncidentId,
    refreshEmergencies,
    pushToast,
  } = useGoldenHour();

  const [route, setRoute] = useState(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [usingCachedRoute, setUsingCachedRoute] = useState(false);
  const [cachedFallback, setCachedFallback] = useState(() =>
    loadLastDestination(selectedIncidentId || null)
  );
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [rerouteReason, setRerouteReason] = useState("");
  const [liveLoc, setLiveLoc] = useState(null);

  const liveIncident =
    emergencies.find((e) => e.incidentId === selectedIncidentId) ||
    emergencies[0] ||
    null;

  useEffect(() => {
    const targetId = liveIncident?.incidentId;
    if (!targetId) return;
    const socket = getSocket();
    const onLoc = (payload) => {
      if (payload?.incidentId === targetId) {
        setLiveLoc(payload);
      }
    };
    socket.on("ambulance:location", onLoc);
    return () => socket.off("ambulance:location", onLoc);
  }, [liveIncident?.incidentId]);

  const isOfflineMode = !liveIncident && Boolean(cachedFallback);
  const incident = liveIncident || cachedFallback;

  const assignedHospital = incident?.assignedHospital?.code
    ? hospitals.find((h) => h.code === incident.assignedHospital.code) ||
      cachedFallback?.assignedHospitalSnapshot ||
      null
    : null;

  const activePreAlert = incident?.preAlerts?.find(
    (p) => p.preAlertId === incident.activePreAlertId
  );

  // Persist last-known destination whenever a live dispatched incident is active
  useEffect(() => {
    if (!liveIncident?.assignedHospital?.code) return;
    const hospitalSnap = hospitals.find(
      (h) => h.code === liveIncident.assignedHospital.code
    );
    const snapshot = {
      incidentId: liveIncident.incidentId,
      ambulanceId: liveIncident.ambulanceId,
      emergencyType: liveIncident.emergencyType,
      severity: liveIncident.severity,
      status: liveIncident.status,
      preAlertStatus: liveIncident.preAlertStatus,
      activePreAlertId: liveIncident.activePreAlertId,
      assignedHospital: liveIncident.assignedHospital,
      assignedHospitalSnapshot: hospitalSnap || null,
      currentLocation: liveIncident.currentLocation,
      patient: liveIncident.patient,
      requiredResources: liveIncident.requiredResources,
      preAlerts: liveIncident.preAlerts || [],
      history: liveIncident.history || [],
      rerouteCount: liveIncident.rerouteCount || 0,
      route: route || cachedFallback?.route || null,
    };
    saveLastDestination(snapshot);
  }, [liveIncident, hospitals, route, cachedFallback?.route]);

  useEffect(() => {
    const incidentId = liveIncident?.incidentId;
    const currentLocation = liveIncident?.currentLocation;
    const hospitalCode = liveIncident?.assignedHospital?.code;

    if (!incidentId || !currentLocation || !hospitalCode) {
      return;
    }

    let active = true;

    (async () => {
      setRouteLoading(true);
      try {
        const res = await api.getRoute({
          ambulance: currentLocation,
          hospitalIdOrCode: hospitalCode,
          isEmergency: true,
        });
        if (!active) return;
        setRoute(res.data);
        setUsingCachedRoute(false);
        setError("");
      } catch (err) {
        if (!active) return;
        const cached = loadLastDestination(incidentId);
        if (cached?.route) {
          setCachedFallback(cached);
          setRoute(cached.route);
          setUsingCachedRoute(true);
        } else {
          setRoute(null);
          setUsingCachedRoute(false);
        }
        setError(err.message);
      } finally {
        if (active) setRouteLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [
    liveIncident?.incidentId,
    liveIncident?.currentLocation,
    liveIncident?.assignedHospital?.code,
  ]);

  const handleStatusChange = async (nextStatus) => {
    if (!liveIncident) return;
    setError("");
    setBusy(nextStatus);
    try {
      await api.updateEmergencyStatus(liveIncident.incidentId, {
        status: nextStatus,
        actor: liveIncident.ambulanceId,
      });
      await refreshEmergencies();
      pushToast(
        "Status Updated",
        `${liveIncident.incidentId} marked as ${nextStatus.replace(/_/g, " ")}.`,
        "success"
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  };

  const handleReroute = async () => {
    if (!liveIncident) return;
    setError("");
    setBusy("reroute");
    try {
      const res = await api.rerouteEmergency(liveIncident.incidentId, {
        reason: rerouteReason.trim() || "Requested by ambulance crew",
        actor: liveIncident.ambulanceId,
      });
      setRerouteReason("");
      await refreshEmergencies();
      pushToast(
        "Rerouted",
        `New destination: ${res.data.preAlert.hospitalShortName}.`,
        "info"
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  };

  if (!incident) {
    return (
      <div className="gh-page">
        <div className="gh-card gh-empty-hero">
          <Navigation size={32} />
          <h2>No Active Ambulance Assignments</h2>
          <p>
            Register and dispatch an emergency in the Dispatcher tab to track its route and ETA here.
          </p>
        </div>
      </div>
    );
  }

  const activeLiveLoc =
    liveLoc?.incidentId === incident?.incidentId ? liveLoc : null;
  const effectiveRoute = route || incident.route || null;
  const etaDisplay =
    activeLiveLoc?.remainingEtaMinutes ??
    effectiveRoute?.estimatedDurationMinutes ??
    activePreAlert?.etaMinutes ??
    "—";
  const distDisplay =
    activeLiveLoc?.remainingDistanceKm ??
    effectiveRoute?.distanceKm ??
    activePreAlert?.distanceKm ??
    "—";
  const cachedTimeLabel = cachedFallback?.cachedAt
    ? new Date(cachedFallback.cachedAt).toLocaleTimeString()
    : null;

  return (
    <div className="gh-page">
      {/* Top Incident Switcher */}
      <div className="gh-card gh-toolbar">
        <div>
          <h2>Ambulance Crew Console</h2>
          <p className="gh-muted">
            Live destination, OSRM road route, and hospital pre-alert status
          </p>
        </div>
        {emergencies.length > 0 && (
          <label className="gh-inline-select">
            <span>Active Incident</span>
            <select
              value={incident.incidentId}
              onChange={(e) => setSelectedIncidentId(e.target.value)}
            >
              {emergencies.map((e) => (
                <option key={e.incidentId} value={e.incidentId}>
                  {e.incidentId} · {e.ambulanceId} ({e.emergencyType}) — {e.status}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {(isOfflineMode || usingCachedRoute || !isOnline || socketStatus === "disconnected") &&
        cachedFallback && (
          <div className="gh-alert gh-alert-warn">
            <WifiOff size={15} />
            <span>
              <strong>Cached Last-Known Destination Active</strong>
              {cachedTimeLabel ? ` (saved ${cachedTimeLabel})` : ""} — showing{" "}
              <b>{cachedFallback.assignedHospital?.shortName}</b> route &amp; ETA while live connection recovers.
            </span>
          </div>
        )}

      {error && (
        <div className="gh-alert gh-alert-danger">
          <AlertCircle size={15} /> {error}
        </div>
      )}

      {/* Hero KPI Row */}
      <div className="gh-kpi-grid">
        <div className="gh-card gh-kpi-card">
          <small>Assigned Destination</small>
          <h3>{incident.assignedHospital?.shortName || "Not Yet Dispatched"}</h3>
          <div className="gh-badge-row">
            <StatusBadge status={incident.status} />
            {activePreAlert && <StatusBadge status={activePreAlert.status} />}
          </div>
        </div>

        <div className="gh-card gh-kpi-card accent">
          <small>
            Estimated Travel Time{" "}
            {effectiveRoute?.trafficAdjustment?.isSimulated
              ? "(SIMULATED Traffic)"
              : ""}
          </small>
          <div className="gh-kpi-big">
            <Clock size={24} />
            <span>{routeLoading ? "..." : `${etaDisplay} min`}</span>
          </div>
          <p className="gh-muted">
            {effectiveRoute?.trafficAdjustment
              ? `Base ${effectiveRoute.baseDurationMinutes} min · ${effectiveRoute.trafficAdjustment.level} (${effectiveRoute.trafficAdjustment.effectiveMultiplier}x)`
              : "OSRM does not provide live traffic"}
          </p>
        </div>

        <div className="gh-card gh-kpi-card">
          <small>Route Distance &amp; Source</small>
          <div className="gh-kpi-big">
            <Navigation size={22} />
            <span>{distDisplay} km</span>
          </div>
          <div className="gh-badge-row">
            <span className="gh-badge gh-badge-neutral">
              {usingCachedRoute || isOfflineMode
                ? "CACHED"
                : effectiveRoute?.provider || activePreAlert?.routeProvider || "Pending"}
            </span>
            <SimulatedBadge label="SIMULATED TRAFFIC" />
          </div>
        </div>

        <div className="gh-card gh-kpi-card">
          <small>Hospital Readiness</small>
          <h3>
            ICU: {assignedHospital?.capacity?.icuBeds?.available ?? "?"}/
            {assignedHospital?.capacity?.icuBeds?.total ?? "?"}
          </h3>
          <div className="gh-badge-row">
            {assignedHospital ? (
              <FreshnessBadge
                isStale={assignedHospital.isStale}
                staleAgeSeconds={assignedHospital.staleAgeSeconds}
                lastUpdated={assignedHospital.lastUpdated}
              />
            ) : (
              <span className="gh-muted">—</span>
            )}
          </div>
        </div>
      </div>

      {/* Map + Details Grid */}
      <div className="gh-grid-main">
        <section className="gh-card gh-card-map">
          <div className="gh-card-header">
            <h2>Route to {incident.assignedHospital?.shortName || "Destination"}</h2>
            {activePreAlert?.assignedBay && (
              <span className="gh-badge gh-badge-success">
                <ShieldCheck size={12} /> Assigned Bay: {activePreAlert.assignedBay}
              </span>
            )}
          </div>
          <MumbaiMap
            hospitals={assignedHospital ? [assignedHospital] : hospitals}
            ambulanceCoords={
              activeLiveLoc
                ? { lat: activeLiveLoc.lat, lng: activeLiveLoc.lng }
                : incident.currentLocation
            }
            assignedHospitalCode={incident.assignedHospital?.code || null}
            route={effectiveRoute}
            height="460px"
          />
          {effectiveRoute?.isFallback && (
            <div className="gh-alert gh-alert-warn" style={{ margin: "12px" }}>
              <AlertCircle size={15} /> OSRM unavailable — displaying Haversine fallback estimate ({effectiveRoute.fallbackReason}).
            </div>
          )}
        </section>

        <div className="gh-stack">
          <section className="gh-card">
            <div className="gh-card-header">
              <h2>Crew Actions</h2>
              <span className="gh-muted">{incident.ambulanceId}</span>
            </div>

            <div className="gh-btn-row">
              <button
                type="button"
                className="gh-btn gh-btn-primary"
                disabled={
                  !liveIncident ||
                  Boolean(busy) ||
                  ["arrived", "handover_complete", "cancelled"].includes(
                    incident.status
                  )
                }
                onClick={() => handleStatusChange("arrived")}
              >
                <CheckCircle2 size={15} /> Mark Arrived
              </button>
              <button
                type="button"
                className="gh-btn gh-btn-success"
                disabled={
                  !liveIncident ||
                  Boolean(busy) ||
                  ["handover_complete", "cancelled"].includes(incident.status)
                }
                onClick={() => handleStatusChange("handover_complete")}
              >
                <ShieldCheck size={15} /> Complete Handover
              </button>
            </div>

            {liveIncident &&
              !["handover_complete", "cancelled"].includes(incident.status) && (
                <div className="gh-reroute-box">
                  <label>
                    Request Reroute Reason
                    <input
                      value={rerouteReason}
                      onChange={(e) => setRerouteReason(e.target.value)}
                      placeholder="e.g., Road blocked / patient deteriorated"
                    />
                  </label>
                  <button
                    type="button"
                    className="gh-btn gh-btn-secondary gh-btn-full"
                    disabled={Boolean(busy)}
                    onClick={handleReroute}
                  >
                    <RefreshCw size={14} />{" "}
                    {busy === "reroute"
                      ? "Rerouting..."
                      : "Request Alternate Hospital"}
                  </button>
                </div>
              )}
          </section>

          <section className="gh-card">
            <div className="gh-card-header">
              <h2>Patient &amp; Required Resources</h2>
              <span className="gh-tag">Minimal Data</span>
            </div>
            <div className="gh-detail-grid">
              <div>
                <small>Age / Sex</small>
                <strong>
                  {incident.patient?.ageGroup} · {incident.patient?.sex}
                </strong>
              </div>
              <div>
                <small>Blood Group</small>
                <strong>{incident.patient?.bloodGroup || "Unknown"}</strong>
              </div>
              <div>
                <small>Vitals</small>
                <strong>
                  HR {incident.patient?.vitals?.heartRate ?? "—"} · SpO2{" "}
                  {incident.patient?.vitals?.spo2 ?? "—"}% · BP{" "}
                  {incident.patient?.vitals?.bloodPressure ?? "—"}
                </strong>
              </div>
              <div>
                <small>Complaint</small>
                <strong>{incident.patient?.chiefComplaint || "—"}</strong>
              </div>
            </div>
            <div className="gh-badge-row" style={{ marginTop: "12px" }}>
              {(incident.requiredResources?.capabilities || []).map((c) => (
                <span key={c} className="gh-chip-static">
                  {c}
                </span>
              ))}
              {(incident.requiredResources?.specialists || []).map((s) => (
                <span key={s} className="gh-chip-static spec">
                  {s}
                </span>
              ))}
            </div>
          </section>

          <section className="gh-card">
            <div className="gh-card-header">
              <h2>Incident Timeline</h2>
              <span className="gh-muted">
                {incident.rerouteCount > 0
                  ? `${incident.rerouteCount} reroute(s)`
                  : "Direct"}
              </span>
            </div>
            <ol className="gh-timeline">
              {[...(incident.history || [])].reverse().map((h, i) => (
                <li key={i}>
                  <strong>{h.event.replace(/_/g, " ")}</strong>
                  <span>{h.details}</span>
                  <small>{new Date(h.timestamp).toLocaleTimeString()}</small>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>
    </div>
  );
}
