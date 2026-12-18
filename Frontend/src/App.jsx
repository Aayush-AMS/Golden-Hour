import { useState } from "react";
import { AlertCircle, RefreshCw } from "lucide-react";
import { GoldenHourProvider } from "./context/GoldenHourContext";
import { useGoldenHour } from "./hooks/useGoldenHour";
import Header from "./components/Header";
import ToastStack from "./components/ToastStack";
import DispatcherDashboard from "./pages/DispatcherDashboard";
import AmbulanceDashboard from "./pages/AmbulanceDashboard";
import HospitalDashboard from "./pages/HospitalDashboard";
import "./App.css";

function GoldenHourShell() {
  const [activeTab, setActiveTab] = useState("dispatcher");
  const {
    health,
    socketStatus,
    isOnline,
    staleHospitalCount,
    loading,
    error,
    toasts,
    dismissToast,
    refreshAll,
  } = useGoldenHour();

  const showReconnectBanner =
    !loading && (!isOnline || socketStatus === "disconnected" || socketStatus === "reconnecting");

  return (
    <div className="gh-app">
      <Header
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        socketStatus={socketStatus}
        health={health}
        staleHospitalCount={staleHospitalCount}
        onRefresh={refreshAll}
      />

      <main className="gh-main">
        {showReconnectBanner && (
          <div className="gh-alert gh-alert-warn" style={{ marginBottom: "14px" }}>
            <AlertCircle size={16} />
            <span>
              {!isOnline
                ? "You are offline. Reconnecting automatically when network returns — Ambulance Crew shows cached last-known destination."
                : "Real-time Socket.IO connection interrupted. Reconnecting automatically and re-syncing on recovery..."}
            </span>
          </div>
        )}

        {error && (
          <div className="gh-banner-error">
            <div>
              <AlertCircle size={16} />
              <span>
                Backend connection issue: {error} (Ensure server is running on port 5000.)
              </span>
            </div>
            <button type="button" className="gh-btn gh-btn-secondary" onClick={refreshAll}>
              <RefreshCw size={14} /> Retry
            </button>
          </div>
        )}

        {loading ? (
          <div className="gh-card gh-empty-hero">
            <h2>Connecting to Golden Hour Backend...</h2>
            <p className="gh-muted">Loading Mumbai hospitals, clinical profiles, and live Socket.IO feed.</p>
          </div>
        ) : (
          <>
            {activeTab === "dispatcher" && (
              <DispatcherDashboard onNavigate={setActiveTab} />
            )}
            {activeTab === "ambulance" && <AmbulanceDashboard />}
            {activeTab === "hospital" && <HospitalDashboard />}
          </>
        )}
      </main>

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

export default function App() {
  return (
    <GoldenHourProvider>
      <GoldenHourShell />
    </GoldenHourProvider>
  );
}
