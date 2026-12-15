import L from "leaflet";
import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { CircleMarker, GeoJSON, MapContainer, TileLayer, Tooltip, useMap } from "react-leaflet";
import type { BuildingFeature, BuildingProps, Scored, SeniorCenter } from "../types";

// 우선순위가 높을수록 따뜻하고 진한 색. 3순위(재확인군)는 배경처럼 물러나는 회청색.
export const TIER_COLOR = { 1: "#d9480f", 2: "#f2a20c", 3: "#7b8aa3" } as const;

function featureColor(p: BuildingProps, s?: Scored): string {
  if (p.exclude_reason) return "#94a3b8";
  return TIER_COLOR[s?.candidate_tier ?? 3];
}

function featureLabel(p: BuildingProps, s?: Scored): string {
  const roof = { flat: "평지붕", pitched: "경사지붕", metal: "금속·판넬", unknown: "지붕 정보 없음", unreadable: "판독 불가" };
  return `${s?.candidate_tier ?? "–"}순위 후보 · 대장 기반 지붕 추정: ${roof[p.roof_type ?? "unknown"]}`;
}

function FitBounds({ features }: { features: BuildingFeature[] }) {
  const map = useMap();
  useEffect(() => {
    if (!features.length) return;
    const b = L.geoJSON({ type: "FeatureCollection", features } as never).getBounds();
    if (b.isValid()) map.fitBounds(b, { padding: [24, 24] });
  }, [features, map]);
  return null;
}

function useZoom() {
  const map = useMap();
  const [z, setZ] = useState(map.getZoom());
  useEffect(() => {
    const h = () => setZ(map.getZoom());
    map.on("zoomend", h);
    return () => { map.off("zoomend", h); };
  }, [map]);
  return z;
}

const POLYGON_MIN_ZOOM = 16;

function ShowAtZoom({ minZoom, children }: { minZoom: number; children: ReactNode }) {
  return useZoom() >= minZoom ? <>{children}</> : null;
}

/** 낮은 줌에서는 건물 폴리곤이 점보다 작아 보이지 않으므로 중심점 원으로 대신 그린다. */
function BuildingDots({ features, scored, topIds, selectedId, onSelect }: Omit<Props, "seniors" | "showSeniors">) {
  const zoom = useZoom();
  const centers = useMemo(
    () => features.map((f) => ({ p: f.properties, c: L.geoJSON(f as never).getBounds().getCenter() })), [features]);
  const ordered = useMemo(() => [...centers].sort((a, b) =>
    (scored.get(b.p.bld_id)?.candidate_tier ?? 3) - (scored.get(a.p.bld_id)?.candidate_tier ?? 3)), [centers, scored]);
  if (zoom >= POLYGON_MIN_ZOOM) return null;
  return (
    <>
      {ordered.map(({ p, c }) => {
        const s = scored.get(p.bld_id);
        const top = topIds.has(p.bld_id);
        const sel = p.bld_id === selectedId;
        const low = (s?.candidate_tier ?? 3) === 3 || !!p.exclude_reason;
        const color = featureColor(p, s);
        return (
          <CircleMarker key={p.bld_id} center={c} radius={sel ? 10 : top ? 7 : low ? 3.5 : 5}
            pathOptions={{ color: sel ? "#111827" : "#ffffff", weight: sel ? 3 : top ? 2 : low ? 0.5 : 1,
              fillColor: color, fillOpacity: low && !sel ? 0.7 : 0.95, dashArray: s?.missing.length ? "2 2" : undefined }}
            eventHandlers={{ click: () => onSelect(p.bld_id) }}>
            <Tooltip>#{s?.candidate_rank ?? "-"} {p.bld_id} · {featureLabel(p, s)}</Tooltip>
          </CircleMarker>
        );
      })}
    </>
  );
}

function FlyTo({ feature }: { feature?: BuildingFeature }) {
  const map = useMap();
  useEffect(() => {
    if (!feature) return;
    const c = L.geoJSON(feature as never).getBounds().getCenter();
    map.flyTo(c, Math.max(map.getZoom(), 17), { duration: 0.6 });
  }, [feature, map]);
  return null;
}

function FlyToPoint({ point }: { point: SeniorCenter | null }) {
  const map = useMap();
  useEffect(() => {
    if (point) map.flyTo([point.lat, point.lon], 17, { duration: 0.8 });
  }, [point, map]);
  return null;
}

interface Props {
  features: BuildingFeature[];
  scored: Map<string, Scored>;
  topIds: Set<string>;
  seniors: SeniorCenter[];
  showSeniors: boolean;
  selectedId: string | null;
  onSelect: (id: string) => void;
  focusSenior?: SeniorCenter | null;
}

