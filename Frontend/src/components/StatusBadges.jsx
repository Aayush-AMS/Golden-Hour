import { AlertTriangle, CheckCircle2, Clock, Radio } from "lucide-react";
import { useNow } from "../hooks/useNow";

export function SimulatedBadge({ label = "SIMULATED" }) {
  return (
    <span
      className="gh-badge gh-badge-sim"
      title="Simulated data for Singularity 2.0 prototype demo only"
    >
      <AlertTriangle size={12} /> {label}
    </span>
  );
}

export function FreshnessBadge({
  isStale,
  staleAgeSeconds,
  lastUpdated,
  staleThresholdMinutes = 5,
}) {
  const nowMs = useNow(15000);

  if (!lastUpdated) {
    return (
      <span className="gh-badge gh-badge-stale">
        <Clock size={12} /> Unknown
      </span>
    );
  }

  const parsedMs = new Date(lastUpdated).getTime();
  const hasValidDate = Number.isFinite(parsedMs);
  const liveAgeSeconds = hasValidDate
    ? Math.max(0, Math.floor((nowMs - parsedMs) / 1000))
    : typeof staleAgeSeconds === "number"
      ? staleAgeSeconds
      : null;

  const liveStale =
    liveAgeSeconds !== null
      ? liveAgeSeconds > staleThresholdMinutes * 60
      : Boolean(isStale);

  const ageLabel =
    liveAgeSeconds !== null
      ? liveAgeSeconds >= 60
        ? `${Math.floor(liveAgeSeconds / 60)}m ago`
        : `${liveAgeSeconds}s ago`
      : "";

  if (liveStale) {
    return (
      <span
        className="gh-badge gh-badge-stale"
        title={`Data older than ${staleThresholdMinutes} min threshold`}
      >
        <Clock size={12} /> STALE {ageLabel ? `· ${ageLabel}` : ""}
      </span>
    );
  }
  return (
    <span className="gh-badge gh-badge-fresh">
      <CheckCircle2 size={12} /> FRESH {ageLabel ? `· ${ageLabel}` : ""}
    </span>
  );
}

export function StatusBadge({ status }) {
  const normalized = String(status || "unknown").toLowerCase();
  const display = normalized.replace(/_/g, " ");
  let cls = "gh-badge-neutral";
  if (
    ["accepting", "acknowledged", "handover_complete", "completed"].includes(
      normalized
    )
  ) {
    cls = "gh-badge-success";
  } else if (
    ["busy", "sent", "dispatched", "rerouted", "arrived"].includes(normalized)
  ) {
    cls = "gh-badge-info";
  } else if (
    [
      "diverting",
      "closed",
      "rejected",
      "reroute_required",
      "cancelled",
    ].includes(normalized)
  ) {
    cls = "gh-badge-danger";
  }
  return <span className={`gh-badge ${cls}`}>{display}</span>;
}

export function ConfidenceBadge({ level }) {
  const normalized = String(level || "low").toLowerCase();
  const cls =
    normalized === "high"
      ? "gh-badge-success"
      : normalized === "medium"
        ? "gh-badge-sim"
        : "gh-badge-danger";
  return (
    <span className={`gh-badge ${cls}`}>
      <Radio size={11} /> {normalized} conf.
    </span>
  );
}

export function ScoreBar({ label, score, weight }) {
  const pct = Math.max(0, Math.min(100, Number(score) || 0));
  return (
    <div className="gh-score-row">
      <div className="gh-score-label">
        <span>{label}</span>
        <span>
          <strong>{pct}</strong>
          <small> /100 (w:{weight})</small>
        </span>
      </div>
      <div className="gh-score-track">
        <div
          className="gh-score-fill"
          style={{
            width: `${pct}%`,
            background:
              pct >= 80 ? "#059669" : pct >= 55 ? "#2563EB" : "#D97706",
          }}
        />
      </div>
    </div>
  );
}
