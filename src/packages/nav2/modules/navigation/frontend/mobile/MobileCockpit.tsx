import { useEffect, useMemo, useRef, useState } from "react";
import type { ModuleContext } from "../../../../../../core/types/module";
import { MobileMap } from "../../../map/frontend/MobileMap";
import type { TelemetryService } from "../../../telemetry/service/impl/TelemetryService";
import { CameraStreamSurface, type CameraStreamStatus } from "../../../../shared/CameraStreamSurface";
import { isCameraFeedConfigured, type CameraStreamRuntimeConfig } from "../../../../shared/cameraStreamConfig";
import { useCameraStreamConfig } from "../../../../shared/cameraStreamQuality";
import { getRouteMissionActivityState } from "../../routeMissionActivity";
import type { ConnectionService } from "../../service/impl/ConnectionService";
import type { NavigationService } from "../../service/impl/NavigationService";
import { ControlLockToolbar, NavigationSidebarPanel } from "../index";
import { useRoverAccessContext } from "../RoverAccessDialog";
import { MobileDrive } from "./MobileDrive";
import "./mobile.css";

export function MobileCockpit({ runtime }: { runtime: ModuleContext }): JSX.Element {
  const navigation = runtime.getService<NavigationService>("service.navigation");
  const connection = runtime.getService<ConnectionService>("service.connection");
  const telemetry = runtime.getService<TelemetryService>("service.telemetry");
  const [nav, setNav] = useState(() => navigation.getState());
  const [link, setLink] = useState(() => connection.getState());
  const [snapshot, setSnapshot] = useState(() => telemetry.getSnapshot());
  const [manual, setManual] = useState(true);
  const [cameraMain, setCameraMain] = useState(true);
  const [rearInset, setRearInset] = useState(true);
  const [showConnection, setShowConnection] = useState(false);
  const [frontStatus, setFrontStatus] = useState<CameraStreamStatus>();
  const [rearStatus, setRearStatus] = useState<CameraStreamStatus>();
  const [fullscreen, setFullscreen] = useState(false);
  const [fullscreenError, setFullscreenError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const access = useRoverAccessContext();
  const { config } = useCameraStreamConfig(runtime);
  const settings = runtime.getPackageConfig<Record<string, unknown>>("nav2");
  const center = useMemo<[number, number]>(() => [
    Number(settings.map_default_center_lat ?? -31.4201), Number(settings.map_default_center_lon ?? -64.1888)
  ], [settings.map_default_center_lat, settings.map_default_center_lon]);
  const zoom = Number(settings.map_default_zoom ?? 16);
  const rearConfig: CameraStreamRuntimeConfig = {
    ...config, transport: "webrtc", webrtcUrl: config.reverseWebrtcUrl ?? "", webrtcReceiveAudio: false
  };

  useEffect(() => navigation.subscribe(setNav), [navigation]);
  useEffect(() => connection.subscribe(setLink), [connection]);
  useEffect(() => telemetry.subscribeTelemetry(setSnapshot), [telemetry]);
  useEffect(() => {
    const update = () => setFullscreen(document.fullscreenElement === document.documentElement);
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, []);

  const toggleFullscreen = async () => {
    const element = document.documentElement;
    setFullscreenError("");
    try {
      if (document.fullscreenElement === element) await document.exitFullscreen();
      else if (document.fullscreenEnabled) await element.requestFullscreen();
      else setFullscreenError("Este navegador no permite abrir Cockpit en pantalla completa.");
    } catch {
      setFullscreenError("El navegador no pudo cambiar el modo de pantalla.");
    }
  };

  const canCommand = link.connected && (!access || access.access?.mode === "controller");
  const routeActivity = getRouteMissionActivityState(nav.routeMission, snapshot.goalActive === true);
  const missionActive = routeActivity.running || nav.routeMission.paused || nav.patrolMission.active
    || nav.patrolMission.phase === "paused" || nav.patrolMission.preparationStatus === "preparing"
    || snapshot.goalActive === true;
  const driveBlockReason = !link.connected ? "Conectá el rover desde Conexión."
    : !canCommand ? "Tomá el control del rover desde Conexión."
    : nav.controlLocked ? "Desbloqueá los controles desde Seguridad."
    : nav.remoteStopStatus !== "idle" ? "Revisá el estado de la parada desde Seguridad."
    : nav.remoteLinkStatus ? "Revisá la pausa por pérdida de enlace desde Auto."
    : missionActive ? "Hay una misión activa, pausada o en preparación. Revisala desde Auto."
    : nav.manualDisablePending ? "Esperá a que se desactive el mando anterior."
    : "";
  const canDrive = driveBlockReason === "";
  const canSelectRoute = canCommand && !busy && !missionActive && !nav.routeLibrary.busy;
  const pose = link.connected ? snapshot.robotPose : null;
  const battery = snapshot.robotStatus.batteryPct;

  const run = async (action: () => Promise<unknown>) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };

  return <main className="mobile-cockpit">
    <header className="mobile-status">
      <strong>Cockpit móvil</strong>
      <span>{link.connected ? link.preset === "real" ? "Rover conectado" : "Simulación conectada" : "Sin enlace"}</span>
      {link.connected && battery !== null && <span>Batería {Math.round(battery)}%</span>}
      <span>{access?.access?.mode === "spectator" ? "Espectador" : nav.controlLocked ? "Mandos bloqueados" : "Mandos habilitados"}</span>
      <div className="mobile-header-actions">
        <button type="button" onClick={() => void toggleFullscreen()}>
          {fullscreen ? "Salir de pantalla completa" : "Pantalla completa"}
        </button>
        <a href="/">Vista completa</a>
      </div>
      {fullscreenError && <p className="mobile-fullscreen-error" role="status">{fullscreenError}</p>}
    </header>
    <div className="mobile-grid">
      <aside className="mobile-panel mobile-operation" aria-label="Operación">
        {manual ? (
          <MobileDrive service={navigation} state={nav} enabled={canDrive && nav.manualMode}
            blockReason={driveBlockReason} canEnable={canDrive && !busy} onManual={() => void run(() => navigation.setManualMode(true))}
            releaseKey={`${cameraMain}:${showConnection}:${rearInset}:${fullscreen}`} />
        ) : (
          <>
            <h2>Automático</h2>
            {nav.manualMode && <button type="button" disabled={!canCommand || busy}
              onClick={() => void run(() => navigation.setManualMode(false))}>Desactivar mando manual</button>}
            <label>Ruta guardada
              <select value={nav.routeEditor.activeRouteName ?? ""} disabled={!canSelectRoute}
                onChange={event => {
                  const name = event.target.value;
                  if (name) void run(() => navigation.loadNamedRoute(name));
                }}>
                <option value="" disabled>Elegir ruta</option>
                {nav.savedRouteNames.map(name => <option key={name}>{name}</option>)}
              </select>
            </label>
            {nav.routeLibrary.error && <p role="alert">{nav.routeLibrary.error}</p>}
            <NavigationSidebarPanel runtime={runtime} mobileSection="mission" />
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </aside>
      <section className="mobile-scene" aria-label="Cámara y mapa">
        <div className={cameraMain ? "mobile-layer" : "mobile-inset mobile-inset-left"}>
          {link.connected && isCameraFeedConfigured(config) && <CameraStreamSurface isActive config={config}
            className="mobile-feed" alt="Cámara frontal" onStatusChange={setFrontStatus} />}
          <span className="mobile-overlay-label">Frontal{!link.connected || !frontStatus?.connected ? " · Sin señal" : ""}</span>
        </div>
        {(!cameraMain || !rearInset) && <div className={cameraMain ? "mobile-inset mobile-inset-right" : "mobile-layer"}>
          <MobileMap center={center} zoom={zoom} pose={pose} compact={cameraMain} route={cameraMain ? undefined : nav} />
          {!pose && <span className="mobile-overlay-label">Sin posición</span>}
        </div>}
        {cameraMain && rearInset && <div className="mobile-inset mobile-inset-right">
          {link.connected && rearConfig.webrtcUrl && <CameraStreamSurface isActive config={rearConfig}
            className="mobile-feed mobile-feed-rear" alt="Cámara trasera" onStatusChange={setRearStatus} />}
          <span className="mobile-overlay-label">Trasera{!link.connected || !rearStatus?.connected ? " · Sin señal" : ""}</span>
        </div>}
        {cameraMain && <button type="button" className="mobile-inset-switch"
          onClick={() => { setRearInset(value => !value); setRearStatus(undefined); }}>{rearInset ? "Ver minimapa" : "Ver trasera"}</button>}
      </section>
      <aside className="mobile-panel mobile-safety" aria-label={showConnection ? "Conexión" : "Seguridad"}>
        <div className="mobile-safety-content">
          {showConnection ? <NavigationSidebarPanel runtime={runtime} mobileSection="connection" /> : <>
            <h2>Seguridad</h2>
            <p>{link.connected ? nav.controlLocked ? "Movimiento inhibido" : "Control habilitado" : "Sin enlace con el rover"}</p>
          </>}
        </div>
        <ControlLockToolbar runtime={runtime} hideLock={showConnection} />
        {!nav.remoteStopEnabled && <p role="status">Parada remota {link.connected ? "no disponible" : "sin enlace"}</p>}
      </aside>
    </div>
    <nav className="mobile-switches" aria-label="Paneles de operación">
      <div>
        <button type="button" aria-pressed={manual} onClick={() => setManual(true)}>Manual</button>
        <button type="button" aria-pressed={!manual} onClick={() => setManual(false)}>Auto</button>
      </div>
      <div>
        <button type="button" aria-pressed={cameraMain} onClick={() => setCameraMain(true)}>Cámara</button>
        <button type="button" aria-pressed={!cameraMain} onClick={() => setCameraMain(false)}>Mapa</button>
      </div>
      <div>
        <button type="button" aria-pressed={!showConnection} onClick={() => setShowConnection(false)}>Seguridad</button>
        <button type="button" aria-pressed={showConnection} onClick={() => setShowConnection(true)}>Conexión</button>
      </div>
    </nav>
  </main>;
}
