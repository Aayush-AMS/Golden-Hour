import { useEffect, useState } from "react";
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  MapPin,
  Navigation,
  RefreshCw,
  Send,
  ShieldAlert,
} from "lucide-react";
import { api } from "../services/api";
import { getSocket } from "../services/socket";
import { useGoldenHour } from "../hooks/useGoldenHour";
import MumbaiMap from "../components/MumbaiMap";
import DemoControlPanel from "../components/DemoControlPanel";
import {
  ConfidenceBadge,
  FreshnessBadge,
  ScoreBar,
  SimulatedBadge,
  StatusBadge,
} from "../components/StatusBadges";

const MUMBAI_PRESETS = [
  { label: "Bandra Station", lat: 19.0544, lng: 72.8402 },
  { label: "Dadar TT Circle", lat: 19.0178, lng: 72.8428 },
  { label: "Andheri West", lat: 19.1197, lng: 72.8464 },
  { label: "Marine Drive", lat: 18.9432, lng: 72.8235 },
  { label: "Ghatkopar East", lat: 19.086, lng: 72.908 },
];

const BLOOD_GROUPS = ["", "A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];

export default function DispatcherDashboard({ onNavigate }) {
  const {
    hospitals,
    emergencies,
    profiles,
    selectedIncidentId,
    setSelectedIncidentId,
    setSelectedHospitalCode,
    refreshEmergencies,
    pushToast,
  } = useGoldenHour();

  const [form, setForm] = useState({
    ambulanceId: "AMB-MUM-101",
    emergencyType: "cardiac",
    severity: "critical",
    lat: 19.0544,
    lng: 72.8402,
    trafficLevel: "",
    ageGroup: "adult",
    sex: "male",
    bloodGroup: "O+",
    chiefComplaint: "Acute chest pain radiating to left arm",
    heartRate: "118",
    spo2: "92",
    bloodPressure: "150/95",
    gcsScore: "15",
  });

  const [matchResult, setMatchResult] = useState(null);
  const [activeMatchCode, setActiveMatchCode] = useState(null);
  const [showExcluded, setShowExcluded] = useState(false);
  const [busyAction, setBusyAction] = useState("");
  const [formError, setFormError] = useState("");
  const [demoState, setDemoState] = useState(null);
  const [demoLiveLoc, setDemoLiveLoc] = useState(null);

  useEffect(() => {
    let active = true;
    api
      .getDemoStatus()
      .then((res) => {
        if (!active) return;
        const st = res.data;
        setDemoState(st);
        if (st?.recommendations) {
          setMatchResult(st.recommendations);
        }
      })
      .catch(() => {});

    const socket = getSocket();

    const onDemoUpdate = (st) => {
      setDemoState(st);
      if (st?.status === "idle") {
        setDemoLiveLoc(null);
        return;
      }
      if (st?.scenario?.origin) {
        setForm((prev) => ({
          ...prev,
          emergencyType: st.scenario.emergencyType || "cardiac",
          ambulanceId: st.scenario.ambulanceId || "AMB-DEMO-001",
          lat: st.currentLocation?.lat ?? st.scenario.origin.lat,
          lng: st.currentLocation?.lng ?? st.scenario.origin.lng,
        }));
      }
      if (st?.recommendations) {
        setMatchResult(st.recommendations);
        setActiveMatchCode(
          st.reroutedHospitalCode ||
            st.primaryHospitalCode ||
            st.recommendations.matches?.[0]?.hospital?.code ||
            null
        );
      }
      if (st?.incidentId) {
        setSelectedIncidentId(st.incidentId);
      }
    };

    const onAmbulanceLocation = (loc) => {
      if (loc?.ambulanceId === "AMB-DEMO-001") {
        setDemoLiveLoc(loc);
      }
    };

    socket.on("demo:update", onDemoUpdate);
    socket.on("ambulance:location", onAmbulanceLocation);

    return () => {
      active = false;
      socket.off("demo:update", onDemoUpdate);
      socket.off("ambulance:location", onAmbulanceLocation);
    };
  }, [setSelectedIncidentId]);

  const handleStartDemo = async () => {
    setFormError("");
    setBusyAction("demo:start");
    setDemoLiveLoc(null);
    try {
      const res = await api.startDemo();
      setDemoState(res.data);
      pushToast(
        "SIMULATED Demo Started",
        "Running 8-step Ghatkopar cardiac scenario live.",
        "info"
      );
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleResetDemo = async () => {
    setFormError("");
    setBusyAction("demo:reset");
    try {
      const res = await api.resetDemo();
      setDemoState(res.data);
      setDemoLiveLoc(null);
      setMatchResult(null);
      setActiveMatchCode(null);
      await refreshEmergencies();
      pushToast("Demo Reset", res.message || "Simulated demo cleared.", "success");
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const activeIncident = emergencies.find(
    (e) => e.incidentId === selectedIncidentId
  );

  const selectedMatch =
    matchResult?.matches?.find((m) => m.hospital.code === activeMatchCode) ||
    matchResult?.matches?.[0] ||
    null;

  const updateField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const buildPatientPayload = () => ({
    ageGroup: form.ageGroup,
    sex: form.sex,
    bloodGroup: form.bloodGroup || null,
    chiefComplaint: form.chiefComplaint,
    vitals: {
      heartRate: form.heartRate !== "" ? Number(form.heartRate) : null,
      spo2: form.spo2 !== "" ? Number(form.spo2) : null,
      bloodPressure: form.bloodPressure || null,
      gcsScore: form.gcsScore !== "" ? Number(form.gcsScore) : null,
      conscious: Number(form.gcsScore || 15) >= 9,
    },
  });

  const handleFindMatches = async () => {
    setFormError("");
    setBusyAction("match");
    try {
      const res = await api.recommendHospitals({
        ambulance: { lat: Number(form.lat), lng: Number(form.lng) },
        emergencyType: form.emergencyType,
        bloodGroup: form.bloodGroup || undefined,
        trafficLevel: form.trafficLevel || undefined,
      });
      setMatchResult(res.data);
      setActiveMatchCode(res.data.matches?.[0]?.hospital?.code || null);
      pushToast(
        "Hospital Match Complete",
        `Found ${res.data.eligibleCount} eligible (${res.data.excludedCount} excluded).`,
        "info"
      );
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    setFormError("");
    setBusyAction("register");
    try {
      const res = await api.createEmergency({
        ambulanceId: form.ambulanceId,
        emergencyType: form.emergencyType,
        severity: form.severity,
        location: { lat: Number(form.lat), lng: Number(form.lng) },
        trafficLevel: form.trafficLevel || undefined,
        patient: buildPatientPayload(),
      });
      const { incident, recommendations } = res.data;
      setMatchResult(recommendations);
      setActiveMatchCode(recommendations.matches?.[0]?.hospital?.code || null);
      await refreshEmergencies();
      setSelectedIncidentId(incident.incidentId);
      pushToast(
        "Emergency Registered",
        `${incident.incidentId} created. Ready to dispatch.`,
        "success"
      );
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleDispatch = async (hospitalCode) => {
    setFormError("");
    setBusyAction(`dispatch:${hospitalCode}`);
    try {
      let targetIncidentId = selectedIncidentId;

      const needsNewIncident =
        !targetIncidentId ||
        !activeIncident ||
        activeIncident.status !== "registered" ||
        activeIncident.emergencyType !== form.emergencyType;

      if (needsNewIncident) {
        const created = await api.createEmergency({
          ambulanceId: form.ambulanceId,
          emergencyType: form.emergencyType,
          severity: form.severity,
          location: { lat: Number(form.lat), lng: Number(form.lng) },
          trafficLevel: form.trafficLevel || undefined,
          patient: buildPatientPayload(),
        });
        targetIncidentId = created.data.incident.incidentId;
        setSelectedIncidentId(targetIncidentId);
      }

      const res = await api.dispatchEmergency(targetIncidentId, {
        hospitalIdOrCode: hospitalCode,
        trafficLevel: form.trafficLevel || undefined,
        notes: `Dispatched for ${form.emergencyType} emergency (${form.severity}).`,
      });
      await refreshEmergencies();
      setSelectedHospitalCode(hospitalCode);
      pushToast(
        "Pre-Alert Sent",
        `${targetIncidentId} dispatched to ${res.data.preAlert.hospitalShortName} (ETA ${res.data.preAlert.etaMinutes ?? "?"} min).`,
        "success"
      );
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleReroute = async (incidentId) => {
    setFormError("");
    setBusyAction(`reroute:${incidentId}`);
    try {
      const res = await api.rerouteEmergency(incidentId, {
        reason: "Manual dispatcher reroute",
        trafficLevel: form.trafficLevel || undefined,
      });
      await refreshEmergencies();
      const newCode = res.data.incident.assignedHospital?.code;
      if (newCode) setSelectedHospitalCode(newCode);
      pushToast(
        "Ambulance Rerouted",
        `${incidentId} rerouted to ${res.data.preAlert.hospitalShortName}.`,
        "info"
      );
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const emergencyTypes = Object.keys(profiles).length
    ? Object.entries(profiles)
    : [
        ["cardiac", { label: "Cardiac Emergency / STEMI" }],
        ["stroke", { label: "Acute Stroke" }],
        ["trauma", { label: "Major Trauma / Polytrauma" }],
        ["burn", { label: "Severe Burns" }],
        ["pediatric", { label: "Pediatric Critical Emergency" }],
        ["respiratory", { label: "Acute Respiratory Failure" }],
      ];

  const mapAmbulanceCoords =
    demoState?.status === "running" && demoLiveLoc
      ? { lat: demoLiveLoc.lat, lng: demoLiveLoc.lng }
      : { lat: Number(form.lat), lng: Number(form.lng) };

  const mapRoute =
    (demoState?.status === "running" || demoState?.status === "completed") &&
    demoState?.activeRoute
      ? demoState.activeRoute
      : selectedMatch?.route || null;

  const mapAssignedCode =
    demoState?.status === "running" || demoState?.status === "completed"
      ? demoState.reroutedHospitalCode || demoState.primaryHospitalCode
      : activeIncident?.assignedHospital?.code || null;

  return (
    <div className="gh-page">
      <DemoControlPanel
        demoState={demoState}
        liveLocation={demoLiveLoc}
        busy={busyAction === "demo:start" || busyAction === "demo:reset"}
        onStart={handleStartDemo}
        onReset={handleResetDemo}
      />

      <div className="gh-grid-main">
        {/* Left: Emergency Form */}
        <section className="gh-card">
          <div className="gh-card-header">
            <h2>Register Emergency</h2>
            <span className="gh-tag">Minimal PII Only</span>
          </div>

          <form onSubmit={handleRegister} className="gh-form">
            <div className="gh-row-2">
              <label>
                Emergency Type
                <select
                  value={form.emergencyType}
                  onChange={(e) => updateField("emergencyType", e.target.value)}
                >
                  {emergencyTypes.map(([key, p]) => (
                    <option key={key} value={key}>
                      {p.label || key}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Severity
                <select
                  value={form.severity}
                  onChange={(e) => updateField("severity", e.target.value)}
                >
                  <option value="critical">Critical</option>
                  <option value="high">High</option>
                  <option value="moderate">Moderate</option>
                </select>
              </label>
            </div>

            <div className="gh-row-2">
              <label>
                Ambulance ID
                <input
                  value={form.ambulanceId}
                  onChange={(e) => updateField("ambulanceId", e.target.value)}
                  placeholder="AMB-MUM-101"
                />
              </label>

              <label>
                Traffic Profile (Simulated)
                <select
                  value={form.trafficLevel}
                  onChange={(e) => updateField("trafficLevel", e.target.value)}
                >
                  <option value="">Auto (IST Time-of-Day)</option>
                  <option value="low">Low (1.05x)</option>
                  <option value="moderate">Moderate (1.35x)</option>
                  <option value="heavy">Heavy (1.65x)</option>
                  <option value="severe">Severe (1.95x)</option>
                </select>
              </label>
            </div>

            <div className="gh-presets">
              <span className="gh-presets-label">
                <MapPin size={13} /> Pickup Preset:
              </span>
              {MUMBAI_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  className="gh-chip"
                  onClick={() =>
                    setForm((prev) => ({ ...prev, lat: p.lat, lng: p.lng }))
                  }
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="gh-row-2">
              <label>
                Latitude
                <input
                  type="number"
                  step="0.0001"
                  value={form.lat}
                  onChange={(e) => updateField("lat", e.target.value)}
                />
              </label>
              <label>
                Longitude
                <input
                  type="number"
                  step="0.0001"
                  value={form.lng}
                  onChange={(e) => updateField("lng", e.target.value)}
                />
              </label>
            </div>

            <div className="gh-divider">Minimal Clinical Triage</div>

            <div className="gh-row-3">
              <label>
                Age Group
                <select
                  value={form.ageGroup}
                  onChange={(e) => updateField("ageGroup", e.target.value)}
                >
                  <option value="adult">Adult</option>
                  <option value="elderly">Elderly</option>
                  <option value="pediatric">Pediatric</option>
                  <option value="neonate">Neonate</option>
                  <option value="unknown">Unknown</option>
                </select>
              </label>

              <label>
                Sex
                <select
                  value={form.sex}
                  onChange={(e) => updateField("sex", e.target.value)}
                >
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Other</option>
                  <option value="unknown">Unknown</option>
                </select>
              </label>

              <label>
                Blood Group
                <select
                  value={form.bloodGroup}
                  onChange={(e) => updateField("bloodGroup", e.target.value)}
                >
                  {BLOOD_GROUPS.map((bg) => (
                    <option key={bg || "none"} value={bg}>
                      {bg || "Unknown"}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label>
              Chief Complaint
              <input
                value={form.chiefComplaint}
                onChange={(e) => updateField("chiefComplaint", e.target.value)}
                maxLength={200}
                placeholder="Brief clinical symptom summary"
              />
            </label>

            <div className="gh-row-4">
              <label>
                HR (bpm)
                <input
                  type="number"
                  value={form.heartRate}
                  onChange={(e) => updateField("heartRate", e.target.value)}
                />
              </label>
              <label>
                SpO2 (%)
                <input
                  type="number"
                  value={form.spo2}
                  onChange={(e) => updateField("spo2", e.target.value)}
                />
              </label>
              <label>
                BP
                <input
                  value={form.bloodPressure}
                  onChange={(e) => updateField("bloodPressure", e.target.value)}
                />
              </label>
              <label>
                GCS
                <input
                  type="number"
                  min={3}
                  max={15}
                  value={form.gcsScore}
                  onChange={(e) => updateField("gcsScore", e.target.value)}
                />
              </label>
            </div>

            {formError && (
              <div className="gh-alert gh-alert-danger">
                <AlertCircle size={15} /> {formError}
              </div>
            )}

            <div className="gh-btn-row">
              <button
                type="button"
                className="gh-btn gh-btn-secondary"
                onClick={handleFindMatches}
                disabled={Boolean(busyAction)}
              >
                <Navigation size={15} />
                {busyAction === "match" ? "Matching..." : "Preview Top 3"}
              </button>
              <button
                type="submit"
                className="gh-btn gh-btn-primary"
                disabled={Boolean(busyAction)}
              >
                <ShieldAlert size={15} />
                {busyAction === "register" ? "Registering..." : "Register Incident"}
              </button>
            </div>
          </form>
        </section>

        {/* Right: Mumbai Map + Active Incidents */}
        <div className="gh-stack">
          <section className="gh-card gh-card-map">
            <div className="gh-card-header">
              <h2>Mumbai Dispatch Map</h2>
              <span className="gh-muted">
                {hospitals.length} hospitals · OpenStreetMap + OSRM
              </span>
            </div>
            <MumbaiMap
              hospitals={hospitals}
              ambulanceCoords={mapAmbulanceCoords}
              recommended={matchResult?.matches || []}
              assignedHospitalCode={mapAssignedCode}
              route={mapRoute}
              selectableOrigin={demoState?.status !== "running"}
              onSelectOrigin={(coords) =>
                setForm((prev) => ({ ...prev, lat: coords.lat, lng: coords.lng }))
              }
              height="430px"
            />
          </section>

          <section className="gh-card">
            <div className="gh-card-header">
              <h2>Active Incidents ({emergencies.length})</h2>
              <span className="gh-muted">Real-time via Socket.IO</span>
            </div>

            {emergencies.length === 0 ? (
              <p className="gh-empty">
                No emergencies registered yet. Register an incident to dispatch and send a hospital pre-alert.
              </p>
            ) : (
              <div className="gh-incident-list">
                {emergencies.map((em) => {
                  const selected = em.incidentId === selectedIncidentId;
                  return (
                    <div
                      key={em.incidentId}
                      className={`gh-incident-item ${selected ? "selected" : ""}`}
                      onClick={() => setSelectedIncidentId(em.incidentId)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") setSelectedIncidentId(em.incidentId);
                      }}
                    >
                      <div className="gh-incident-top">
                        <div>
                          <strong>{em.incidentId}</strong>{" "}
                          <span className="gh-muted">
                            {em.ambulanceId} · {em.emergencyType.toUpperCase()}
                          </span>
                        </div>
                        <StatusBadge status={em.status} />
                      </div>
                      <div className="gh-incident-meta">
                        <span>
                          Hospital:{" "}
                          <b>{em.assignedHospital?.shortName || "Unassigned"}</b>
                        </span>
                        <span>
                          Alert: <b>{em.preAlertStatus}</b>
                        </span>
                        {em.rerouteCount > 0 && (
                          <span>Reroutes: {em.rerouteCount}</span>
                        )}
                      </div>
                      <div className="gh-incident-actions">
                        <button
                          type="button"
                          className="gh-link-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedIncidentId(em.incidentId);
                            onNavigate("ambulance");
                          }}
                        >
                          Ambulance View
                        </button>
                        {em.assignedHospital?.code && (
                          <button
                            type="button"
                            className="gh-link-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedHospitalCode(em.assignedHospital.code);
                              onNavigate("hospital");
                            }}
                          >
                            Hospital ER
                          </button>
                        )}
                        {!["handover_complete", "cancelled", "registered"].includes(em.status) && (
                          <button
                            type="button"
                            className="gh-link-btn danger"
                            disabled={busyAction === `reroute:${em.incidentId}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleReroute(em.incidentId);
                            }}
                          >
                            <RefreshCw size={12} /> Reroute
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Bottom: Explainable Top 3 Hospital Ranking */}
      {matchResult && (
        <section className="gh-card">
          <div className="gh-card-header">
            <div>
              <h2>
                Top {matchResult.matches.length} Hospital Recommendations ·{" "}
                {matchResult.emergencyLabel}
              </h2>
              <p className="gh-muted">
                Evaluated {matchResult.totalEvaluated} hospitals ·{" "}
                <strong>{matchResult.eligibleCount}</strong> eligible ·{" "}
                <strong>{matchResult.excludedCount}</strong> excluded for missing mandatory clinical requirements
              </p>
            </div>
            <SimulatedBadge label="SIMULATED CAPACITY & TRAFFIC" />
          </div>

          <div className="gh-rank-grid">
            {matchResult.matches.map((match) => {
              const h = match.hospital;
              const isSelected = activeMatchCode === h.code;
              const isDispatching = busyAction === `dispatch:${h.code}`;
              return (
                <article
                  key={h.code}
                  className={`gh-rank-card ${isSelected ? "active" : ""}`}
                  onClick={() => setActiveMatchCode(h.code)}
                >
                  <div className="gh-rank-head">
                    <span className="gh-rank-num">#{match.rank}</span>
                    <div className="gh-rank-title">
                      <h3>{h.shortName || h.name}</h3>
                      <p>
                        {h.area} · {h.code} · {h.capabilities?.traumaLevel}
                      </p>
                    </div>
                    <div className="gh-rank-score">
                      <strong>{match.totalScore}</strong>
                      <span>score</span>
                    </div>
                  </div>

                  <div className="gh-badge-row">
                    <StatusBadge status={h.status} />
                    <FreshnessBadge
                      isStale={h.isStale}
                      staleAgeSeconds={h.staleAgeSeconds}
                      lastUpdated={h.lastUpdated}
                    />
                    <ConfidenceBadge level={match.confidenceLevel} />
                    {h.isSimulatedData && <SimulatedBadge />}
                  </div>

                  <div className="gh-eta-strip">
                    <div>
                      <small>ETA ({match.route?.provider})</small>
                      <strong>
                        {match.route?.estimatedDurationMinutes ?? "?"} min
                      </strong>
                    </div>
                    <div>
                      <small>Distance</small>
                      <strong>{match.route?.distanceKm ?? "?"} km</strong>
                    </div>
                    <div>
                      <small>ICU / Vent</small>
                      <strong>
                        {h.capacity?.icuBeds?.available ?? "?"} /{" "}
                        {h.capacity?.ventilators?.available ?? "?"}
                      </strong>
                    </div>
                  </div>

                  <div className="gh-scores">
                    <ScoreBar
                      label="Clinical Capabilities"
                      {...match.scoreBreakdown.clinicalCapabilities}
                    />
                    <ScoreBar
                      label="ICU & Equipment"
                      {...match.scoreBreakdown.icuAndEquipment}
                    />
                    <ScoreBar
                      label="Specialists"
                      {...match.scoreBreakdown.specialists}
                    />
                    <ScoreBar
                      label="Travel Time"
                      {...match.scoreBreakdown.travelTime}
                    />
                    <ScoreBar
                      label="Freshness & Confidence"
                      {...match.scoreBreakdown.freshnessAndConfidence}
                    />
                  </div>

                  <ul className="gh-reasons">
                    {match.reasons.slice(0, 4).map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>

                  {match.warnings.length > 0 && (
                    <div className="gh-warnings">
                      {match.warnings.map((w, i) => (
                        <div key={i}>⚠ {w}</div>
                      ))}
                    </div>
                  )}

                  <button
                    type="button"
                    className="gh-btn gh-btn-primary gh-btn-full"
                    disabled={Boolean(busyAction)}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDispatch(h.code);
                    }}
                  >
                    <Send size={14} />
                    {isDispatching
                      ? "Dispatching..."
                      : `Dispatch & Pre-Alert ${h.shortName || h.code}`}
                  </button>
                </article>
              );
            })}
          </div>

          {matchResult.excludedHospitals?.length > 0 && (
            <div className="gh-excluded">
              <button
                type="button"
                className="gh-excluded-toggle"
                onClick={() => setShowExcluded((s) => !s)}
              >
                <span>
                  Excluded Hospitals ({matchResult.excludedHospitals.length})
                </span>
                {showExcluded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              </button>
              {showExcluded && (
                <div className="gh-excluded-list">
                  {matchResult.excludedHospitals.map((ex) => (
                    <div key={ex.code} className="gh-excluded-item">
                      <strong>
                        {ex.name} ({ex.code})
                      </strong>
                      <span>{ex.reasons.join(" · ")}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
