import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  BellRing,
  CheckCircle2,
  Save,
  XCircle,
} from "lucide-react";
import { api } from "../services/api";
import { getSocket } from "../services/socket";
import { useGoldenHour } from "../hooks/useGoldenHour";
import {
  FreshnessBadge,
  SimulatedBadge,
  StatusBadge,
} from "../components/StatusBadges";

const EDITABLE_SPECIALISTS = [
  "emergencyMedicine",
  "traumaSurgery",
  "cardiology",
  "neurology",
  "burnCare",
  "pediatrics",
  "criticalCare",
];

function buildCapacityFormState(hospital) {
  return {
    status: hospital.status || "accepting",
    icuAvailable: hospital.capacity?.icuBeds?.available ?? 0,
    icuTotal: hospital.capacity?.icuBeds?.total ?? 0,
    erAvailable: hospital.capacity?.emergencyBeds?.available ?? 0,
    erTotal: hospital.capacity?.emergencyBeds?.total ?? 0,
    ventAvailable: hospital.capacity?.ventilators?.available ?? 0,
    ventTotal: hospital.capacity?.ventilators?.total ?? 0,
    specialists: EDITABLE_SPECIALISTS.reduce((acc, k) => {
      acc[k] = hospital.specialists?.[k] ?? 0;
      return acc;
    }, {}),
  };
}

function CapacityEditor({ hospital, onSaved, onError }) {
  const [capForm, setCapForm] = useState(() => buildCapacityFormState(hospital));
  const [saving, setSaving] = useState(false);

  const handleSaveCapacity = async (e) => {
    e.preventDefault();
    onError("");
    setSaving(true);
    try {
      const specialistsPayload = {};
      for (const key of EDITABLE_SPECIALISTS) {
        specialistsPayload[key] = Number(capForm.specialists[key]);
      }
      await api.updateHospitalCapacity(hospital.code, {
        status: capForm.status,
        capacity: {
          icuBeds: {
            total: Number(capForm.icuTotal),
            available: Number(capForm.icuAvailable),
          },
          emergencyBeds: {
            total: Number(capForm.erTotal),
            available: Number(capForm.erAvailable),
          },
          ventilators: {
            total: Number(capForm.ventTotal),
            available: Number(capForm.ventAvailable),
          },
        },
        specialists: specialistsPayload,
        isSimulated: true,
      });
      await onSaved();
    } catch (err) {
      onError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSaveCapacity} className="gh-form">
      <label>
        ER Acceptance Status
        <select
          value={capForm.status}
          onChange={(e) =>
            setCapForm((prev) => ({ ...prev, status: e.target.value }))
          }
        >
          <option value="accepting">Accepting Emergencies</option>
          <option value="busy">Busy</option>
          <option value="diverting">Diverting</option>
          <option value="closed">Closed</option>
        </select>
      </label>

      <div className="gh-divider">Beds &amp; Equipment (Available / Total)</div>

      <div className="gh-row-2">
        <label>
          ICU Available
          <input
            type="number"
            min={0}
            max={capForm.icuTotal}
            value={capForm.icuAvailable}
            onChange={(e) =>
              setCapForm((prev) => ({ ...prev, icuAvailable: e.target.value }))
            }
          />
        </label>
        <label>
          ICU Total
          <input
            type="number"
            min={0}
            value={capForm.icuTotal}
            onChange={(e) =>
              setCapForm((prev) => ({ ...prev, icuTotal: e.target.value }))
            }
          />
        </label>
      </div>

      <div className="gh-row-2">
        <label>
          Emergency Beds Available
          <input
            type="number"
            min={0}
            max={capForm.erTotal}
            value={capForm.erAvailable}
            onChange={(e) =>
              setCapForm((prev) => ({ ...prev, erAvailable: e.target.value }))
            }
          />
        </label>
        <label>
          Emergency Beds Total
          <input
            type="number"
            min={0}
            value={capForm.erTotal}
            onChange={(e) =>
              setCapForm((prev) => ({ ...prev, erTotal: e.target.value }))
            }
          />
        </label>
      </div>

      <div className="gh-row-2">
        <label>
          Ventilators Available
          <input
            type="number"
            min={0}
            max={capForm.ventTotal}
            value={capForm.ventAvailable}
            onChange={(e) =>
              setCapForm((prev) => ({ ...prev, ventAvailable: e.target.value }))
            }
          />
        </label>
        <label>
          Ventilators Total
          <input
            type="number"
            min={0}
            value={capForm.ventTotal}
            onChange={(e) =>
              setCapForm((prev) => ({ ...prev, ventTotal: e.target.value }))
            }
          />
        </label>
      </div>

      <div className="gh-divider">On-Duty Specialists</div>

      <div className="gh-row-2">
        {EDITABLE_SPECIALISTS.map((key) => (
          <label key={key}>
            {key}
            <input
              type="number"
              min={0}
              value={capForm.specialists[key]}
              onChange={(e) =>
                setCapForm((prev) => ({
                  ...prev,
                  specialists: {
                    ...prev.specialists,
                    [key]: e.target.value,
                  },
                }))
              }
            />
          </label>
        ))}
      </div>

      <button
        type="submit"
        className="gh-btn gh-btn-primary gh-btn-full"
        disabled={saving}
      >
        <Save size={15} />
        {saving ? "Saving & Broadcasting..." : "Save Capacity & Broadcast"}
      </button>

      <p className="gh-muted" style={{ fontSize: "0.78rem" }}>
        Last updated:{" "}
        {hospital.lastUpdated
          ? new Date(hospital.lastUpdated).toLocaleString()
          : "Unknown"}{" "}
        · Updates are labelled SIMULATED and broadcast via Socket.IO event{" "}
        <code>capacity:update</code>.
      </p>
    </form>
  );
}

