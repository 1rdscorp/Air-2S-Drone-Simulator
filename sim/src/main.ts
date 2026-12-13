import './style.css';
import { ACESFilmicToneMapping, PerspectiveCamera, Vector2, Vector3, WebGLRenderer } from 'three';
import { AudioEngine, soundLabelText } from './audio/audioEngine';
import { type Listener, listenerAt, soundFrame, toneForEvent } from './audio/soundModel';
import {
  CAMERA_MODE_NAMES,
  cameraLabelText,
  type CameraMode,
  CameraRig,
  VIEW_FOV_DEG,
} from './camera/cameraRig';
import { aimSun, applyHaze, applyLight, createBaseScene } from './core/baseScene';
import { DynamicResolution } from './core/dynamicResolution';
import { FrameStats } from './core/frameStats';
import { loadGraphicsSettings, saveGraphicsSettings } from './core/graphicsSettings';
import { PostProcess } from './core/postProcess';
import {
  automaticQuality,
  isSoftwareRenderer,
  needsReload,
  QUALITIES,
  QUALITY_BUDGETS,
  type QualityChoice,
  qualityInUse,
  qualityLabelText,
  type QualitySettings,
} from './core/quality';
import { GameLoop, SIM_DT } from './core/gameLoop';
import { parseParams } from './core/params';
import { sunlightDirection } from './core/sunShadows';
import { Simulation } from './core/simulation';
import { installTestHook, type ScriptedControls } from './core/testHook';
import { ExposureMeter } from './core/exposureMeter';
import { DroneLights } from './drone/droneLights';
import { AUTO_EXPOSURE, easeCorrection, exposureCorrection } from './sky/exposure';
import { animateRotors, applyPose, createDroneModel } from './drone/droneModel';
import { BATTERY_CHOSEN, CRASH_CHOSEN, WIND_HOLD_LIMIT } from './drone/air2s.config';
import {
  distanceFromHome,
  headingDegrees,
  heightAboveHome,
  horizontalSpeed,
} from './drone/droneState';
import type { SceneLight } from './sky/skyModel';
import { sunPosition } from './sky/sunPosition';
import {
  DayClock,
  defaultLight,
  formatClock,
  lightAt,
  TIME_PRESET_IDS,
  wrapHour,
} from './sky/timeOfDay';
import {
  cloudDrift,
  type Weather,
  type WeatherId,
  WEATHERS,
  weatherWind,
  type WindOverride,
} from './sky/weather';
import { bearingFromDeg } from './sky/wind';
import { GamepadSource } from './input/gamepadSource';
import { InputManager } from './input/inputManager';
import { djiRcDebugText, djiRcLabelText, DjiRcLink } from './input/djiRcLink';
import { browserSerial, DjiRcSerial } from './input/djiRcSerial';
import { DjiRcSource } from './input/djiRcSource';
import { joystickLabelText, JoystickSource, type JoystickStatus } from './input/joystickSource';
import { browserStorage, loadJoystickMapping, saveJoystickMapping } from './input/joystickStorage';
import { KeyboardSource } from './input/keyboardSource';
import { type ControlFrame, neutralFrame, noButtonsPressed } from './input/types';
import { bindDebugKeys, nextTimeScale } from './ui/debugControls';
import { beepLevel, ObstacleBeeper } from './audio/obstacleBeeps';
import { sensorsOn } from './drone/obstacleSensing';
import {
  avoidanceLabelText,
  avoidanceMessage,
  loadAvoidance,
  nextAvoidance,
  saveAvoidance,
} from './core/avoidanceSetting';
import { type DebugInfo, DebugOverlay, formatTimeScale } from './ui/debugOverlay';
import { flightStatusText, returnButtonNames, takeoffButtonName } from './ui/flightStatus';
import { flightMessage } from './ui/flightMessages';
import { bindFreeCameraControls } from './ui/freeCameraControls';
import { Hud } from './ui/hud';
import { JoystickSetupScreen } from './ui/joystickSetup';
import { hudValues } from './ui/hudValues';
import { QualityMenu } from './ui/qualityMenu';
import { StickMonitor } from './ui/stickMonitor';
import { timeLabelText, TimeMenu } from './ui/timeMenu';
import { ToastList } from './ui/toasts';
import { WorldMenu, worldLabelText } from './ui/worldMenu';
import type { Gap } from './world/collision';
import { ENVIRONMENTS, environmentInfo } from './world/catalogue';
import type { EnvId } from './world/environment';
import { TEST_FIELD_LIGHTING } from './world/testField';
import { WorldManager } from './world/worldManager';

/** The view reaches at least this far, in metres; further in a place with far haze. */
const MIN_VIEW_DISTANCE_M = 5000;
/** In haze or fog it reaches only as far as anything can be seen, but at least this far. */
const MIN_FOG_VIEW_DISTANCE_M = 200;

function requireElement<T extends HTMLElement>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) {
    throw new Error(`Element ${selector} is missing from index.html`);
  }
  return element;
}

