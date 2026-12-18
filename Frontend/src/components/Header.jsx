import {
  Activity,
  AlertTriangle,
  Ambulance,
  Building2,
  RadioTower,
  RefreshCw,
} from "lucide-react";

const TABS = [
  { id: "dispatcher", label: "Dispatcher", icon: RadioTower },
  { id: "ambulance", label: "Ambulance Crew", icon: Ambulance },
  { id: "hospital", label: "Hospital ER", icon: Building2 },
];

export default function Header({
  activeTab,
  onChangeTab,
  socketStatus,
  health,
  staleHospitalCount = 0,
  onRefresh,
}) {
  const liveOk = socketStatus === "connected";
  const dbOk = health?.database?.state === "connected";

  return (
    <header className="gh-header">
      <div className="gh-header-inner">
        <div className="gh-brand">
          <div className="gh-logo">
            <Activity size={20} />
          </div>
          <div>
            <h1>Golden Hour</h1>
            <p>Mumbai Ambulance Routing &amp; Pre-Alert</p>
          </div>
        </div>

        <nav className="gh-tabs" aria-label="Dashboard role switcher">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              className={`gh-tab ${activeTab === id ? "active" : ""}`}
              onClick={() => onChangeTab(id)}
            >
              <Icon size={16} />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div className="gh-header-status">
          <span className={`gh-pill ${liveOk ? "ok" : "warn"}`}>
            <i /> Socket: {liveOk ? "Live" : socketStatus}
          </span>
          <span className={`gh-pill ${dbOk ? "ok" : "warn"}`}>
            <i /> DB: {dbOk ? "Connected" : health?.status || "Offline"}
          </span>
          {staleHospitalCount > 0 && (
            <span className="gh-pill warn" title={`${staleHospitalCount} hospital(s) have stale readiness data`}>
              <i /> {staleHospitalCount} Stale
            </span>
          )}
          <button
            type="button"
            className="gh-icon-btn"
            onClick={onRefresh}
            title="Refresh all data"
          >
            <RefreshCw size={15} />
          </button>
        </div>
      </div>

      <div className="gh-disclaimer-bar">
        <AlertTriangle size={13} />
        <span>
          <strong>Prototype Notice:</strong> Hospital capacity, specialists, blood stock, and traffic congestion multipliers are{" "}
          <strong>SIMULATED</strong>. OSRM provides road routing only and does <strong>not</strong> supply live traffic.
        </span>
      </div>
    </header>
  );
}