export default function HospitalDashboard() {
  const {
    hospitals,
    selectedHospitalCode,
    setSelectedHospitalCode,
    refreshHospitals,
    refreshEmergencies,
    pushToast,
  } = useGoldenHour();

  const [alerts, setAlerts] = useState([]);
  const [loadedCode, setLoadedCode] = useState("");
  const [bayByAlert, setBayByAlert] = useState({});
  const [rejectReasonByAlert, setRejectReasonByAlert] = useState({});
  const [autoRerouteByAlert, setAutoRerouteByAlert] = useState({});
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const hospital =
    hospitals.find((h) => h.code === selectedHospitalCode) || hospitals[0] || null;

  const refreshAlerts = useCallback(async (code) => {
    if (!code) return;
    try {
      const res = await api.getHospitalPreAlerts(code);
      setAlerts(res.data || []);
      setLoadedCode(code);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    if (!hospital?.code) return;
    const code = hospital.code;
    let active = true;

    api
      .getHospitalPreAlerts(code)
      .then((res) => {
        if (!active) return;
        setAlerts(res.data || []);
        setLoadedCode(code);
      })
      .catch((err) => {
        if (active) setError(err.message);
      });

    const socket = getSocket();
    socket.emit("join:hospital", code);

    const onReconnectJoin = () => {
      // Re-subscribe room after Socket.IO reconnects (new socket ID) and sync missed alerts
      socket.emit("join:hospital", code);
      refreshAlerts(code);
    };

    const onPreAlert = (payload) => {
      refreshAlerts(code);
      pushToast(
        payload.event === "prealert:new"
          ? `New Pre-Alert (${code})`
          : `Pre-Alert Updated (${code})`,
        `${payload.incidentId} · ${payload.emergencyType} · Status: ${payload.preAlert?.status}`,
        payload.event === "prealert:new" ? "danger" : "info"
      );
    };

    socket.on("connect", onReconnectJoin);
    socket.on("prealert:new", onPreAlert);
    socket.on("prealert:updated", onPreAlert);

    return () => {
      active = false;
      socket.emit("leave:hospital", code);
      socket.off("connect", onReconnectJoin);
      socket.off("prealert:new", onPreAlert);
      socket.off("prealert:updated", onPreAlert);
    };
  }, [hospital?.code, refreshAlerts, pushToast]);

  const handleAcknowledge = async (incidentId, preAlertId) => {
    setError("");
    setBusy(`ack:${preAlertId}`);
    try {
      await api.acknowledgePreAlert(incidentId, {
        hospitalIdOrCode: hospital.code,
        respondedByRole: "ER_DESK",
        assignedBay: bayByAlert[preAlertId] || "ER Bay 1",
      });
      await Promise.all([refreshAlerts(hospital.code), refreshEmergencies()]);
      pushToast(
        "Pre-Alert Acknowledged",
        `${incidentId} confirmed by ${hospital.shortName}.`,
        "success"
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  };

  const handleReject = async (incidentId, preAlertId) => {
    const reason = (rejectReasonByAlert[preAlertId] || "").trim();
    if (!reason) {
      setError("Please enter a rejection reason before rejecting.");
      return;
    }
    setError("");
    setBusy(`rej:${preAlertId}`);
    try {
      const autoReroute = autoRerouteByAlert[preAlertId] ?? true;
      await api.rejectPreAlert(incidentId, {
        hospitalIdOrCode: hospital.code,
        reason,
        autoReroute,
      });
      await Promise.all([refreshAlerts(hospital.code), refreshEmergencies()]);
      pushToast(
        "Pre-Alert Rejected",
        autoReroute
          ? `${incidentId} rejected and auto-rerouted.`
          : `${incidentId} rejected; dispatcher notified.`,
        "danger"
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  };

  if (!hospital) {
    return (
      <div className="gh-page">
        <div className="gh-card gh-empty-hero">
          <h2>Loading Hospitals...</h2>
        </div>
      </div>
    );
  }

  const alertsLoading = loadedCode !== hospital.code;

  return (
    <div className="gh-page">
      <div className="gh-card gh-toolbar">
        <div>
          <h2>Hospital ER Pre-Alert &amp; Capacity Console</h2>
          <div className="gh-badge-row" style={{ marginTop: "6px" }}>
            <StatusBadge status={hospital.status} />
            <FreshnessBadge
              isStale={hospital.isStale}
              staleAgeSeconds={hospital.staleAgeSeconds}
              lastUpdated={hospital.lastUpdated}
            />
            <SimulatedBadge label="SIMULATED CAPACITY" />
          </div>
        </div>
        <label className="gh-inline-select">
          <span>Active Hospital Room</span>
          <select
            value={hospital.code}
            onChange={(e) => setSelectedHospitalCode(e.target.value)}
          >
            {hospitals.map((h) => (
              <option key={h.code} value={h.code}>
                {h.shortName || h.name} ({h.code}) — {h.area}
              </option>
            ))}
          </select>
        </label>
      </div>

      {hospital.isStale && (
        <div className="gh-alert gh-alert-warn">
          <AlertCircle size={15} /> Readiness data for{" "}
          <strong>{hospital.shortName || hospital.code}</strong> is{" "}
          <strong>STALE</strong>. Verify or update bed/equipment availability before confirming incoming pre-alerts.
        </div>
      )}

      {error && (
        <div className="gh-alert gh-alert-danger">
          <AlertCircle size={15} /> {error}
        </div>
      )}

      <div className="gh-grid-main">
        {/* Left: Incoming Pre-Alerts */}
        <section className="gh-card">
          <div className="gh-card-header">
            <h2>
              <BellRing size={17} /> Incoming Pre-Alerts ({alertsLoading ? "…" : alerts.length})
            </h2>
            <span className="gh-muted">Room: hospital:{hospital.code}</span>
          </div>

          {alertsLoading ? (
            <p className="gh-empty">Loading pre-alerts...</p>
          ) : alerts.length === 0 ? (
            <p className="gh-empty">
              No pre-alerts received for {hospital.shortName} yet. Dispatch an ambulance to this hospital to test live pre-alerts.
            </p>
          ) : (
            <div className="gh-alert-list">
              {alerts.map(({ incidentId, ambulanceId, emergencyType, severity, preAlert }) => {
                const pa = preAlert;
                const canRespond = ["sent", "acknowledged"].includes(pa.status);
                const canAck = pa.status === "sent";
                return (
                  <article
                    key={pa.preAlertId}
                    className={`gh-prealert-card status-${pa.status}`}
                  >
                    <div className="gh-prealert-head">
                      <div>
                        <strong>
                          {emergencyType.toUpperCase()} · {incidentId}
                        </strong>
                        <p className="gh-muted">
                          {ambulanceId} · Severity: <b>{severity}</b> · ETA:{" "}
                          <b>{pa.etaMinutes ?? "?"} min</b> ({pa.distanceKm ?? "?"} km)
                        </p>
                      </div>
                      <StatusBadge status={pa.status} />
                    </div>

                    <div className="gh-detail-grid">
                      <div>
                        <small>Patient Summary (Minimal)</small>
                        <strong>
                          {pa.patientSummary?.ageGroup} · {pa.patientSummary?.sex} · Blood:{" "}
                          {pa.patientSummary?.bloodGroup || "Unknown"}
                        </strong>
                      </div>
                      <div>
                        <small>Vitals</small>
                        <strong>
                          HR {pa.patientSummary?.vitals?.heartRate ?? "—"} · SpO2{" "}
                          {pa.patientSummary?.vitals?.spo2 ?? "—"}% · BP{" "}
                          {pa.patientSummary?.vitals?.bloodPressure ?? "—"}
                        </strong>
                      </div>
                    </div>

                    {pa.patientSummary?.chiefComplaint && (
                      <p className="gh-complaint">
                        {pa.patientSummary.chiefComplaint}
                      </p>
                    )}

                    <div className="gh-badge-row">
                      {(pa.requiredResources?.capabilities || []).map((c) => (
                        <span key={c} className="gh-chip-static">{c}</span>
                      ))}
                      {(pa.requiredResources?.specialists || []).map((s) => (
                        <span key={s} className="gh-chip-static spec">{s}</span>
                      ))}
                    </div>

                    {pa.assignedBay && (
                      <p className="gh-muted">
                        Assigned bay: <b>{pa.assignedBay}</b>
                      </p>
                    )}
                    {pa.rejectionReason && (
                      <p className="gh-rej-note">
                        Rejection reason: {pa.rejectionReason}
                      </p>
                    )}

                    {canRespond && (
                      <div className="gh-pa-actions">
                        {canAck && (
                          <div className="gh-pa-row">
                            <input
                              placeholder="Assigned Bay (e.g. Trauma Bay 2)"
                              value={bayByAlert[pa.preAlertId] || ""}
                              onChange={(e) =>
                                setBayByAlert((prev) => ({
                                  ...prev,
                                  [pa.preAlertId]: e.target.value,
                                }))
                              }
                            />
                            <button
                              type="button"
                              className="gh-btn gh-btn-success"
                              disabled={Boolean(busy)}
                              onClick={() => handleAcknowledge(incidentId, pa.preAlertId)}
                            >
                              <CheckCircle2 size={14} /> Acknowledge
                            </button>
                          </div>
                        )}

                        <div className="gh-pa-row">
                          <input
                            placeholder="Rejection reason (required)"
                            value={rejectReasonByAlert[pa.preAlertId] || ""}
                            onChange={(e) =>
                              setRejectReasonByAlert((prev) => ({
                                ...prev,
                                [pa.preAlertId]: e.target.value,
                              }))
                            }
                          />
                          <button
                            type="button"
                            className="gh-btn gh-btn-danger"
                            disabled={Boolean(busy)}
                            onClick={() => handleReject(incidentId, pa.preAlertId)}
                          >
                            <XCircle size={14} /> Reject
                          </button>
                        </div>

                        <label className="gh-checkbox">
                          <input
                            type="checkbox"
                            checked={autoRerouteByAlert[pa.preAlertId] ?? true}
                            onChange={(e) =>
                              setAutoRerouteByAlert((prev) => ({
                                ...prev,
                                [pa.preAlertId]: e.target.checked,
                              }))
                            }
                          />
                          Auto-reroute ambulance to next eligible hospital on reject
                        </label>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Right: Capacity Management */}
        <section className="gh-card">
          <div className="gh-card-header">
            <h2>Capacity Management</h2>
            <span className="gh-muted">
              Source: {hospital.lastUpdateSource || "seed"}
            </span>
          </div>

          <CapacityEditor
            key={`${hospital.code}-${hospital.lastUpdated || "init"}`}
            hospital={hospital}
            onSaved={refreshHospitals}
            onError={setError}
          />
        </section>
      </div>
    </div>
  );
}
