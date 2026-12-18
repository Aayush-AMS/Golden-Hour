import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Play,
  RotateCcw,
} from "lucide-react";
import { SimulatedBadge } from "./StatusBadges";

export default function DemoControlPanel({
  demoState,
  liveLocation,
  busy,
  onStart,
  onReset,
}) {
  const status = demoState?.status || "idle";
  const isRunning = status === "running";
  const steps = demoState?.steps || [];
  const completedCount = steps.filter((s) => s.status === "done").length;

  return (
    <section className="gh-card gh-demo-panel">
      <div className="gh-demo-head">
        <div>
          <div className="gh-demo-title-row">
            <h2>Controlled Demo Simulation</h2>
            <SimulatedBadge label="SIMULATED DEMO" />
            <span className={`gh-badge ${isRunning ? "gh-badge-info" : status === "completed" ? "gh-badge-success" : status === "error" ? "gh-badge-danger" : "gh-badge-neutral"}`}>
              {status} ({completedCount}/{steps.length || 8})
            </span>
          </div>
          <p className="gh-muted">
            Scenario: <b>Ghatkopar East, Mumbai</b> (19.0860, 72.9080) ·{" "}
            <b>Cardiac Emergency</b> · Ambulance <b>AMB-DEMO-001</b> (SIMULATED) — executes full register → rank → route → pre-alert → ack → GPS move → reject &amp; reroute flow.
          </p>
        </div>

        <div className="gh-demo-btns">
          <button
            type="button"
            className="gh-btn gh-btn-primary"
            disabled={busy || isRunning}
            onClick={onStart}
          >
            {isRunning ? (
              <>
                <Loader2 size={15} className="gh-spin" /> Running Demo...
              </>
            ) : (
              <>
                <Play size={15} /> {status === "completed" ? "Replay Demo" : "Start Demo"}
              </>
            )}
          </button>
          <button
            type="button"
            className="gh-btn gh-btn-secondary"
            disabled={busy}
            onClick={onReset}
          >
            <RotateCcw size={14} /> Reset Demo
          </button>
        </div>
      </div>

      {liveLocation && (isRunning || status === "completed") && (
        <div className="gh-demo-telemetry">
          <span>
            <b>SIMULATED GPS:</b> {liveLocation.lat.toFixed(4)}, {liveLocation.lng.toFixed(4)}
          </span>
          <span>
            <b>Target:</b> {liveLocation.destinationName || liveLocation.destinationCode}
            {liveLocation.phase === "en_route_rerouted" ? " (REROUTED)" : ""}
          </span>
          <span>
            <b>Remaining:</b> {liveLocation.remainingDistanceKm} km · ETA {liveLocation.remainingEtaMinutes} min
          </span>
          <div className="gh-demo-progress">
            <div style={{ width: `${liveLocation.progressPct ?? 0}%` }} />
          </div>
        </div>
      )}

      {demoState?.error && (
        <div className="gh-alert gh-alert-danger">
          <AlertCircle size={15} /> Demo error: {demoState.error}
        </div>
      )}

      {steps.length > 0 && (
        <div className="gh-demo-steps">
          {steps.map((step) => (
            <div key={step.key} className={`gh-demo-step st-${step.status}`}>
              <div className="gh-demo-step-head">
                <span className="gh-demo-step-icon">
                  {step.status === "done" ? (
                    <CheckCircle2 size={14} />
                  ) : step.status === "active" ? (
                    <Loader2 size={14} className="gh-spin" />
                  ) : step.status === "error" ? (
                    <AlertCircle size={14} />
                  ) : (
                    <span>{step.index}</span>
                  )}
                </span>
                <strong>{step.label}</strong>
              </div>
              {step.detail && <p>{step.detail}</p>}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
