import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../services/api";
import { getSocket } from "../services/socket";
import { GoldenHourContext } from "./contextDef";

export function GoldenHourProvider({ children }) {
  const [hospitals, setHospitals] = useState([]);
  const [emergencies, setEmergencies] = useState([]);
  const [profiles, setProfiles] = useState({});
  const [health, setHealth] = useState({ status: "checking", database: null });
  const [socketStatus, setSocketStatus] = useState(() =>
    getSocket().connected ? "connected" : "connecting"
  );
  const [selectedIncidentId, setSelectedIncidentId] = useState("");
  const [selectedHospitalCode, setSelectedHospitalCode] = useState("MUM-KEM-012");
  const [lastCapacitySync, setLastCapacitySync] = useState(null);
  const [lastSyncAt, setLastSyncAt] = useState(null);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [toasts, setToasts] = useState([]);
  const toastIdRef = useRef(0);
  const hadConnectedRef = useRef(false);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (title, message, tone = "info") => {
      toastIdRef.current += 1;
      const id = toastIdRef.current;
      setToasts((prev) => [{ id, title, message, tone }, ...prev].slice(0, 4));
      window.setTimeout(() => {
        dismissToast(id);
      }, 5000);
    },
    [dismissToast]
  );

  const refreshHospitals = useCallback(async () => {
    const res = await api.getHospitals();
    setHospitals(res.data || []);
    return res.data || [];
  }, []);

  const refreshEmergencies = useCallback(async () => {
    const res = await api.listEmergencies();
    const list = res.data || [];
    setEmergencies(list);
    setSelectedIncidentId((prev) => {
      if (prev && list.some((e) => e.incidentId === prev)) return prev;
      return list[0]?.incidentId || "";
    });
    return list;
  }, []);

  const refreshAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [healthRes, hospRes, profRes, emRes] = await Promise.all([
        api.getHealth(),
        api.getHospitals(),
        api.getMatchingProfiles(),
        api.listEmergencies(),
      ]);
      setHealth({
        status: healthRes.status,
        database: healthRes.database,
      });
      setHospitals(hospRes.data || []);
      setProfiles(profRes.profiles || {});
      const emList = emRes.data || [];
      setEmergencies(emList);
      setLastSyncAt(new Date().toISOString());
      setSelectedIncidentId((prev) => {
        if (prev && emList.some((e) => e.incidentId === prev)) return prev;
        return emList[0]?.incidentId || "";
      });
      setSelectedHospitalCode((prev) => {
        if (prev && (hospRes.data || []).some((h) => h.code === prev)) return prev;
        return hospRes.data?.[0]?.code || "MUM-KEM-012";
      });
    } catch (err) {
      setError(err.message || "Failed to connect to Golden Hour backend.");
      setHealth({ status: "offline", database: null });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [healthRes, hospRes, profRes, emRes] = await Promise.all([
          api.getHealth(),
          api.getHospitals(),
          api.getMatchingProfiles(),
          api.listEmergencies(),
        ]);
        if (!active) return;
        setHealth({
          status: healthRes.status,
          database: healthRes.database,
        });
        setHospitals(hospRes.data || []);
        setProfiles(profRes.profiles || {});
        const emList = emRes.data || [];
        setEmergencies(emList);
        setLastSyncAt(new Date().toISOString());
        setSelectedIncidentId((prev) => {
          if (prev && emList.some((e) => e.incidentId === prev)) return prev;
          return emList[0]?.incidentId || "";
        });
        setSelectedHospitalCode((prev) => {
          if (prev && (hospRes.data || []).some((h) => h.code === prev)) return prev;
          return hospRes.data?.[0]?.code || "MUM-KEM-012";
        });
      } catch (err) {
        if (!active) return;
        setError(err.message || "Failed to connect to Golden Hour backend.");
        setHealth({ status: "offline", database: null });
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const socket = getSocket();

    const syncAfterReconnect = async () => {
      try {
        const [healthRes] = await Promise.all([
          api.getHealth(),
          refreshHospitals(),
          refreshEmergencies(),
        ]);
        setHealth({ status: healthRes.status, database: healthRes.database });
        setError(null);
        setLastSyncAt(new Date().toISOString());
      } catch {
        // Keep last-known state intact; next reconnect will retry
      }
    };

    const onConnect = () => {
      setSocketStatus("connected");
      if (hadConnectedRef.current) {
        pushToast(
          "Connection Restored",
          "Reconnected to Golden Hour server — syncing latest hospital and incident data.",
          "success"
        );
        syncAfterReconnect();
      }
      hadConnectedRef.current = true;
    };
    const onDisconnect = () => setSocketStatus("disconnected");
    const onConnectError = () => setSocketStatus("reconnecting");
    const onReconnectAttempt = () => setSocketStatus("reconnecting");

    const onOnline = () => {
      setIsOnline(true);
      if (!socket.connected) socket.connect();
      syncAfterReconnect();
    };
    const onOffline = () => {
      setIsOnline(false);
      pushToast(
        "Offline Mode",
        "Network lost. Ambulance Crew view will display cached last-known destination.",
        "danger"
      );
    };

    const onCapacityUpdate = (payload) => {
      const updated = payload?.hospitals || [];
      if (updated.length === 0) return;
      setHospitals((prev) => {
        const byCode = new Map(prev.map((h) => [h.code, h]));
        for (const item of updated) {
          byCode.set(item.code, item);
        }
        return Array.from(byCode.values()).sort((a, b) =>
          String(a.code).localeCompare(String(b.code))
        );
      });
      setLastCapacitySync({
        at: payload.updatedAt || new Date().toISOString(),
        source: payload.source,
        simulated: payload.simulated,
        count: updated.length,
      });
      if (payload.source === "manual") {
        pushToast(
          "Hospital Capacity Updated",
          `${updated[0].shortName || updated[0].code} updated (${payload.simulated ? "SIMULATED" : "Manual"})`,
          "info"
        );
      }
    };

    const onEmergencyStatus = async (summary) => {
      try {
        await refreshEmergencies();
      } catch {
        // Ignore transient sync error; next refresh recovers
      }
      if (summary?.incidentId && summary?.status) {
        const label = summary.status.replace(/_/g, " ");
        const tone =
          summary.status === "acknowledged"
            ? "success"
            : summary.status === "reroute_required"
              ? "danger"
              : "info";
        pushToast(
          `Incident ${summary.incidentId}`,
          `Status: ${label}${summary.assignedHospitalName ? ` · ${summary.assignedHospitalName}` : ""}`,
          tone
        );
      }
    };

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("connect_error", onConnectError);
    socket.io.on("reconnect_attempt", onReconnectAttempt);
    socket.on("capacity:update", onCapacityUpdate);
    socket.on("emergency:status", onEmergencyStatus);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("connect_error", onConnectError);
      socket.io.off("reconnect_attempt", onReconnectAttempt);
      socket.off("capacity:update", onCapacityUpdate);
      socket.off("emergency:status", onEmergencyStatus);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [pushToast, refreshEmergencies, refreshHospitals]);

  const staleHospitalCount = hospitals.filter((h) => h.isStale).length;

  const value = {
    hospitals,
    emergencies,
    profiles,
    health,
    socketStatus,
    isOnline,
    lastSyncAt,
    staleHospitalCount,
    selectedIncidentId,
    setSelectedIncidentId,
    selectedHospitalCode,
    setSelectedHospitalCode,
    lastCapacitySync,
    loading,
    error,
    toasts,
    dismissToast,
    pushToast,
    refreshAll,
    refreshHospitals,
    refreshEmergencies,
  };

  return (
    <GoldenHourContext.Provider value={value}>
      {children}
    </GoldenHourContext.Provider>
  );
}