export function MapView({ features, scored, topIds, seniors, showSeniors, selectedId, onSelect, focusSenior = null }: Props) {
  const [basemap, setBasemap] = useState<"imagery" | "street">("imagery");
  const selected = useMemo(() => features.find((f) => f.properties.bld_id === selectedId), [features, selectedId]);
  const displayed = features;
  // GeoJSON 레이어는 data 가 바뀌어도 스타일이 갱신되지 않으므로 key 로 다시 그린다.
  const styleKey = useMemo(() => displayed.map((f) => f.properties.bld_id).join(",") + selectedId + basemap,
    [displayed, selectedId, basemap]);

  return (
    <>
    <MapContainer center={[35.089, 129.049]} zoom={15} className="map" preferCanvas>
      {basemap === "imagery" ? (
        <TileLayer
          key="imagery"
          attribution='Source: <a href="https://www.esri.com/">Esri</a>, Vantor, Earthstar Geographics, and the GIS User Community'
          url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
          maxNativeZoom={19}
          maxZoom={22}
        />
      ) : (
        <TileLayer
          key="street"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxNativeZoom={19}
          maxZoom={22}
        />
      )}
      {!focusSenior && <FitBounds features={features} />}
      <FlyToPoint point={focusSenior} />
      <FlyTo feature={selected} />
      <ShowAtZoom minZoom={POLYGON_MIN_ZOOM}><GeoJSON
        key={styleKey}
        data={{ type: "FeatureCollection", features: displayed } as never}
        style={(f) => {
          const p = (f as unknown as BuildingFeature).properties;
          const s = scored.get(p.bld_id);
          const excluded = !!p.exclude_reason;
          const top = topIds.has(p.bld_id);
          const sel = p.bld_id === selectedId;
          return {
            color: featureColor(p, s),
            weight: sel ? 6 : top ? 4 : 3,
            opacity: 1,
            fillOpacity: excluded ? 0.2 : sel ? 0.5 : top ? 0.38 : 0.28,
            fillColor: featureColor(p, s),
            dashArray: s && s.missing.length ? "4 3" : undefined,
          };
        }}
        onEachFeature={(f, layer) => {
          const p = (f as unknown as BuildingFeature).properties;
          const s = scored.get(p.bld_id);
          const label = p.exclude_reason
            ? `${p.bld_id} · 제외: ${p.exclude_reason}`
            : `#${s?.candidate_rank ?? "-"} ${p.bld_id} · ${featureLabel(p, s)}`;
          layer.bindTooltip(label, { sticky: true });
          layer.on("click", () => onSelect(p.bld_id));
        }}
      /></ShowAtZoom>
      <BuildingDots features={displayed} scored={scored} topIds={topIds} selectedId={selectedId} onSelect={onSelect} />
      {showSeniors &&
        seniors.map((s, i) => (
          <CircleMarker key={s.facility_key ?? i} center={[s.lat, s.lon]}
            radius={focusSenior?.facility_key === s.facility_key ? 9 : 6}
            pathOptions={{ color: "#ffffff", fillColor: "#7048e8", fillOpacity: 1, weight: 2 }}>
            <Tooltip permanent={focusSenior?.facility_key === s.facility_key} direction="top" offset={[0, -6]}>
              <b>{s.name ?? "(이름 없음)"}</b>
              <br />
              {s.address}
              {s.phone && <><br />{s.phone}</>}
            </Tooltip>
          </CircleMarker>
        ))}
    </MapContainer>
    <div className="basemap-switch" role="group" aria-label="지도 배경 선택">
      <button type="button" className={basemap === "imagery" ? "on" : ""}
        aria-pressed={basemap === "imagery"} onClick={() => setBasemap("imagery")}>항공·위성사진</button>
      <button type="button" className={basemap === "street" ? "on" : ""}
        aria-pressed={basemap === "street"} onClick={() => setBasemap("street")}>일반지도</button>
    </div>
    <div className="legend">
      <span className="legend-label">후보 검토 순위</span>
      <span><i style={{ background: TIER_COLOR[1] }} />1순위 · 먼저 현장 검토</span>
      <span><i style={{ background: TIER_COLOR[2] }} />2순위</span>
      <span><i style={{ background: TIER_COLOR[3] }} />3순위 · 재확인</span>
      <span><i className="dash" />점수 결측</span>
      {seniors.length > 0 && <span><i style={{ background: "#7048e8", borderRadius: 8 }} />경로당</span>}
    </div>
    </>
  );
}