function start(): void {
  const canvas = requireElement<HTMLCanvasElement>('#view');
  const message = requireElement('#message');
  const statusBadge = requireElement('#status-badge');
  const flightStatus = requireElement('#flight-status');
  const cameraLabel = requireElement('#camera-label');
  const soundLabel = requireElement('#sound-label');
  const stickLabel = requireElement('#stick-label');
  const rcLabel = requireElement('#rc-label');
  requireElement('#build-label').textContent = `Air 2S Drone Simulator · v${__APP_VERSION__}`;

  const { params, warnings } = parseParams(window.location.search);
  for (const warning of warnings) {
    console.warn(warning);
  }

  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true });
  } catch {
    message.textContent =
      'This browser could not start 3D graphics (WebGL). ' +
      'Try a current version of Chrome or Edge with hardware acceleration switched on.';
    message.hidden = false;
    return;
  }
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;

  // The graphics quality: what the address asks for, else what the pilot chose on an
  // earlier visit, else by what draws the pictures. Without a graphics card (a test
  // browser) that is the plain picture at a fixed resolution.
  const storage = browserStorage();
  const rendererName = ((): string | null => {
    const gl = renderer.getContext();
    const names = gl.getExtension('WEBGL_debug_renderer_info');
    const name: unknown = gl.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
    return typeof name === 'string' && name !== '' ? name : null;
  })();
  const software = isSoftwareRenderer(rendererName);
  const graphics = loadGraphicsSettings(storage);
  /** The quality the address asks for; a choice in the settings takes its place. */
  let askedQuality = params.quality;
  let quality: QualitySettings =
    QUALITIES[qualityInUse(askedQuality, graphics.quality, rendererName)];
  let post: PostProcess | null = quality.post ? new PostProcess(quality.post) : null;
  const dynamic = new DynamicResolution();
  const dynamicResolutionOn = (): boolean =>
    params.dynamicResolution ?? (graphics.dynamicResolution && !software);

  // The empty stage. The ground and everything on it comes with the place that is loaded.
  const base = createBaseScene(quality.shadowMapPx);
  const { scene } = base;

  // The time of day. The clock moves with simulated time only; the light of the moment
  // is made from it and from the place, whenever one of them changes.
  const clock = new DayClock({
    ...(params.timeOfDay !== null ? { hour: params.timeOfDay } : {}),
    ...(params.dayOfYear !== null ? { day: params.dayOfYear } : {}),
    ...(params.latitude !== null ? { latitudeDeg: params.latitude } : {}),
    speed: params.timeSpeed,
  });
  let light: SceneLight = defaultLight(TEST_FIELD_LIGHTING);
  // The weather: what it does to the light is part of the light of the moment, and its
  // wind goes to the flight. A wind asked for by hand stays when the weather changes.
  let weather: Weather = WEATHERS[params.weather ?? 'clear'];
  let windOverride: WindOverride = {
    ...(params.windSpeed !== null ? { speed: params.windSpeed } : {}),
    ...(params.windFromDeg !== null ? { fromDeg: params.windFromDeg } : {}),
    ...(params.windGusts !== null ? { gusts: params.windGusts } : {}),
  };
  /** What `light` was made from; null when it has to be made again. */
  let lightOf: {
    hour: number;
    day: number;
    latitudeDeg: number;
    place: string | null;
    weather: WeatherId;
  } | null = null;
  const refreshLight = (): void => {
    const place = worlds.current;
    if (
      lightOf?.hour === clock.hour &&
      lightOf.day === clock.day &&
      lightOf.latitudeDeg === clock.latitudeDeg &&
      lightOf.place === (place?.id ?? null) &&
      lightOf.weather === weather.id
    ) {
      return;
    }
    lightOf = {
      hour: clock.hour,
      day: clock.day,
      latitudeDeg: clock.latitudeDeg,
      place: place?.id ?? null,
      weather: weather.id,
    };
    const profile = place?.lighting ?? TEST_FIELD_LIGHTING;
    light = lightAt(clock, profile, weather);
    applyLight(base, light);
    // The view reaches as far as the haze lets anything be seen: that of the place on a
    // clear day, less in haze and fog, where what lies beyond need not be drawn at all.
    const far =
      light.hazeEnd < profile.hazeEnd
        ? Math.max(light.hazeEnd * 1.1, MIN_FOG_VIEW_DISTANCE_M)
        : Math.max(MIN_VIEW_DISTANCE_M, profile.hazeEnd * 1.1);
    if (camera.far !== far) {
      camera.far = far;
      camera.updateProjectionMatrix();
    }
  };
  // Automatic exposure: the view is measured now and then, and the exposure of the time
  // of day is corrected by what was found. See `sky/exposure.ts`.
  const meter = new ExposureMeter();
  const exposure = {
    /** The brightness last measured, and the correction it asks for. */
    metered: 0,
    target: 1,
    /** The correction in use, which follows the target. */
    correction: 1,
    /** Pictures drawn since the view was measured. */
    sinceMetered: Number.POSITIVE_INFINITY,
    /** The next picture is measured, and gets its exposure at once. */
    settleNow: true,
  };
  // The renderer's counts are added up over a whole picture, measuring included, and the
  // counts of the picture itself are kept here: its shadow maps and the view, once.
  renderer.info.autoReset = false;
  const drawn = { calls: 0, triangles: 0 };
  /** For the question of what lies below the aircraft; filled in anew each time. */
  const roomBelow: Gap = { floor: 0, ceiling: Infinity };
  const drawPicture = (): void => {
    renderer.info.reset();
    const settle = exposure.settleNow;
    exposure.settleNow = false;
    let measured = false;
    if (!params.autoExposure) {
      exposure.correction = 1;
    } else {
      exposure.sinceMetered += 1;
      if (settle || exposure.sinceMetered >= AUTO_EXPOSURE.everyFrames) {
        exposure.sinceMetered = 0;
        renderer.toneMappingExposure = light.exposure;
        applyHaze(base, light, renderer.toneMappingExposure);
        // This small picture draws the shadow maps that are due; the real one finds them drawn.
        exposure.metered = meter.measure(renderer, scene, camera);
        exposure.target = exposureCorrection(exposure.metered);
        drawn.calls = renderer.info.render.calls;
        drawn.triangles = renderer.info.render.triangles;
        measured = true;
      }
      exposure.correction = settle
        ? exposure.target
        : easeCorrection(exposure.correction, exposure.target, frameSeconds);
    }
    renderer.toneMappingExposure = light.exposure * exposure.correction;
    applyHaze(base, light, renderer.toneMappingExposure, post !== null);
    if (post) {
      post.drawScene(renderer, scene, camera);
    } else {
      renderer.render(scene, camera);
    }
    if (!measured) {
      drawn.calls = renderer.info.render.calls;
      drawn.triangles = renderer.info.render.triangles;
    }
    // The glow, the grade and the way to the screen are not counted: a dozen flat
    // pictures, the same whatever is in view.
    post?.finish(renderer, renderer.toneMappingExposure, light.lamps);
  };
  const viewDirection = new Vector3();
  const drone = createDroneModel();
  scene.add(drone.root);
  const droneLights = new DroneLights();
  drone.root.add(droneLights.onAircraft);
  scene.add(droneLights.onGround);

  const camera = new PerspectiveCamera(VIEW_FOV_DEG, 1, 0.1, MIN_VIEW_DISTANCE_M);
  const cameraRig = new CameraRig(params.camera);
  bindFreeCameraControls(canvas, cameraRig);

  /** Shows which view is in use, and what the mouse does in it. */
  const refreshCameraLabel = (): void => {
    cameraLabel.textContent = cameraLabelText(cameraRig.mode);
    canvas.classList.toggle('is-free-camera', cameraRig.mode === 'free');
  };
  refreshCameraLabel();

  const pictureSize = new Vector2();
  const resize = (): void => {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width === 0 || height === 0) {
      return;
    }
    renderer.setPixelRatio(
      Math.min(window.devicePixelRatio, quality.maxPixelRatio) *
        (dynamicResolutionOn() ? dynamic.scale : 1),
    );
    renderer.setSize(width, height, false);
    renderer.getDrawingBufferSize(pictureSize);
    post?.setSize(pictureSize.x, pictureSize.y);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(canvas);
  resize();

  // Controls. Read once per display frame; the stick monitor shows what was read.
  const keyboard = new KeyboardSource();
  keyboard.attach(window);
  const gamepad = new GamepadSource(() => navigator.getGamepads());
  // Flight sticks, throttles and pedals, read through the setup the pilot made.
  const joystick = new JoystickSource(() => navigator.getGamepads(), loadJoystickMapping(storage));
  // A DJI remote controller on a USB cable, asked for its sticks over its serial port.
  const rcLink = new DjiRcLink();
  const rcSerial = new DjiRcSerial(rcLink, browserSerial());
  const djiRc = new DjiRcSource(rcLink);
  const input = new InputManager([keyboard, gamepad, joystick, djiRc], {
    stickMode: params.stickMode,
    expo: params.expo,
  });
  const stickMonitor = new StickMonitor(requireElement('#stick-monitor'));
  stickMonitor.visible = params.sticks;

  /** Controls set by a test through `window.__sim`; they replace the pilot's while set. */
  let scripted: ControlFrame | null = null;
  const currentControls = (): ControlFrame => scripted ?? input.frame;

  // Flight display. It shows the simulation state and the messages about what happens in
  // the flight; the messages live in simulated time.
  const hud = new Hud(requireElement('#hud'));
  const toasts = new ToastList();

  // Sound. Browsers allow it only after a key press or a click, so it starts with the
  // first one. It follows the simulation and never influences it.
  const audio = new AudioEngine({ volume: params.volume, muted: !params.sound });
  const unlockSound = (): void => {
    audio.unlock();
  };
  window.addEventListener('keydown', unlockSound, { capture: true });
  window.addEventListener('pointerdown', unlockSound, { capture: true });
  document.addEventListener('visibilitychange', () => {
    audio.setHidden(document.hidden);
  });

  let shownSoundLabel = '';
  const refreshSoundLabel = (): void => {
    const text = soundLabelText(audio.state, audio.muted);
    if (text !== shownSoundLabel) {
      shownSoundLabel = text;
      soundLabel.textContent = text;
    }
  };

  /** Where the camera hears the aircraft from. The drone camera sits on the aircraft itself. */
  const cameraRight = new Vector3();
  const ONBOARD: Listener = { distance: 0.7, pan: 0 };
  const listener = (pose: { x: number; y: number; z: number }): Listener => {
    if (cameraRig.mode === 'fpv') {
      return ONBOARD;
    }
    cameraRight.setFromMatrixColumn(camera.matrixWorld, 0);
    return listenerAt(
      [pose.x - camera.position.x, pose.y - camera.position.y, pose.z - camera.position.z],
      [cameraRight.x, cameraRight.y, cameraRight.z],
    );
  };

  // Simulation and loop. The simulation only changes in `step`; `render` only reads it.
  const sim = new Simulation({
    gimbalUpward: params.gimbalUpward,
    drain: params.drain,
    startBattery: params.battery,
    returnAltitude: params.returnAltitude,
    // The obstacle sensors: what the address asks for, else what the pilot chose on an
    // earlier visit, else they brake.
    avoidance: params.avoidance ?? loadAvoidance(storage),
  });
  const beeper = new ObstacleBeeper();
  const applyWind = (): void => {
    sim.wind = weatherWind(weather, windOverride, params.seed);
  };
  applyWind();
  /** Real time since the previous display frame; the chase camera eases with it. */
  let frameSeconds = 0;
  const loop = new GameLoop({
    step: (dt, tick) => {
      // The water is where it will be at the end of the step, which is what is drawn next.
      sim.step(dt, currentControls(), (tick + 1) * dt);
      clock.advance(dt);
      sim.drainEvents((event) => {
        toasts.push(flightMessage(event), (tick + 1) * dt);
        const tone = toneForEvent(event);
        if (tone) {
          audio.playTone(tone);
        }
      });
      const beep = beeper.due((tick + 1) * dt, beepLevel(sim.state));
      if (beep) {
        audio.playTone(beep);
      }
    },
    render: (alpha) => {
      const pose = sim.interpolate(alpha);
      applyPose(drone, pose);
      animateRotors(drone, sim.phase, loop.simTime);
      // The drone camera looks out of the camera pod, so the pod itself must not be drawn.
      drone.gimbal.visible = cameraRig.mode !== 'fpv';
      cameraRig.update(camera, pose, frameSeconds);
      refreshLight();
      if (light.cloudCover > 0) {
        // The clouds drift with the wind, by simulated time.
        const drift = cloudDrift(sim.wind, loop.simTime);
        base.sky.setCloudDrift(drift.x, drift.z);
      }
      camera.getWorldDirection(viewDirection);
      aimSun(base, {
        sunDirection: sunlightDirection(light.lightDirection),
        aircraft: pose,
        ground: sim.state.groundY,
        camera: camera.position,
        view: viewDirection,
        moment: loop.simTime + alpha * SIM_DT,
      });
      // What lies below the aircraft, for the light underneath: land, a roof, or water.
      const place = worlds.current;
      const below = place?.spaceAt
        ? place.spaceAt(pose.x, pose.z, pose.y + CRASH_CHOSEN.stepHeight, loop.simTime, roomBelow)
            .floor
        : (place?.heightAt(pose.x, pose.z, loop.simTime) ?? 0);
      const surface = Math.max(below, place?.waterAt?.(pose.x, pose.z, loop.simTime) ?? -Infinity);
      droneLights.update(
        loop.simTime,
        sim.phase,
        { x: pose.x, z: pose.z, surface, height: pose.y - surface },
        light.lamps,
      );
      worlds.update({
        simTime: loop.simTime,
        camera: camera.position,
        aircraft: pose,
        light,
        hour: clock.hour,
      });
      drawPicture();
      hud.update(hudValues(sim.state, currentControls().mode), toasts.active(loop.simTime));
      audio.setPaused(loop.paused);
      audio.update(soundFrame(sim.state, listener(pose)));
    },
  });
  loop.paused = params.paused;
  loop.timeScale = params.speed;

  // Debug tools.
  const stats = new FrameStats();
  const overlay = new DebugOverlay(requireElement('#debug-overlay'));
  overlay.visible = params.debug;

  /** The cable link is shown in the overlay once the pilot has tried to use it. */
  const rcLinkInUse = (): boolean => rcLink.status(performance.now()).state !== 'off';
  const debugInfo = (): DebugInfo => {
    const state = sim.snapshot();
    return {
      fps: stats.fps,
      frameMs: stats.frameMs,
      maxFrameMs: stats.maxFrameMs,
      drawCalls: drawn.calls,
      triangles: drawn.triangles,
      tick: loop.tick,
      simTime: loop.simTime,
      timeScale: loop.timeScale,
      paused: loop.paused,
      inputSource: scripted ? 'Test script' : input.activeSource.label,
      camera: CAMERA_MODE_NAMES[cameraRig.mode],
      world: { name: worlds.current?.name ?? null, stats: worlds.current?.stats?.() ?? {} },
      sky: {
        clock: formatClock(clock.hour),
        sunElevationDeg: light.sunElevationDeg,
        timeSpeed: clock.speed,
      },
      weather: {
        name: weather.name,
        windSpeed: Math.hypot(state.windX, state.windZ),
        windFromDeg: bearingFromDeg({ x: state.windX, z: state.windZ }),
      },
      djiRc: rcLinkInUse() ? djiRcDebugText(rcLink.status(performance.now())) : null,
      drone: {
        phase: state.phase,
        height: heightAboveHome(state),
        speed: horizontalSpeed(state),
        climbRate: state.vy,
        headingDeg: headingDegrees(state.heading),
        onGround: state.onGround,
        gimbalDeg: (state.gimbalTilt * 180) / Math.PI,
      },
      params,
    };
  };

  /** Shows "Paused" or a speed other than 1×, so a still or slow picture is never a mystery. */
  const refreshStatus = (): void => {
    const parts: string[] = [];
    if (loop.paused) {
      parts.push('Paused');
    }
    if (loop.timeScale !== 1) {
      parts.push(`Speed ${formatTimeScale(loop.timeScale)}`);
    }
    statusBadge.textContent = parts.join(' · ');
    statusBadge.hidden = parts.length === 0;
    overlay.refreshSoon();
  };
  refreshStatus();

  /**
   * Draws a frame right away, with every camera settled in its place. Every shadow map is
   * drawn for it, also those that are only drawn now and then; `shadows: 'due'` draws
   * only those that no longer fit, which is far less work.
   */
  const drawNow = (shadows: 'all' | 'due' = 'all'): void => {
    cameraRig.snap();
    frameSeconds = 0;
    exposure.settleNow = true;
    if (shadows === 'all') {
      base.sun.refreshAll();
    } else {
      base.sun.refreshDue();
    }
    loop.frame(0);
  };

  const resetFlight = (height?: number, spot?: { x: number; z: number }): void => {
    sim.reset(height, spot);
    toasts.clear();
    drawNow();
    overlay.refreshSoon();
  };

  const setCamera = (mode: CameraMode): void => {
    cameraRig.mode = mode;
    refreshCameraLabel();
    drawNow();
    overlay.refreshSoon();
  };

  // The place that is flown in. Changing it frees the old one and builds the new one;
  // the loading screen covers the view meanwhile and nothing flies.
  const worldLabel = requireElement('#world-label');
  const loadingScreen = requireElement('#loading-screen');
  const loadingText = requireElement('#loading-text');
  const loadingBar = requireElement('#loading-bar');
  const worlds = new WorldManager(scene, ENVIRONMENTS, {
    onLoading: (name, progress) => {
      loadingText.textContent = `Loading ${name}…`;
      loadingBar.style.width = `${Math.round(progress * 100)}%`;
      loadingScreen.hidden = false;
    },
    onReady: (environment) => {
      const room = environment.spaceAt?.bind(environment);
      sim.setWorld({
        heightAt: (x, z, time) => environment.heightAt(x, z, time),
        ...(environment.waterAt
          ? { waterAt: (x, z, time) => environment.waterAt?.(x, z, time) ?? null }
          : {}),
        ...(room ? { spaceAt: room } : {}),
        spawn: {
          x: environment.spawn.position.x,
          z: environment.spawn.position.z,
          heading: (environment.spawn.headingDeg * Math.PI) / 180,
        },
      });
      toasts.clear();
      worldLabel.textContent = worldLabelText(environment.name);
      loadingScreen.hidden = true;
      drawNow();
      overlay.refreshSoon();
    },
    onFailed: (name, message) => {
      loadingScreen.hidden = true;
      toasts.push({ key: 'world', text: `${name}: ${message}`, kind: 'warning' }, loop.simTime);
      // A place that broke while it was being built leaves nothing to fly in.
      if (worlds.status === 'failed' && name !== environmentInfo('test').name) {
        void worlds.load('test', params.seed, quality.detail);
      }
    },
  });
  const loadWorld = (id: EnvId): Promise<boolean> => worlds.load(id, params.seed, quality.detail);
  // The cameras stay above the land of whatever place is loaded. Only the land: a camera
  // that happens to be where an obstacle stands is not thrown up onto its top.
  cameraRig.setGround((x, z) => worlds.current?.landAt?.(x, z) ?? 0);
  const roomAbove: Gap = { floor: 0, ceiling: Infinity };
  cameraRig.setCeiling(
    (x, z, y) =>
      worlds.current?.spaceAt?.(x, z, y + CRASH_CHOSEN.stepHeight, loop.simTime, roomAbove)
        .ceiling ?? Infinity,
  );

  // The setup screen and the list of places both take the keyboard and pause the
  // simulation while they are open. Only one of them is open at a time.
  let pausedBeforeScreen = false;
  const onScreenOpenChange = (open: boolean): void => {
    if (open) {
      pausedBeforeScreen = loop.paused;
      loop.paused = true;
    } else {
      loop.paused = pausedBeforeScreen;
    }
    refreshStatus();
  };

  // The time of day panel. The view behind it keeps being drawn, so every move shows.
  const timeLabel = requireElement('#time-label');
  let shownTimeLabel = '';
  const refreshTimeLabel = (): void => {
    const text = timeLabelText(clock.hour, weather.id);
    if (text !== shownTimeLabel) {
      shownTimeLabel = text;
      timeLabel.textContent = text;
    }
  };
  /** Sets the clock and has every shadow drawn again for the next picture. */
  const setHour = (hour: number): void => {
    clock.hour = wrapHour(hour);
    base.sun.refreshAll();
    overlay.refreshSoon();
  };
  /** Changes the weather: the light, the clouds and the wind. */
  const setWeather = (id: WeatherId): void => {
    weather = WEATHERS[id];
    applyWind();
    base.sun.refreshAll();
    overlay.refreshSoon();
  };
  const timeMenu = new TimeMenu(requireElement('#time-menu'), {
    hour: () => clock.hour,
    day: () => clock.day,
    latitudeDeg: () => clock.latitudeDeg,
    speed: () => clock.speed,
    setHour,
    setSpeed: (speed) => {
      clock.speed = speed;
    },
    weather: () => weather.id,
    setWeather,
    onOpenChange: onScreenOpenChange,
  });
  const openTimeMenu = (): void => {
    if (!joystickSetup.isOpen && !worldMenu.isOpen && !qualityMenu.isOpen && !worlds.loading) {
      timeMenu.show();
    }
  };
  timeLabel.addEventListener('click', openTimeMenu);

  // The graphics settings. A change is in use at once; one that changes how much of the
  // place is drawn loads the place again, which starts a new flight there.
  const qualityLabel = requireElement('#quality-label');
  const refreshQualityLabel = (): void => {
    qualityLabel.textContent = qualityLabelText(
      quality,
      askedQuality ? quality.id : graphics.quality,
    );
  };
  refreshQualityLabel();
  const applyQuality = async (next: QualitySettings): Promise<void> => {
    const before = quality;
    quality = next;
    base.sun.setMapSize(next.shadowMapPx);
    post?.dispose();
    post = next.post ? new PostProcess(next.post) : null;
    dynamic.reset();
    resize();
    refreshQualityLabel();
    overlay.refreshSoon();
    const place = worlds.current;
    if (place && needsReload(before, next)) {
      await loadWorld(place.id);
    } else {
      drawNow();
    }
  };
  /** Takes a choice of quality into use. A choice made by the pilot is kept in the browser. */
  const chooseQuality = (choice: QualityChoice, keep: boolean): Promise<void> => {
    askedQuality = null;
    graphics.quality = choice;
    if (keep) {
      saveGraphicsSettings(storage, graphics);
    }
    const next = QUALITIES[qualityInUse(null, choice, rendererName)];
    if (next === quality) {
      refreshQualityLabel();
      return Promise.resolve();
    }
    return applyQuality(next);
  };
  const setDynamicResolution = (on: boolean): void => {
    graphics.dynamicResolution = on;
    saveGraphicsSettings(storage, graphics);
    dynamic.reset();
    resize();
  };
  const qualityMenu = new QualityMenu(requireElement('#quality-menu'), {
    choice: () => (askedQuality ? quality.id : graphics.quality),
    inUse: () => quality.id,
    automatic: () => automaticQuality(rendererName),
    askedByAddress: () => askedQuality,
    dynamicResolution: dynamicResolutionOn,
    dynamicResolutionAvailable: () => !software || params.dynamicResolution === true,
    onChoose: (choice) => {
      void chooseQuality(choice, true);
    },
    onDynamicResolution: setDynamicResolution,
    onOpenChange: onScreenOpenChange,
  });
  const openQualityMenu = (): void => {
    if (!joystickSetup.isOpen && !worldMenu.isOpen && !worlds.loading) {
      timeMenu.close();
      qualityMenu.show();
    }
  };
  qualityLabel.addEventListener('click', openQualityMenu);

  const worldMenu = new WorldMenu(requireElement('#world-menu'), ENVIRONMENTS, {
    current: () => worlds.current?.id ?? null,
    onChoose: (id) => {
      void loadWorld(id);
    },
    onOpenChange: onScreenOpenChange,
  });
  const openWorldMenu = (): void => {
    if (!joystickSetup.isOpen && !worlds.loading) {
      timeMenu.close();
      qualityMenu.close();
      worldMenu.show();
    }
  };
  worldLabel.addEventListener('click', openWorldMenu);

  // Flight stick setup: one question at a time, answered by moving the control.
  const joystickSetup = new JoystickSetupScreen(requireElement('#joystick-setup'), {
    devices: () => joystick.devices(),
    onSave: (mapping) => {
      joystick.mapping = mapping;
      const kept = saveJoystickMapping(storage, mapping);
      toasts.push(
        {
          key: 'joystick',
          text: kept
            ? 'Flight stick set up'
            : 'Flight stick set up · this browser will not remember it',
          kind: 'info',
        },
        loop.simTime,
      );
    },
    onOpenChange: onScreenOpenChange,
  });
  const openJoystickSetup = (): void => {
    if (!worldMenu.isOpen) {
      timeMenu.close();
      qualityMenu.close();
      joystickSetup.open(performance.now());
    }
  };
  stickLabel.addEventListener('click', openJoystickSetup);
  // While one of the two screens is open the keyboard belongs to it: no key reaches the
  // aircraft. The same goes while a place is loading.
  window.addEventListener(
    'keydown',
    (event) => {
      const browserKey =
        event.ctrlKey || event.metaKey || event.altKey || /^F\d+$/.test(event.code);
      if (browserKey) {
        return;
      }
      const taken =
        joystickSetup.handleKey(event.code, performance.now()) ||
        worldMenu.handleKey(event.code) ||
        timeMenu.handleKey(event.code) ||
        qualityMenu.handleKey(event.code) ||
        worlds.loading;
      if (taken) {
        event.stopImmediatePropagation();
        event.preventDefault();
      }
    },
    { capture: true },
  );

  /** Says whether a flight stick is there, and offers the setup. */
  let shownStickStatus: JoystickStatus | null = null;
  const refreshStickLabel = (): void => {
    const status = joystick.status;
    if (status === shownStickStatus) {
      return;
    }
    if (status === 'needsSetup' && shownStickStatus !== null) {
      toasts.push(
        { key: 'joystick', text: 'Flight stick found · press J to set it up', kind: 'info' },
        loop.simTime,
      );
    }
    shownStickStatus = status;
    stickLabel.textContent = joystickLabelText(status);
    stickLabel.classList.toggle('needs-setup', status === 'needsSetup');
  };

  /** Says how the cable link to a DJI controller is doing, and how to start it. */
  let shownRcLabel = '';
  const refreshRcLabel = (): void => {
    const text = djiRcLabelText(rcLink.status(performance.now()), rcSerial.supported);
    if (text !== shownRcLabel) {
      shownRcLabel = text;
      rcLabel.textContent = text;
    }
  };
  const connectDjiRc = (): void => {
    if (!rcSerial.supported) {
      toasts.push(
        {
          key: 'dji-rc',
          text: 'This browser cannot use a cable to the controller · try Chrome or Edge',
          kind: 'warning',
        },
        loop.simTime,
      );
      return;
    }
    void rcSerial.connect();
  };
  // Only offered where it can work; elsewhere the N key explains why not.
  rcLabel.hidden = !rcSerial.supported;
  rcLabel.addEventListener('click', connectDjiRc);
  // A controller the pilot connected on an earlier visit is taken up again without asking.
  void rcSerial.reconnect();

  /** Tells the pilot what the aircraft is doing and which button comes next. */
  let shownFlightStatus = '';
  const refreshFlightStatus = (): void => {
    const state = sim.state;
    const source = input.activeSource;
    const buttonNames = returnButtonNames(source.id);
    const text = flightStatusText(
      state.phase,
      state.onGround,
      currentControls().mode,
      // A DJI controller on a cable reports no buttons: T on the keyboard takes off.
      takeoffButtonName(
        source.id,
        source === joystick ? joystick.hasButton('takeoffLand') : source !== djiRc,
      ),
      state.inWater,
      {
        batteryTooLow: state.battery <= BATTERY_CHOSEN.criticalPercent,
        returnIn: state.batteryReturnCountdown,
        landingForced: state.landingForced,
        distance: distanceFromHome(state),
        rthButton: buttonNames.rth,
        pauseButton: buttonNames.pause,
      },
    );
    if (text !== shownFlightStatus) {
      shownFlightStatus = text;
      flightStatus.textContent = text;
    }
  };

  /** Says what the obstacle sensors are set to; a click or the O key changes it. */
  const avoidLabel = requireElement('#avoid-label');
  let shownAvoidLabel = '';
  const refreshAvoidLabel = (): void => {
    const text = avoidanceLabelText(sim.flightOptions.avoidance, currentControls().mode);
    if (text !== shownAvoidLabel) {
      shownAvoidLabel = text;
      avoidLabel.textContent = text;
    }
  };
  const nextAvoidanceMode = (): void => {
    const mode = nextAvoidance(sim.flightOptions.avoidance);
    sim.setAvoidance(mode);
    saveAvoidance(storage, mode);
    toasts.push(
      { key: 'avoidance', text: avoidanceMessage(mode), kind: mode === 'off' ? 'warning' : 'info' },
      loop.simTime,
    );
    refreshAvoidLabel();
  };
  avoidLabel.addEventListener('click', nextAvoidanceMode);

  bindDebugKeys(window, {
    toggleOverlay: () => {
      overlay.toggle();
    },
    toggleStickMonitor: () => {
      stickMonitor.toggle();
    },
    nextCamera: () => {
      cameraRig.next();
      refreshCameraLabel();
      overlay.refreshSoon();
    },
    togglePause: () => {
      loop.paused = !loop.paused;
      refreshStatus();
    },
    stepOnce: () => {
      loop.advance(1);
      refreshStatus();
    },
    changeSpeed: (direction) => {
      loop.timeScale = nextTimeScale(loop.timeScale, direction);
      refreshStatus();
    },
    resetFlight: () => {
      resetFlight();
    },
    toggleSound: () => {
      audio.muted = !audio.muted;
      refreshSoundLabel();
    },
    openJoystickSetup,
    openWorldMenu,
    openTimeMenu,
    openQualityMenu,
    connectDjiRc,
    nextAvoidance: nextAvoidanceMode,
    isPaused: () => loop.paused,
  });

  installTestHook({
    version: __APP_VERSION__,
    params,
    get tick() {
      return loop.tick;
    },
    get time() {
      return loop.simTime;
    },
    get paused() {
      return loop.paused;
    },
    get timeScale() {
      return loop.timeScale;
    },
    set timeScale(value: number) {
      loop.timeScale = value;
      refreshStatus();
    },
    pause: () => {
      loop.paused = true;
      refreshStatus();
    },
    resume: () => {
      loop.paused = false;
      refreshStatus();
    },
    step: (count = 1) => {
      loop.advance(count);
      // A step forward is drawn as the flight would draw it. A step of nothing is the
      // way to ask for a picture with everything in its place.
      drawNow(count > 0 ? 'due' : 'all');
      refreshStatus();
    },
    reset: (options) => {
      resetFlight(
        options?.height,
        options?.x !== undefined && options.z !== undefined
          ? { x: options.x, z: options.z }
          : undefined,
      );
    },
    setControls: (controls: ScriptedControls | null) => {
      scripted = controls
        ? {
            ...neutralFrame(0, 'N', true),
            ...controls,
            buttons: { ...noButtonsPressed(), ...controls.buttons },
          }
        : null;
    },
    setBattery: (percent: number) => {
      sim.setBattery(percent);
    },
    getAvoidance: () => {
      const state = sim.state;
      const reach = (distance: number): number | null =>
        Number.isFinite(distance) ? distance : null;
      return {
        mode: sim.flightOptions.avoidance,
        sensing: sensorsOn(state, currentControls().mode, sim.flightOptions.avoidance),
        front: reach(state.obstacleFront),
        back: reach(state.obstacleBack),
        up: reach(state.obstacleUp),
        down: reach(state.obstacleDown),
        avoiding: state.avoiding,
        beeps: beepLevel(state),
      };
    },
    setAvoidance: (mode) => {
      sim.setAvoidance(mode);
      refreshAvoidLabel();
    },
    getState: () => {
      const state = sim.snapshot();
      return {
        tick: loop.tick,
        time: loop.simTime,
        ...state,
        speed: horizontalSpeed(state),
        headingDeg: headingDegrees(state.heading),
      };
    },
    getStats: () => ({
      fps: stats.fps,
      frameMs: stats.frameMs,
      maxFrameMs: stats.maxFrameMs,
      drawCalls: drawn.calls,
      triangles: drawn.triangles,
    }),
    getInput: () => ({
      source: input.activeSource.id,
      stickMode: input.settings.stickMode,
      expo: input.settings.expo,
      frame: { ...input.frame, buttons: { ...input.frame.buttons } },
      raw: { ...input.raw },
      shaped: { ...input.shaped },
    }),
    getAudio: () => audio.snapshot(),
    getDjiRc: () => ({ ...rcLink.status(performance.now()), supported: rcSerial.supported }),
    getWorld: () => ({
      id: worlds.current?.id ?? null,
      name: worlds.current?.name ?? null,
      status: worlds.status,
      menuOpen: worldMenu.isOpen,
      memory: {
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
      },
      stats: worlds.current?.stats?.() ?? {},
    }),
    getWater: (points) => {
      const place = worlds.current;
      const time = loop.simTime;
      return points.map(({ x, z }) => ({
        x,
        z,
        level: place?.waterAt?.(x, z, time) ?? null,
        drawn: place?.probeWater?.(renderer, x, z, time) ?? null,
      }));
    },
    setEnvironment: loadWorld,
    getQuality: () => ({
      id: quality.id,
      choice: askedQuality ? quality.id : graphics.quality,
      automatic: automaticQuality(rendererName),
      renderer: rendererName,
      software,
      shadowMapPx: base.sun.mapSize,
      detail: { ...quality.detail },
      postProcessing: post !== null,
      samples: post?.settings.samples ?? 0,
      pixelRatio: renderer.getPixelRatio(),
      dynamicResolution: dynamicResolutionOn(),
      resolutionScale: dynamicResolutionOn() ? dynamic.scale : 1,
      budget: { ...QUALITY_BUDGETS[quality.id] },
      menuOpen: qualityMenu.isOpen,
    }),
    setQuality: async (choice) => {
      await chooseQuality(choice, false);
      return quality.id;
    },
    getSky: () => {
      refreshLight();
      const sun = sunPosition(clock.hour, clock.day, clock.latitudeDeg);
      return {
        hour: clock.hour,
        clock: formatClock(clock.hour),
        day: clock.day,
        latitudeDeg: clock.latitudeDeg,
        timeSpeed: clock.speed,
        preset: clock.preset,
        sunElevationDeg: light.sunElevationDeg,
        sunBearingDeg: (sun.azimuth * 180) / Math.PI,
        sunStrength: light.sunStrength,
        skyLightStrength: light.skyLightStrength,
        exposure: light.exposure,
        // What automatic exposure makes of it: the brightness measured in the view (0 to 1),
        // and the exposure the picture is drawn with.
        metered: exposure.metered,
        exposureUsed: light.exposure * exposure.correction,
        lightFrom: light.lightFrom,
        lightStrength: light.lightStrength,
        moonLit: light.moonLit,
        moonElevationDeg: (Math.asin(light.moonDirection.y) * 180) / Math.PI,
        moonBearingDeg:
          ((Math.atan2(light.moonDirection.x, -light.moonDirection.z) * 180) / Math.PI + 360) % 360,
        stars: light.stars,
        lamps: light.lamps,
        horizon: light.horizon,
        menuOpen: timeMenu.isOpen,
      };
    },
    setTime: (time) => {
      if (typeof time === 'number') {
        setHour(time);
      } else if (TIME_PRESET_IDS.includes(time)) {
        clock.setPreset(time);
        base.sun.refreshAll();
      }
      drawNow();
    },
    setTimeSpeed: (speed) => {
      clock.speed = Math.max(0, speed);
    },
    getWeather: () => {
      refreshLight();
      const state = sim.state;
      const air = { x: state.windX, z: state.windZ };
      return {
        id: weather.id,
        name: weather.name,
        wind: {
          speed: sim.wind.speed,
          fromDeg: (sim.wind.from * 180) / Math.PI,
          gusts: sim.wind.gusts,
        },
        atAircraft: { speed: Math.hypot(air.x, air.z), fromDeg: bearingFromDeg(air) },
        level: state.windLevel,
        felt: state.windFelt,
        holdLimit: WIND_HOLD_LIMIT,
        cloudCover: light.cloudCover,
        hazeStart: light.hazeStart,
        hazeEnd: light.hazeEnd,
      };
    },
    setWeather: (id) => {
      if (id in WEATHERS) {
        setWeather(id);
        drawNow();
      }
    },
    setWind: (wind) => {
      windOverride = wind ? { ...wind } : {};
      applyWind();
    },
    getJoystick: () => ({
      status: joystick.status,
      mapping: joystick.mapping,
      devices: joystick.devices().map((device) => device.id),
      setupOpen: joystickSetup.isOpen,
    }),
    setCamera,
    getCamera: () => {
      const direction = camera.getWorldDirection(new Vector3());
      const degrees = 180 / Math.PI;
      return {
        mode: cameraRig.mode,
        position: [camera.position.x, camera.position.y, camera.position.z],
        direction: [direction.x, direction.y, direction.z],
        free: {
          azimuthDeg: cameraRig.azimuth * degrees,
          elevationDeg: cameraRig.elevation * degrees,
          distance: cameraRig.distance,
        },
      };
    },
  });

  let lastFrameMs: number | null = null;
  void renderer.setAnimationLoop((timeMs: number) => {
    const elapsed = lastFrameMs === null ? 0 : (timeMs - lastFrameMs) / 1000;
    lastFrameMs = timeMs;

    stats.record(elapsed);
    // Too slow for a while: fewer pixels. Only what the flight itself draws is weighed.
    if (dynamicResolutionOn() && !loop.paused && !worlds.loading && !document.hidden) {
      if (dynamic.frame(elapsed)) {
        resize();
      }
    }
    input.update(timeMs);
    frameSeconds = elapsed;
    // Nothing flies while a place is being built; the view is still drawn.
    loop.frame(worlds.loading ? 0 : elapsed);
    stickMonitor.update(input);
    refreshFlightStatus();
    refreshAvoidLabel();
    refreshSoundLabel();
    refreshStickLabel();
    refreshRcLabel();
    refreshTimeLabel();
    joystickSetup.update(timeMs);
    overlay.update(elapsed, debugInfo);

    // Lets tests wait until a place is there and has really been drawn.
    if (worlds.status === 'ready') {
      document.documentElement.dataset.simReady = 'true';
    }
  });

  // The place named in the address, or the test field. A place that is planned but not
  // built yet is answered with the test field and a note.
  const wanted = params.env ?? 'test';
  void loadWorld(worlds.isAvailable(wanted) ? wanted : 'test').then(() => {
    if (!worlds.isAvailable(wanted)) {
      toasts.push(
        {
          key: 'world',
          text: `${environmentInfo(wanted).name} is not built yet · this is the Test Field`,
          kind: 'info',
        },
        loop.simTime,
      );
    }
  });
}

start();
