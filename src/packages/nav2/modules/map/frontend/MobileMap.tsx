import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { TelemetrySnapshot } from "../../telemetry/service/impl/TelemetryService";
import type { NavigationState } from "../../navigation/service/impl/NavigationService";

type Route = Pick<NavigationState, "waypoints" | "patrolMissionProfile" | "loopRoute">;

export function MobileMap({ center, zoom, pose, route, compact }: {
  center: L.LatLngTuple;
  zoom: number;
  pose: TelemetrySnapshot["robotPose"];
  route?: Route;
  compact: boolean;
}): JSX.Element {
  const element = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const routeLayer = useRef<L.LayerGroup | null>(null);
  const position = useRef<L.CircleMarker | null>(null);
  const routeKey = useRef("");
  const followedFirstFix = useRef(false);

  useEffect(() => {
    const instance = L.map(element.current!, {
      zoomControl: false, dragging: !compact, touchZoom: !compact,
      scrollWheelZoom: !compact, doubleClickZoom: !compact, keyboard: !compact,
      attributionControl: true, maxZoom: 22
    }).setView(center, zoom);
    if (!compact) L.control.zoom({ position: "bottomright" }).addTo(instance);
    L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
      maxZoom: 22, maxNativeZoom: 19, attribution: "Tiles © Esri"
    }).addTo(instance);
    map.current = instance;
    routeLayer.current = L.layerGroup().addTo(instance);
    followedFirstFix.current = false;
    routeKey.current = "";
    const resize = new ResizeObserver(() => instance.invalidateSize({ pan: false }));
    resize.observe(element.current!);
    return () => {
      resize.disconnect();
      instance.remove();
      map.current = routeLayer.current = position.current = null;
    };
  }, [center, compact, zoom]);

  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    if (!pose) {
      position.current?.remove();
      position.current = null;
      return;
    }
    const point: L.LatLngTuple = [pose.lat, pose.lon];
    if (!position.current) {
      position.current = L.circleMarker(point, {
        radius: compact ? 5 : 7, color: "#fff", weight: 2, fillColor: "#1677ff", fillOpacity: 1
      }).addTo(instance);
    }
    position.current.setLatLng(point).bringToFront();
    if (compact || (!route?.waypoints.length && !followedFirstFix.current)) {
      instance.panTo(point, { animate: false });
      followedFirstFix.current = true;
    }
  }, [center, compact, pose, route?.waypoints.length, zoom]);

  const waypoints = route?.waypoints;
  const patrol = route?.patrolMissionProfile;
  const loop = route?.loopRoute;
  useEffect(() => {
    const layer = routeLayer.current;
    if (!layer) return;
    if (!waypoints || compact) return;
    const segments = patrol?.loopWaypoints.length
      ? [
          { points: patrol.loopWaypoints, closed: true, color: "#5dffc7" },
          { points: patrol.departWaypoints, closed: false, color: "#ffe398" },
          { points: patrol.returnWaypoints, closed: false, color: "#9ddfff" }
        ]
      : [{ points: waypoints, closed: loop, color: "#5dffc7" }];
    const key = JSON.stringify([
      segments.map(({ points, closed, color }) => [points.map(point => [point.x, point.y]), closed, color]),
      waypoints.map(point => [point.x, point.y, point.role])
    ]);
    if (routeKey.current === key) return;
    routeKey.current = key;
    layer.clearLayers();
    const bounds = L.latLngBounds([]);
    for (const { points, closed, color } of segments) {
      const path: L.LatLngTuple[] = points.map(point => [point.x, point.y]);
      for (const point of path) bounds.extend(point);
      if (path.length > 1) {
        L.polyline(closed ? [...path, path[0]] : path, { color, weight: 4, interactive: false }).addTo(layer);
      }
    }
    for (const point of waypoints) {
      const marker = L.circleMarker([point.x, point.y], {
        radius: point.role === "home" ? 6 : 3, color: "#fff", fillColor: "#11745e", fillOpacity: 1
      }).addTo(layer);
      if (point.role === "home") marker.bindTooltip("HOME", { permanent: true });
      bounds.extend([point.x, point.y]);
    }
    if (bounds.isValid()) map.current?.fitBounds(bounds, { padding: [24, 24], maxZoom: 19 });
  }, [center, compact, loop, patrol, waypoints, zoom]);

  return <div className="mobile-map" ref={element} aria-label={compact ? "Mapa de posición" : "Mapa de ruta"} />;
}
