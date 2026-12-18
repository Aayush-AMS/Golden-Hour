import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

const MUMBAI_CENTER = [19.04, 72.85];

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function toLatLng(input) {
  if (!input) return null;
  if (input.type === "Point" && Array.isArray(input.coordinates)) {
    return [input.coordinates[1], input.coordinates[0]];
  }
  if (Array.isArray(input) && input.length === 2) {
    return [input[1], input[0]];
  }
  if (typeof input.lat === "number" && typeof input.lng === "number") {
    return [input.lat, input.lng];
  }
  return null;
}

function getStatusColor(status) {
  switch (status) {
    case "accepting":
      return "#059669";
    case "busy":
      return "#D97706";
    case "diverting":
    case "closed":
      return "#DC2626";
    default:
      return "#64748B";
  }
}

export default function MumbaiMap({
  hospitals = [],
  ambulanceCoords = null,
  recommended = [],
  assignedHospitalCode = null,
  route = null,
  selectableOrigin = false,
  onSelectOrigin = null,
  onSelectHospital = null,
  height = "430px",
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layerGroupRef = useRef(null);
  const routeLayerRef = useRef(null);
  const clickHandlerRef = useRef(onSelectOrigin);

  useEffect(() => {
    clickHandlerRef.current = onSelectOrigin;
  }, [onSelectOrigin]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: MUMBAI_CENTER,
      zoom: 12,
      zoomControl: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    routeLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    map.on("click", (e) => {
      if (clickHandlerRef.current) {
        clickHandlerRef.current({
          lat: Number(e.latlng.lat.toFixed(5)),
          lng: Number(e.latlng.lng.toFixed(5)),
        });
      }
    });

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
      routeLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getContainer().style.cursor = selectableOrigin ? "crosshair" : "grab";
  }, [selectableOrigin]);

  useEffect(() => {
    const layer = layerGroupRef.current;
    if (!layer) return;
    layer.clearLayers();

    const rankByCode = new Map();
    recommended.forEach((m) => {
      if (m?.hospital?.code) rankByCode.set(m.hospital.code, m.rank);
    });

    hospitals.forEach((h) => {
      const pos = toLatLng(h.location);
      if (!pos) return;

      const rank = rankByCode.get(h.code);
      const isAssigned = assignedHospitalCode && h.code === assignedHospitalCode;
      const color = getStatusColor(h.status);

      let markerHtml = `<span class="gh-pin" style="background:${color}"></span>`;
      let iconSize = [14, 14];
      if (isAssigned) {
        markerHtml = `<span class="gh-pin-dest">H</span>`;
        iconSize = [30, 30];
      } else if (rank) {
        markerHtml = `<span class="gh-pin-rank">#${rank}</span>`;
        iconSize = [28, 28];
      }

      const icon = L.divIcon({
        className: "gh-div-icon",
        html: markerHtml,
        iconSize,
        iconAnchor: [iconSize[0] / 2, iconSize[1] / 2],
      });

      const icu = h.capacity?.icuBeds;
      const vent = h.capacity?.ventilators;
      const marker = L.marker(pos, { icon }).addTo(layer);

      marker.bindPopup(`
        <div class="gh-popup">
          <strong>${escapeHtml(h.shortName || h.name)}</strong>
          <div class="gh-popup-meta">${escapeHtml(h.area)} · ${escapeHtml(h.code)}</div>
          <div class="gh-popup-row">Status: <b>${escapeHtml(h.status)}</b></div>
          <div class="gh-popup-row">ICU: <b>${escapeHtml(icu?.available ?? "?")}/${escapeHtml(icu?.total ?? "?")}</b> · Vent: <b>${escapeHtml(vent?.available ?? "?")}/${escapeHtml(vent?.total ?? "?")}</b></div>
          <div class="gh-popup-sim">SIMULATED capacity data</div>
        </div>
      `);

      if (onSelectHospital) {
        marker.on("click", () => onSelectHospital(h));
      }
    });

    const ambPos = toLatLng(ambulanceCoords);
    if (ambPos) {
      const ambIcon = L.divIcon({
        className: "gh-div-icon",
        html: `<span class="gh-pin-amb" title="Ambulance / Incident">A</span>`,
        iconSize: [32, 32],
        iconAnchor: [16, 16],
      });
      L.marker(ambPos, { icon: ambIcon, zIndexOffset: 1000 })
        .bindPopup(
          `<div class="gh-popup"><strong>Ambulance / Incident</strong><div class="gh-popup-meta">${ambPos[0].toFixed(4)}, ${ambPos[1].toFixed(4)}</div></div>`
        )
        .addTo(layer);
    }
  }, [hospitals, ambulanceCoords, recommended, assignedHospitalCode, onSelectHospital]);

  useEffect(() => {
    const map = mapRef.current;
    const routeLayer = routeLayerRef.current;
    if (!map || !routeLayer) return;
    routeLayer.clearLayers();

    const coords = route?.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) return;

    const latLngs = coords.map(([lng, lat]) => [lat, lng]);
    const isFallback = Boolean(route?.isFallback);

    const polyline = L.polyline(latLngs, {
      color: isFallback ? "#D97706" : "#2563EB",
      weight: isFallback ? 4 : 5,
      opacity: 0.9,
      dashArray: isFallback ? "8 8" : null,
    }).addTo(routeLayer);

    try {
      map.fitBounds(polyline.getBounds(), { padding: [44, 44], maxZoom: 14 });
    } catch {
      // Ignore invalid bounds
    }
  }, [route]);

  return (
    <div className="gh-map-wrapper" style={{ height }}>
      <div ref={containerRef} className="gh-map-canvas" />
      <div className="gh-map-legend">
        <span><i style={{ background: "#059669" }} /> Accepting</span>
        <span><i style={{ background: "#D97706" }} /> Busy</span>
        <span><i style={{ background: "#DC2626" }} /> Diverting/Closed</span>
        <span><i style={{ background: "#2563EB" }} /> Route</span>
      </div>
      {selectableOrigin && (
        <div className="gh-map-hint">Click map to set incident pickup point</div>
      )}
    </div>
  );
}
