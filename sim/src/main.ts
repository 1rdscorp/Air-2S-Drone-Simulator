import './style.css';
import { ACESFilmicToneMapping, PerspectiveCamera, Vector2, Vector3, WebGLRenderer } from 'three';
import {
  AMBIENCE,
  type AmbienceFrame,
  ambienceFrame,
  type AmbientCall,
  AmbientLife,
  nearestWater,
  SILENT_AMBIENCE,
} from './audio/ambience';
import { AudioEngine, soundLabelText } from './audio/audioEngine';
import { browserSpeech, promptForEvent, Speaker } from './audio/spokenPrompts';
import {
  cameraTone,
  type Listener,
  missionTone,
  listenerAt,
  soundFrame,
  toneForEvent,
} from './audio/soundModel';
import {
  captureFileName,
  evFactor,
  evSteps,
  formatEv,
  formatFileSize,
  formatRecordingTime,
  formatZoom,
  GRID_NAMES,
  type GridId,
  GRIDS,
  nearestZoom,
  nextEv,
  nextGrid,
  nextZoom,
  ONLY_IN_DRONE_CAMERA,
  photoSize,
} from './camera/cameraFeatures';
import {
  CAMERA_MODE_NAMES,
  cameraLabelText,
  type CameraMode,
  CameraRig,
  VIEW_FOV_DEG,
} from './camera/cameraRig';
import { browserRecorderParts, type StopReason, VideoRecorder } from './camera/videoRecorder';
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
import { installTestHook, type SavedCapture, type ScriptedControls } from './core/testHook';
import { ExposureMeter } from './core/exposureMeter';
import { autoProgress, fliesItself, subjectDistance } from './drone/autoFlight';
import { DroneLights } from './drone/droneLights';
import { AUTO_EXPOSURE, easeCorrection, exposureCorrection } from './sky/exposure';
import { animateRotors, applyPose, createDroneModel } from './drone/droneModel';
import {
  AIR_2S_SPECS,
  BATTERY_CHOSEN,
  CAMERA_CHOSEN,
  CRASH_CHOSEN,
  WIND_HOLD_LIMIT,
} from './drone/air2s.config';
import { failsafeIn, signalBars } from './drone/signal';
import {
  HEIGHT_LIMITS,
  heightLimitLabelText,
  heightLimitMessage,
  loadHeightLimit,
  nextHeightLimit,
  saveHeightLimit,
} from './core/limitSetting';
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
import { bearingFromDeg, windAt } from './sky/wind';
import { goalPointer, type GoalPointer } from './missions/goalPointer';
import {
  type Goal,
  highestGoal,
  isPlaced,
  type MissionId,
  type MissionSite,
  MISSION_RULES,
} from './missions/mission';
import { MissionMarkers } from './missions/missionMarkers';
import { currentGoal } from './missions/missionRun';
import { MissionSession } from './missions/missionSession';
import {
  formatGoalDistance,
  missionLabelText,
  panelText,
  runMessage,
  runPrompt,
  runSound,
} from './missions/missionText';
import { MISSION_LIST, MISSIONS } from './missions/missions';
import { GamepadSource } from './input/gamepadSource';
import { InputManager } from './input/inputManager';
import { djiRcDebugText, djiRcLabelText, DjiRcLink } from './input/djiRcLink';
import { browserSerial, DjiRcSerial } from './input/djiRcSerial';
import { DjiRcSource } from './input/djiRcSource';
import { joystickLabelText, JoystickSource, type JoystickStatus } from './input/joystickSource';
import { browserStorage, loadJoystickMapping, saveJoystickMapping } from './input/joystickStorage';
import { KeyboardSource } from './input/keyboardSource';
import { type ControlFrame, neutralFrame, noButtonsPressed } from './input/types';
import { CameraOverlay } from './ui/cameraOverlay';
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
import {
  autoLabelText,
  flightStatusText,
  returnButtonNames,
  takeoffButtonName,
} from './ui/flightStatus';
import { flightMessage } from './ui/flightMessages';
import { bindFreeCameraControls } from './ui/freeCameraControls';
import { Hud } from './ui/hud';
import { JoystickSetupScreen } from './ui/joystickSetup';
import { hudValues } from './ui/hudValues';
import { MissionMenu } from './ui/missionMenu';
import { MissionPanel, type MissionView } from './ui/missionPanel';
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
  // The camera's own settings. They show in the drone camera view only.
  const cam: { zoom: number; ev: number; grid: GridId; clean: boolean } = {
    zoom: nearestZoom(params.zoom),
    ev: evSteps(params.ev),
    grid: params.grid,
    clean: params.clean,
  };
  /**
   * Draws the picture. A still (`still`) is the same view drawn once more, for a photo:
   * its exposure is the one in use, and nothing is measured for it.
   */
  /** The goal of the mission that is next, for its markers; the loop keeps it. */
  let nextGoal = 0;
  const drawPicture = (still = false): void => {
    renderer.info.reset();
    const settle = !still && exposure.settleNow;
    if (!still) {
      exposure.settleNow = false;
    }
    let measured = false;
    if (!params.autoExposure) {
      exposure.correction = 1;
    } else if (!still) {
      exposure.sinceMetered += 1;
      if (settle || exposure.sinceMetered >= AUTO_EXPOSURE.everyFrames) {
        exposure.sinceMetered = 0;
        renderer.toneMappingExposure = light.exposure;
        applyHaze(base, light, renderer.toneMappingExposure);
        // This small picture draws the shadow maps that are due; the real one finds them drawn.
        // The markers of a mission are not part of the place: they are not measured.
        markers.root.visible = false;
        exposure.metered = meter.measure(renderer, scene, camera);
        markers.root.visible = true;
        exposure.target = exposureCorrection(exposure.metered);
        drawn.calls = renderer.info.render.calls;
        drawn.triangles = renderer.info.render.triangles;
        measured = true;
      }
      exposure.correction = settle
        ? exposure.target
        : easeCorrection(exposure.correction, exposure.target, frameSeconds);
    }
    // Exposure compensation is the drone camera's: one EV doubles the brightness.
    const compensation = cameraRig.mode === 'fpv' ? evFactor(cam.ev) : 1;
    renderer.toneMappingExposure = light.exposure * exposure.correction * compensation;
    applyHaze(base, light, renderer.toneMappingExposure, post !== null);
    // A photo shows the place, not the markers of a mission.
    markers.root.visible = !still;
    markers.update(nextGoal, camera.position, renderer.toneMappingExposure);
    if (post) {
      post.drawScene(renderer, scene, camera);
    } else {
      renderer.render(scene, camera);
    }
    markers.root.visible = true;
    if (!measured) {
      drawn.calls = renderer.info.render.calls;
      drawn.triangles = renderer.info.render.triangles;
    }
    // The glow, the grade and the way to the screen are not counted: a dozen flat
    // pictures, the same whatever is in view.
    post?.finish(renderer, renderer.toneMappingExposure, light.lamps);
  };
  const viewDirection = new Vector3();
  // The goals of a training mission, drawn in the world.
  const markers = new MissionMarkers();
  scene.add(markers.root);
  const drone = createDroneModel();
  scene.add(drone.root);
  const droneLights = new DroneLights();
  drone.root.add(droneLights.onAircraft);
  scene.add(droneLights.onGround);

  const camera = new PerspectiveCamera(VIEW_FOV_DEG, 1, 0.1, MIN_VIEW_DISTANCE_M);
  const cameraRig = new CameraRig(params.camera);
  cameraRig.lensZoom = cam.zoom;
  bindFreeCameraControls(canvas, cameraRig);

  /** Shows which view is in use, and what the mouse does in it. */
  const refreshCameraLabel = (): void => {
    cameraLabel.textContent = cameraLabelText(cameraRig.mode);
    canvas.classList.toggle('is-free-camera', cameraRig.mode === 'free');
  };
  refreshCameraLabel();

  // The camera's features: what they put on top of the picture, and the video recorder.
  // Photo and video are taken from the 3D view, so nothing of the display is in them.
  const cameraOverlay = new CameraOverlay(requireElement('#camera-overlay'));
  document.body.classList.toggle('clean-view', cam.clean);
  /** What was saved in this visit: for the numbers in the file names, and for tests. */
  const captures: {
    count: number;
    photos: number;
    videos: number;
    lastPhoto: SavedCapture | null;
    lastVideo: SavedCapture | null;
  } = { count: 0, photos: 0, videos: 0, lastPhoto: null, lastVideo: null };
  /** Hands a finished file to the browser, which puts it with its downloads. */
  const saveFile = (blob: Blob, name: string): void => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.hidden = true;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 60_000);
  };
  /** Whoever waits for the recording that is being finished (tests do). */
  let videoWaiters: ((saved: SavedCapture | null) => void)[] = [];
  const answerVideoWaiters = (saved: SavedCapture | null): void => {
    const waiting = videoWaiters;
    videoWaiters = [];
    for (const answer of waiting) {
      answer(saved);
    }
  };
  const recorder = new VideoRecorder(browserRecorderParts(canvas), {
    onSaved: (recording) => {
      captures.count += 1;
      captures.videos += 1;
      const name = captureFileName(new Date(), captures.count, recording.type.extension);
      saveFile(recording.blob, name);
      const saved: SavedCapture = {
        name,
        type: recording.blob.type,
        bytes: recording.blob.size,
        width: recording.size.width,
        height: recording.size.height,
        seconds: recording.seconds,
      };
      captures.lastVideo = saved;
      const why =
        recording.ended === 'limit'
          ? ` · stopped at the limit of ${Math.round(CAMERA_CHOSEN.videoLimitSeconds / 60)} minutes`
          : recording.ended === 'resized'
            ? ' · stopped because the picture changed its size'
            : '';
      toasts.push(
        {
          key: 'video',
          text: `Video saved · ${formatRecordingTime(recording.seconds)} · ${formatFileSize(saved.bytes)}${why}`,
          kind: recording.ended === 'stopped' ? 'info' : 'warning',
        },
        loop.simTime,
      );
      answerVideoWaiters(saved);
    },
    onFailed: (text) => {
      toasts.push({ key: 'video', text, kind: 'warning' }, loop.simTime);
      answerVideoWaiters(null);
    },
  });
  /** Starts a recording of the view. Returns null, or why it could not be started. */
  const startRecording = (): string | null => {
    renderer.getDrawingBufferSize(pictureSize);
    const problem = recorder.start(performance.now(), {
      width: pictureSize.x,
      height: pictureSize.y,
    });
    if (problem) {
      toasts.push({ key: 'video', text: problem, kind: 'warning' }, loop.simTime);
      return problem;
    }
    toasts.push({ key: 'video', text: 'Recording video', kind: 'info' }, loop.simTime);
    audio.playTone(cameraTone('recordStart'));
    return null;
  };
  const stopRecording = (reason: StopReason = 'stopped'): void => {
    if (recorder.state !== 'recording') {
      return;
    }
    audio.playTone(cameraTone('recordStop'));
    recorder.stop(performance.now(), reason);
  };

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
    // A video has one size: when the picture changes its size, the recording ends.
    const filmed = recorder.size;
    if (filmed && (filmed.width !== pictureSize.x || filmed.height !== pictureSize.y)) {
      stopRecording('resized');
    }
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
  const audio = new AudioEngine({
    volume: params.volume,
    muted: !params.sound,
    ambience: params.ambience,
  });
  // Spoken messages, in the browser's own voice.
  const speaker = new Speaker(browserSpeech(), { enabled: params.voice, volume: params.volume });
  const unlockSound = (): void => {
    audio.unlock();
    speaker.unlock();
  };
  window.addEventListener('keydown', unlockSound, { capture: true });
  window.addEventListener('pointerdown', unlockSound, { capture: true });
  document.addEventListener('visibilitychange', () => {
    audio.setHidden(document.hidden);
  });

  let shownSoundLabel = '';
  const refreshSoundLabel = (): void => {
    const voice = speaker.available ? (speaker.enabled ? 'on' : 'off') : 'none';
    const text = soundLabelText(audio.state, audio.muted, voice);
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

  /**
   * The surroundings where the camera is: wind, water close by, the hum of a town, and
   * how lively the birds are. Looking for the nearest water takes a few dozen questions
   * to the place, so that is done for every tenth picture only.
   */
  const life = new AmbientLife(params.seed);
  const calls: AmbientCall[] = [];
  const windHere = { x: 0, z: 0 };
  let waterNear = Infinity;
  let waterLooks = 0;
  const surroundings = (): AmbienceFrame => {
    const place = worlds.current;
    if (!place) {
      waterLooks = 0;
      return SILENT_AMBIENCE;
    }
    const { x, y, z } = camera.position;
    if (waterLooks % 10 === 0) {
      const waterAt = place.waterAt?.bind(place);
      waterNear = waterAt ? nearestWater(waterAt, x, y, z, loop.simTime) : Infinity;
    }
    waterLooks += 1;
    // Above whatever is below the camera: the land, or the water over it.
    const surface = Math.max(
      place.landAt?.(x, z) ?? 0,
      place.waterAt?.(x, z, loop.simTime) ?? Number.NEGATIVE_INFINITY,
    );
    const height = Math.max(y - surface, 0);
    windAt(sim.wind, height, loop.simTime, windHere);
    return ambienceFrame(
      AMBIENCE[place.id],
      {
        height,
        water: waterNear,
        wind: Math.hypot(windHere.x, windHere.z),
        night: light.lamps,
        fromStart: Math.hypot(x - place.spawn.position.x, z - place.spawn.position.z),
      },
      loop.simTime,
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
    // The height limit: what the address asks for, else what the pilot chose with the
    // Q key, else the 120 m of a new aircraft. No distance limit unless one is asked for.
    maxHeight: params.maxHeight ?? loadHeightLimit(storage),
    maxDistance: params.maxDistance ?? Infinity,
    signalRange: params.signalRange ?? AIR_2S_SPECS.transmission.maxDistanceFccM,
    failsafe: params.failsafe,
  });
  const beeper = new ObstacleBeeper();
  const applyWind = (): void => {
    sim.wind = weatherWind(weather, windOverride, params.seed);
  };
  applyWind();
  /** Real time since the previous display frame; the chase camera eases with it. */
  let frameSeconds = 0;
  /** Names the keys of the automatic flights, or the one that is flown. */
  const autoLabel = requireElement('#auto-label');
  let shownAutoLabel = '';
  const refreshAutoLabel = (): void => {
    const { auto, phase } = sim.state;
    const text = autoLabelText(auto === 'none' || phase !== 'flying' ? null : auto);
    if (text !== shownAutoLabel) {
      shownAutoLabel = text;
      autoLabel.textContent = text;
    }
  };

  /**
   * Where the subject of an automatic flight is in the picture, as shares of its width and
   * height; null when there is none or it is out of view. Read after the view is placed.
   */
  const subjectSpot = new Vector3();
  const subjectShares = { x: 0, y: 0 };
  const subjectMark = (): { x: number; y: number } | null => {
    const state = sim.state;
    if (!fliesItself(state.auto) || state.phase !== 'flying') {
      return null;
    }
    subjectSpot.set(state.subjectX, state.subjectY, state.subjectZ).project(camera);
    const { x, y, z } = subjectSpot;
    // Behind the camera, or off the picture.
    if (z < -1 || z > 1 || Math.abs(x) > 1 || Math.abs(y) > 1) {
      return null;
    }
    subjectShares.x = (x + 1) / 2;
    subjectShares.y = (1 - y) / 2;
    return subjectShares;
  };

  // Training missions: the one that is flown, and where its next goal is in the picture.
  const session = new MissionSession(storage);
  const pointerSpot = new Vector3();
  const pointer: GoalPointer & { distance: string } = {
    x: 0,
    y: 0,
    inView: false,
    angleDeg: 0,
    distance: '',
  };
  /** Read after the view is placed and drawn, as the subject's mark is. */
  const missionPointer = (): (GoalPointer & { distance: string }) | null => {
    const goal = session.run ? currentGoal(session.run) : null;
    if (!goal || !isPlaced(goal)) {
      return null;
    }
    const state = sim.state;
    pointerSpot.set(goal.x, goal.y, goal.z).applyMatrix4(camera.matrixWorldInverse);
    goalPointer(pointerSpot, Math.tan((camera.fov * Math.PI) / 360), camera.aspect, pointer);
    pointer.distance = formatGoalDistance(
      Math.hypot(goal.x - state.x, goal.y - state.y, goal.z - state.z),
    );
    return pointer;
  };
  const missionView = (): MissionView | null => {
    const { mission, run } = session;
    if (!mission || !run) {
      return null;
    }
    return {
      name: mission.name,
      status: run.status,
      text: panelText(run),
      // Once the mission is over there is nowhere left to point to.
      pointer: run.status === 'ready' || run.status === 'running' ? missionPointer() : null,
      result: session.resultShown,
    };
  };

  const loop = new GameLoop({
    step: (dt, tick) => {
      // The water is where it will be at the end of the step, which is what is drawn next.
      sim.step(dt, currentControls(), (tick + 1) * dt);
      clock.advance(dt);
      sim.drainEvents((event) => {
        // Whoever flies on after a mission does not want its result in the picture.
        if (event.type === 'motorsStarted' || event.type === 'takeoffStarted') {
          session.dismissResult();
        }
        toasts.push(flightMessage(event), (tick + 1) * dt);
        const tone = toneForEvent(event);
        if (tone) {
          audio.playTone(tone);
        }
        const prompt = promptForEvent(event);
        if (prompt) {
          speaker.say(prompt, performance.now() / 1000);
        }
      });
      // The mission looks at what the aircraft did; it never changes the flight.
      session.step(sim.state, currentControls().buttons.shutter, dt, (event, run) => {
        const text = runMessage(event, run);
        if (text) {
          toasts.push(text, (tick + 1) * dt);
        }
        const sound = runSound(event, run);
        if (sound) {
          audio.playTone(missionTone(sound));
        }
        const prompt = runPrompt(event, run);
        if (prompt) {
          speaker.say(prompt, performance.now() / 1000);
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
      nextGoal = session.run?.goal ?? 0;
      drawPicture();
      hud.update(hudValues(sim.state, currentControls().mode), toasts.active(loop.simTime));
      missionPanel.update(missionView());
      cameraOverlay.update({
        droneCamera: cameraRig.mode === 'fpv',
        zoom: cam.zoom,
        ev: cam.ev,
        grid: cam.grid,
        recordingSeconds: recorder.state === 'idle' ? null : recorder.seconds(performance.now()),
        subject: subjectMark(),
      });
      refreshAutoLabel();
      audio.setPaused(loop.paused);
      speaker.setSilenced(audio.muted || loop.paused || document.hidden);
      const around = surroundings();
      audio.update(soundFrame(sim.state, listener(pose)), undefined, around);
      if (!loop.paused) {
        for (const call of life.due(loop.simTime, around, calls)) {
          audio.playAmbient(call);
        }
      }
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
    // In a mission, a new flight is a new try at it.
    restartMission();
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

  /** The longest side the graphics card can draw a picture with. */
  const largestPictureSide = ((): number => {
    const gl = renderer.getContext();
    const number = (value: unknown): number => (typeof value === 'number' ? value : 4096);
    const viewport: unknown = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
    const sides =
      viewport instanceof Int32Array ? Math.min(number(viewport[0]), number(viewport[1])) : 4096;
    return Math.min(
      number(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)),
      number(gl.getParameter(gl.MAX_TEXTURE_SIZE)),
      sides,
    );
  })();
  /**
   * Takes a photo: the view that is on the screen, drawn once more at the size of a
   * photo and saved as a JPEG. The picture is copied out right after it is drawn, and
   * the screen's own picture is drawn again before the browser shows anything, so the
   * screen never shows the large one. While a video is recorded the photo has the size
   * of the screen's picture: the recording must not see another size.
   */
  const takePhoto = (): Promise<SavedCapture | null> => {
    renderer.getDrawingBufferSize(pictureSize);
    const screen = { width: pictureSize.x, height: pictureSize.y };
    const size =
      recorder.state === 'idle'
        ? photoSize(quality.photoWidthPx, screen, largestPictureSide)
        : screen;
    let larger = size.width !== screen.width || size.height !== screen.height;
    if (larger) {
      // Whatever went wrong before is not this photo's: the card's list of errors is
      // emptied first, and read again once the large picture is drawn.
      const gl = renderer.getContext();
      for (let i = 0; i < 8 && gl.getError() !== gl.NO_ERROR; i++) {
        // Nothing to do with an old error.
      }
      renderer.setPixelRatio(1);
      renderer.setSize(size.width, size.height, false);
      renderer.getDrawingBufferSize(pictureSize);
      post?.setSize(pictureSize.x, pictureSize.y);
      drawPicture(true);
      if (gl.getError() !== gl.NO_ERROR || gl.isContextLost()) {
        // A picture this large was too much for the graphics card (its memory, most
        // likely). The photo is then the screen's own picture, which is better than none.
        larger = false;
        resize();
        drawPicture(true);
        toasts.push(
          {
            key: 'photo-size',
            text: 'The graphics card could not draw a photo that large · it has the size of the screen',
            kind: 'warning',
          },
          loop.simTime,
        );
      }
    } else {
      drawPicture(true);
    }
    const width = canvas.width;
    const height = canvas.height;
    captures.count += 1;
    const name = captureFileName(new Date(), captures.count, 'jpg');
    const photo = new Promise<SavedCapture | null>((resolve) => {
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            toasts.push(
              { key: 'photo', text: 'The photo could not be made', kind: 'warning' },
              loop.simTime,
            );
            resolve(null);
            return;
          }
          saveFile(blob, name);
          const saved: SavedCapture = { name, type: blob.type, bytes: blob.size, width, height };
          captures.photos += 1;
          captures.lastPhoto = saved;
          toasts.push(
            {
              key: 'photo',
              text: `Photo saved · ${width} × ${height} · ${formatFileSize(blob.size)}`,
              kind: 'info',
            },
            loop.simTime,
          );
          resolve(saved);
        },
        'image/jpeg',
        CAMERA_CHOSEN.photoQuality,
      );
    });
    if (larger) {
      resize();
      drawPicture(true);
    }
    cameraOverlay.flash();
    audio.playTone(cameraTone('shutter'));
    return photo;
  };

  /** A message about zoom, exposure or grid lines; it says where they show when not there. */
  const cameraNote = (text: string): void => {
    toasts.push(
      {
        key: 'camera',
        text: cameraRig.mode === 'fpv' ? text : text + ONLY_IN_DRONE_CAMERA,
        kind: 'info',
      },
      loop.simTime,
    );
  };
  const setZoom = (zoom: number): void => {
    cam.zoom = nearestZoom(zoom);
    cameraRig.lensZoom = cam.zoom;
  };
  const setCleanView = (on: boolean, note: boolean): void => {
    cam.clean = on;
    document.body.classList.toggle('clean-view', on);
    cameraOverlay.cleanNote(on && note ? 'Clean view · press U for the display' : '');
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
        leaveMission();
        void worlds.load('test', params.seed, quality.detail);
      }
    },
  });
  const loadPlace = (id: EnvId): Promise<boolean> => worlds.load(id, params.seed, quality.detail);
  /** Loads a place the pilot or a test asked for: that is free flight, so a mission ends. */
  const loadWorld = (id: EnvId): Promise<boolean> => {
    leaveMission();
    return loadPlace(id);
  };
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
    if (
      !joystickSetup.isOpen &&
      !worldMenu.isOpen &&
      !qualityMenu.isOpen &&
      !missionMenu.isOpen &&
      !worlds.loading
    ) {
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
      // The place is built again, which starts a new flight there: of the mission, if one is flown.
      if ((await loadPlace(place.id)) && session.mission) {
        beginMission();
      }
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
    if (!joystickSetup.isOpen && !worldMenu.isOpen && !missionMenu.isOpen && !worlds.loading) {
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
      missionMenu.close();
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
    if (!worldMenu.isOpen && !missionMenu.isOpen) {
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
        missionMenu.handleKey(event.code) ||
        timeMenu.handleKey(event.code) ||
        qualityMenu.handleKey(event.code) ||
        worlds.loading ||
        resultKey(event.code);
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
        unheard:
          state.linkLostSeconds <= 0
            ? undefined
            : state.signalLevel === 'lost'
              ? 'signal'
              : 'controller',
        failsafeIn: failsafeIn(state),
        failsafe: sim.flightOptions.failsafe,
        auto:
          state.auto === 'none'
            ? undefined
            : {
                kind: state.auto,
                back: state.autoStage === 'back',
                progress: autoProgress(state),
              },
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

  /** Says how high the aircraft may be flown; a click or the Q key changes it. */
  const limitLabel = requireElement('#limit-label');
  const refreshLimitLabel = (): void => {
    limitLabel.textContent = heightLimitLabelText(sim.flightOptions.maxHeight);
  };
  const nextHeightLimitStep = (): void => {
    const metres = nextHeightLimit(sim.flightOptions.maxHeight);
    sim.setMaxHeight(metres);
    saveHeightLimit(storage, metres);
    toasts.push({ key: 'limit', text: heightLimitMessage(metres), kind: 'info' }, loop.simTime);
    refreshLimitLabel();
  };
  limitLabel.addEventListener('click', nextHeightLimitStep);
  refreshLimitLabel();

  // Training missions. A mission is flown in its own place, light and weather; what was
  // there before comes back when the pilot leaves it for free flight.
  const missionLabel = requireElement('#mission-label');
  const refreshMissionLabel = (): void => {
    missionLabel.textContent = missionLabelText(session.mission);
  };
  refreshMissionLabel();
  let beforeMission: {
    hour: number;
    weather: WeatherId;
    wind: WindOverride;
    maxHeight: number;
    signalRange: number;
  } | null = null;
  /** The place as a mission needs to know it, to put its goals there. */
  const missionSite = (): MissionSite | null => {
    const place = worlds.current;
    if (!place) {
      return null;
    }
    return {
      spawn: { ...place.spawn.position, headingDeg: place.spawn.headingDeg },
      stats: place.stats?.() ?? {},
      // What is there when the flight begins: a ship rides the swell, and is met where it is then.
      surfaceAt: (x, z) =>
        Math.max(place.heightAt(x, z, 0), place.waterAt?.(x, z, 0) ?? Number.NEGATIVE_INFINITY),
    };
  };
  /**
   * A new try at the mission that is flown: its goals are placed, its markers are shown
   * and its clock is at zero. The aircraft is where the flight was just reset to.
   */
  const restartMission = (): void => {
    const { mission } = session;
    const site = missionSite();
    if (!mission || !site) {
      return;
    }
    let goals: readonly Goal[];
    try {
      goals = session.begin(site);
    } catch (error) {
      // The place does not have what the mission needs: there is nothing to fly.
      leaveMission();
      toasts.push(
        {
          key: 'mission',
          text: `${mission.name} cannot be flown here · ${error instanceof Error ? error.message : String(error)}`,
          kind: 'warning',
        },
        loop.simTime,
      );
      return;
    }
    markers.show(goals, (x, z) => site.surfaceAt(x, z));
    // A goal high up needs a height limit above it; the pilot's own comes back afterwards.
    const needed = highestGoal(goals, site.spawn.y) + MISSION_RULES.heightRoom;
    const own = beforeMission?.maxHeight ?? sim.flightOptions.maxHeight;
    sim.setMaxHeight(
      needed <= own ? own : (HEIGHT_LIMITS.find((step) => step >= needed) ?? needed),
    );
    refreshLimitLabel();
    if (mission.setup.battery !== undefined) {
      sim.setBattery(mission.setup.battery);
    }
  };
  /** Starts the chosen mission from the beginning: its light, its weather, a new flight. */
  const beginMission = (): void => {
    const { mission } = session;
    if (!mission) {
      return;
    }
    const { setup } = mission;
    if (typeof setup.time === 'number') {
      clock.hour = wrapHour(setup.time);
    } else {
      clock.setPreset(setup.time);
    }
    weather = WEATHERS[setup.weather];
    windOverride = setup.wind ? { ...setup.wind } : {};
    applyWind();
    if (beforeMission) {
      sim.setSignalRange(setup.clearSignal ? Infinity : beforeMission.signalRange);
    }
    resetFlight();
    if (session.mission === mission) {
      toasts.push(
        // The panel names the mission; the message says what to do in it.
        { key: 'mission', text: mission.brief, kind: 'info' },
        loop.simTime,
      );
    }
    refreshMissionLabel();
  };
  /**
   * Back to free flight, with the light, the weather, the wind, the height limit and the
   * signal of before the mission.
   */
  const leaveMission = (): void => {
    if (!session.mission) {
      return;
    }
    session.leave();
    markers.clear();
    if (beforeMission) {
      sim.setMaxHeight(beforeMission.maxHeight);
      sim.setSignalRange(beforeMission.signalRange);
      refreshLimitLabel();
      clock.hour = beforeMission.hour;
      weather = WEATHERS[beforeMission.weather];
      windOverride = beforeMission.wind;
      applyWind();
      base.sun.refreshAll();
    }
    beforeMission = null;
    refreshMissionLabel();
    overlay.refreshSoon();
  };
  /**
   * Starts a mission, loading its place if another one is flown in; null leaves the
   * mission for free flight. Resolves with whether the mission is being flown.
   */
  const startMission = async (id: MissionId | null): Promise<boolean> => {
    if (id === null) {
      if (session.mission) {
        leaveMission();
        toasts.push({ key: 'mission', text: 'Free flight', kind: 'info' }, loop.simTime);
        drawNow();
      }
      return false;
    }
    const mission = MISSIONS[id];
    beforeMission ??= {
      hour: clock.hour,
      weather: weather.id,
      wind: windOverride,
      maxHeight: sim.flightOptions.maxHeight,
      signalRange: sim.flightOptions.signalRange,
    };
    session.choose(mission);
    markers.clear();
    refreshMissionLabel();
    if (worlds.current?.id !== mission.place || worlds.status !== 'ready') {
      const ready = await loadPlace(mission.place);
      if (session.mission !== mission) {
        // Another mission, or none, was chosen while the place was loading.
        return false;
      }
      if (!ready) {
        leaveMission();
        return false;
      }
    }
    beginMission();
    return session.mission === mission;
  };
  const missionMenu = new MissionMenu(requireElement('#mission-menu'), MISSION_LIST, {
    current: () => session.mission?.id ?? null,
    best: () => session.best,
    onChoose: (id) => {
      void startMission(id);
    },
    onOpenChange: onScreenOpenChange,
  });
  const openMissionMenu = (): void => {
    if (!joystickSetup.isOpen && !worldMenu.isOpen && !worlds.loading) {
      timeMenu.close();
      qualityMenu.close();
      missionMenu.show();
    }
  };
  missionLabel.addEventListener('click', openMissionMenu);
  const missionPanel = new MissionPanel(requireElement('#mission-overlay'), {
    onAgain: () => {
      beginMission();
    },
    onList: openMissionMenu,
    onLeave: () => {
      void startMission(null);
    },
  });
  /** The keys of a result on the screen: Enter flies the mission again, Esc leaves it. */
  const resultKey = (code: string): boolean => {
    if (!session.resultShown) {
      return false;
    }
    if (code === 'Enter' || code === 'NumpadEnter') {
      beginMission();
      return true;
    }
    if (code === 'Escape') {
      void startMission(null);
      return true;
    }
    return false;
  };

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
    toggleVoice: () => {
      if (!speaker.available) {
        return;
      }
      speaker.enabled = !speaker.enabled;
      const text = speaker.enabled ? 'Spoken messages on' : 'Spoken messages off';
      toasts.push({ key: 'sound', text, kind: 'info' }, loop.simTime);
      refreshSoundLabel();
    },
    openJoystickSetup,
    openWorldMenu,
    openTimeMenu,
    openQualityMenu,
    openMissionMenu,
    connectDjiRc,
    nextAvoidance: nextAvoidanceMode,
    nextHeightLimit: nextHeightLimitStep,
    changeZoom: (direction) => {
      setZoom(nextZoom(cam.zoom, direction));
      cameraNote(`Zoom ${formatZoom(cam.zoom)}`);
    },
    changeExposure: (direction) => {
      cam.ev = nextEv(cam.ev, direction);
      cameraNote(`Exposure · ${formatEv(cam.ev)}`);
    },
    nextGrid: () => {
      cam.grid = nextGrid(cam.grid);
      cameraNote(GRID_NAMES[cam.grid]);
    },
    toggleCleanView: () => {
      setCleanView(!cam.clean, true);
    },
    startAuto: (kind) => {
      sim.askAuto(kind);
    },
    isPaused: () => loop.paused,
  });

  // The photo and the record button, from whatever device they come. They are read once
  // for every picture; a button counts when it goes down. While a screen is open or a
  // place is loading they do nothing: a button pressed for the flight stick setup must
  // not take a photo.
  const cameraButtons = { shutter: false, record: false };
  const readCameraButtons = (): void => {
    const { shutter, record } = currentControls().buttons;
    const busy =
      joystickSetup.isOpen ||
      worldMenu.isOpen ||
      missionMenu.isOpen ||
      timeMenu.isOpen ||
      qualityMenu.isOpen ||
      worlds.loading;
    if (!busy) {
      if (shutter && !cameraButtons.shutter) {
        void takePhoto();
      }
      if (record && !cameraButtons.record) {
        if (recorder.state === 'idle') {
          startRecording();
        } else {
          stopRecording();
        }
      }
    }
    cameraButtons.shutter = shutter;
    cameraButtons.record = record;
  };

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
    getSignal: () => {
      const state = sim.state;
      const options = sim.flightOptions;
      const orNone = (value: number): number | null => (Number.isFinite(value) ? value : null);
      return {
        db: state.signalDb,
        level: state.signalLevel,
        bars: signalBars(state.signalDb, state.signalLevel),
        blocked: state.signalBlocked,
        range: orNone(options.signalRange),
        heard: state.linkLostSeconds <= 0,
        lostSeconds: state.linkLostSeconds,
        failsafeIn: failsafeIn(state),
        failsafe: options.failsafe,
        maxHeight: orNone(options.maxHeight),
        maxDistance: orNone(options.maxDistance),
        heightLimited: state.heightLimited,
        distanceLimited: state.distanceLimited,
      };
    },
    setMaxHeight: (metres) => {
      sim.setMaxHeight(metres);
      refreshLimitLabel();
    },
    getAuto: () => {
      const state = sim.state;
      const spot = subjectMark();
      return {
        mode: state.auto,
        stage: state.autoStage,
        progress: autoProgress(state),
        end: state.autoEnd,
        refusals: state.autoRefusals,
        refusal: state.autoRefusal,
        subject: fliesItself(state.auto)
          ? { x: state.subjectX, y: state.subjectY, z: state.subjectZ }
          : null,
        start: { x: state.autoStartX, y: state.autoStartY, z: state.autoStartZ },
        distance: subjectDistance(state),
        radius: state.autoRadius,
        height: state.autoHeight,
        speed: state.autoSpeed,
        turnedDeg: (state.autoTurned * 180) / Math.PI,
        mark: spot ? { ...spot } : null,
      };
    },
    startAuto: (kind) => {
      sim.askAuto(kind);
    },
    getMission: () => {
      const { mission, run } = session;
      const spot = missionPointer();
      return {
        id: mission?.id ?? null,
        name: mission?.name ?? null,
        place: mission?.place ?? null,
        status: run?.status ?? 'none',
        goal: run?.goal ?? 0,
        goals: run ? run.goals.map((goal) => ({ ...goal })) : [],
        seconds: run?.seconds ?? 0,
        held: run?.held ?? 0,
        failure: run?.failure ?? null,
        missedLandings: run?.missedLandings ?? 0,
        result: session.result ? { ...session.result } : null,
        resultShown: session.resultShown !== null,
        best: { ...session.best },
        markers: { count: markers.count, visible: markers.visible },
        pointer: spot ? { ...spot } : null,
        menuOpen: missionMenu.isOpen,
      };
    },
    startMission: async (id) => {
      const flown = await startMission(id);
      drawNow();
      return flown;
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
    getCameraFeatures: () => ({
      zoom: cam.zoom,
      evSteps: cam.ev,
      ev: formatEv(cam.ev),
      grid: cam.grid,
      cleanView: cam.clean,
      fovDeg: camera.fov,
      exposureUsed: renderer.toneMappingExposure,
      recording: recorder.state === 'recording',
      recordingSeconds: recorder.seconds(performance.now()),
      videoType: recorder.videoType()?.mimeType ?? null,
      photoWidthPx: quality.photoWidthPx,
      photos: captures.photos,
      videos: captures.videos,
      lastPhoto: captures.lastPhoto ? { ...captures.lastPhoto } : null,
      lastVideo: captures.lastVideo ? { ...captures.lastVideo } : null,
    }),
    setCameraFeatures: (features) => {
      if (features.zoom !== undefined) {
        setZoom(features.zoom);
      }
      if (features.ev !== undefined) {
        cam.ev = evSteps(features.ev);
      }
      if (features.grid !== undefined && GRIDS.includes(features.grid)) {
        cam.grid = features.grid;
      }
      if (features.cleanView !== undefined) {
        setCleanView(features.cleanView, false);
      }
      drawNow();
    },
    takePhoto,
    startRecording,
    stopRecording: () => {
      if (recorder.state !== 'recording') {
        return Promise.resolve(null);
      }
      return new Promise((resolve) => {
        videoWaiters.push(resolve);
        stopRecording();
      });
    },
    getAudio: () => ({ ...audio.snapshot(), voice: speaker.snapshot() }),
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
    // Not while a video is recorded: it has one size.
    if (
      dynamicResolutionOn() &&
      !loop.paused &&
      !worlds.loading &&
      !document.hidden &&
      recorder.state === 'idle'
    ) {
      if (dynamic.frame(elapsed)) {
        resize();
      }
    }
    input.update(timeMs);
    frameSeconds = elapsed;
    // Nothing flies while a place is being built; the view is still drawn.
    loop.frame(worlds.loading ? 0 : elapsed);
    readCameraButtons();
    recorder.update(timeMs);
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
  const firstLoad = params.mission
    ? // A mission named in the address is flown in its own place, whatever else is asked for.
      startMission(params.mission).then((flown) => flown || loadWorld('test'))
    : loadWorld(worlds.isAvailable(wanted) ? wanted : 'test');
  void firstLoad.then(() => {
    if (params.mission) {
      return;
    }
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
