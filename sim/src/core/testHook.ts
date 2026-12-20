import type { FilmSnapshot } from '../ui/howToFilm';
import type { AutoEnd, AutoKind, AutoMode, AutoRefusal, AutoStage } from '../drone/autoFlight';
import type { Avoiding } from '../drone/droneState';
import type { AvoidanceMode, ObstacleLevel } from '../drone/obstacleSensing';
import type { FailsafeAction, SignalLevel } from '../drone/signal';
import type { RcLinkStatus } from '../input/djiRcLink';
import type { AudioSnapshot } from '../audio/audioEngine';
import type { VoiceSnapshot } from '../audio/spokenPrompts';
import type { GridId } from '../camera/cameraFeatures';
import type { CameraMode } from '../camera/cameraRig';
import type { JoystickMapping } from '../input/joystickMapping';
import type { JoystickStatus } from '../input/joystickSource';
import type { ButtonId, ControlFrame, StickMode, StickPositions } from '../input/types';
import type { FlightSummary } from '../log/flightRecording';
import type { MapMode } from '../map/mapModel';
import type { GoalPointer } from '../missions/goalPointer';
import type { Goal, MissionId } from '../missions/mission';
import type { Failure, MissionResult, RunStatus } from '../missions/missionRun';
import type { BestResults } from '../missions/missionStorage';
import type { TimePresetId } from '../sky/timeOfDay';
import type { WeatherId, WindOverride } from '../sky/weather';
import type { EnvId, WorldStats } from '../world/environment';
import type { MinimapShown } from '../ui/minimap';
import type { WorldStatus } from '../world/worldManager';
import type { QualityId, SimParams } from './params';
import type { PlaceDetail, QualityChoice } from './quality';
import type { SimState } from './simulation';
import type { PilotSettings } from './pilotSettings';
import type { OfflineState } from '../offline/offlineApp';
import type { TutorialStatus, TutorialStep } from '../tutorial/tutorial';

/** The tutorial, for tests. */
export interface TutorialSnapshot {
  status: TutorialStatus;
  /** The step the pilot is asked for, or null. */
  step: TutorialStep | null;
  stepsDone: number;
  steps: number;
  /** Whether its card is on the screen. */
  shown: boolean;
  /** Whether this browser remembers that the tutorial was seen. */
  seen: boolean;
}

/** The settings screen and the app, for tests. */
export interface SettingsSnapshot {
  /** The settings in use. */
  inUse: PilotSettings;
  /** The settings kept in the browser. */
  kept: PilotSettings;
  /** Which settings the address of the page has set for this visit. */
  fromAddress: (keyof PilotSettings)[];
  menuOpen: boolean;
}

/** The welcome screen and the film "How to fly", for tests. */
export interface WelcomeSnapshot {
  open: boolean;
  /** The name of the line of the menu that is highlighted. */
  item: string;
  film: FilmSnapshot;
}

/** The app as something that is installed, for tests. */
export interface OfflineSnapshot {
  state: OfflineState;
  canInstall: boolean;
  installed: boolean;
}

/** Simulation state plus the loop counters and a few handy derived values, as plain data. */
export interface SimSnapshot extends SimState {
  tick: number;
  /** Simulated time in seconds. */
  time: number;
  /** Speed over the ground in m/s. */
  speed: number;
  /** Heading as a compass bearing, 0 (north) up to 360 degrees. */
  headingDeg: number;
}

/** Stick positions and buttons a test can set directly. Anything left out is centred or released. */
export type ScriptedControls = Partial<
  Pick<ControlFrame, 'roll' | 'pitch' | 'yaw' | 'throttle' | 'gimbal' | 'mode' | 'connected'>
> & { buttons?: Partial<Record<ButtonId, boolean>> };

/** The graphics quality in use, and what it sets. */
export interface QualitySnapshot {
  id: QualityId;
  /** What was chosen: a quality, or 'auto'. */
  choice: QualityChoice;
  /** The quality 'auto' stands for on this machine. */
  automatic: QualityId;
  /** What the browser says draws the pictures, and whether that is without a graphics card. */
  renderer: string | null;
  software: boolean;
  shadowMapPx: number;
  detail: PlaceDetail;
  postProcessing: boolean;
  /** Samples per pixel of the post-processed picture; 0 without post-processing. */
  samples: number;
  /** Pixels of the picture for each pixel of the page, dynamic resolution included. */
  pixelRatio: number;
  dynamicResolution: boolean;
  /** The share of the full resolution in use, 0.5 to 1. */
  resolutionScale: number;
  /** The most one picture may cost in this quality. */
  budget: { triangles: number; calls: number };
  menuOpen: boolean;
}

export interface SimStatsSnapshot {
  fps: number;
  frameMs: number;
  maxFrameMs: number;
  drawCalls: number;
  triangles: number;
}

/** What the input layer is producing right now. */
export interface InputSnapshot {
  /** Id of the control source in use, for example 'keyboard' or 'gamepad'. */
  source: string;
  stickMode: StickMode;
  expo: number;
  /** The controls the flight controller receives. */
  frame: ControlFrame;
  /** Stick positions as the device reports them. */
  raw: StickPositions;
  /** Stick positions after deadzone and expo. */
  shaped: StickPositions;
}

/** The flight stick: whether one is there, and the setup in use. */
export interface JoystickSnapshot {
  status: JoystickStatus;
  /** The setup saved by the pilot, or null when there is none. */
  mapping: JoystickMapping | null;
  /** Names of the flight devices the browser shows. */
  devices: string[];
  /** True while the setup screen is open. */
  setupOpen: boolean;
}

/** The place being flown in, and what it costs the graphics card. */
export interface WorldSnapshot {
  /** The place, or null while none is loaded. */
  id: EnvId | null;
  name: string | null;
  status: WorldStatus;
  /** True while the list of places is open. */
  menuOpen: boolean;
  /** What the renderer holds on the graphics card right now. */
  memory: { geometries: number; textures: number };
  /**
   * What the place reports about itself; empty for a place that reports nothing. Land
   * that is built while flying reports `settled: true` once nothing more is on its way.
   */
  stats: WorldStats;
}

/** The time of day and the light it gives. */
export interface SkySnapshot {
  /** Hour of the day, 0 to 24, and the same as the clock shows it ("09:30"). */
  hour: number;
  clock: string;
  /** Day of the year, 1 to 365, and degrees north of the equator. */
  day: number;
  latitudeDeg: number;
  /** Seconds of the day that pass in one second of flight. */
  timeSpeed: number;
  /** The moment the clock stands at, when it is one of the six that are offered. */
  preset: TimePresetId | null;
  /** Where the sun stands: degrees above the horizon, and its compass bearing. */
  sunElevationDeg: number;
  sunBearingDeg: number;
  /** Strength of the sunlight (0 once the sun is down) and of the light from the sky. */
  sunStrength: number;
  skyLightStrength: number;
  /** How bright the picture is made. */
  exposure: number;
  /**
   * Automatic exposure: how bright the view was found to be (0 black to 1 white) at the
   * exposure above, and the exposure the picture is drawn with.
   */
  metered: number;
  exposureUsed: number;
  /** What casts the shadows: the sun, the moon once the sun is down, or nothing. */
  lightFrom: 'sun' | 'moon' | 'none';
  lightStrength: number;
  /** The moon: how much of its disc is lit (0 to 1), its height and its compass bearing. */
  moonLit: number;
  moonElevationDeg: number;
  moonBearingDeg: number;
  /** How well the stars show, and how far lamps are switched on, both 0 to 1. */
  stars: number;
  lamps: number;
  /** The sky at the horizon as [red, green, blue], linear. */
  horizon: readonly [number, number, number];
  /** True while the time of day panel is open. */
  menuOpen: boolean;
}

/** The obstacle sensors: what was chosen, whether they work right now, and what they measure. */
export interface AvoidanceSnapshot {
  mode: AvoidanceMode;
  /** False in Sport mode, on the ground and while the motors are off. */
  sensing: boolean;
  /** Metres to what is ahead, behind, above and below; null when nothing is in reach. */
  front: number | null;
  back: number | null;
  up: number | null;
  down: number | null;
  /** What the sensors make the aircraft do in this step. */
  avoiding: Avoiding;
  /** How urgently it beeps. */
  beeps: ObstacleLevel;
}

/** The training mission that is flown, if any. */
export interface MissionSnapshot {
  id: MissionId | null;
  name: string | null;
  place: EnvId | null;
  /** `none` in free flight and while a mission's place is loading. */
  status: RunStatus | 'none';
  /** The goal to reach next, counted from 0; the number of goals once all are reached. */
  goal: number;
  goals: Goal[];
  /** Seconds on the mission's clock, and seconds held in a hover goal. */
  seconds: number;
  held: number;
  failure: Failure | null;
  missedLandings: number;
  /** The score of the mission that was finished last; null until one is. */
  result: MissionResult | null;
  /** Whether the result is on the screen. */
  resultShown: boolean;
  best: BestResults;
  /** How many goals have a marker in the world, and how many of those are drawn. */
  markers: { count: number; visible: number };
  /** Where the next goal is in the picture, and how far away. */
  pointer: (GoalPointer & { distance: string }) | null;
  menuOpen: boolean;
}

/** The automatic flight the aircraft is in, and how the last one ended. */
export interface AutoSnapshot {
  mode: AutoMode;
  /** A shot flies its move (`out`) and then back to where it began. */
  stage: AutoStage;
  /** How much of a shot's move is done, 0 to 1. */
  progress: number;
  /** Why the last one ended. */
  end: AutoEnd;
  /** How often one that was asked for did not begin, and why the last time. */
  refusals: number;
  refusal: AutoRefusal;
  /** The spot the camera was on when it began; null when there is none. */
  subject: { x: number; y: number; z: number } | null;
  /** Where it began. */
  start: { x: number; y: number; z: number };
  /** The aircraft's distance from the subject over the ground, in metres. */
  distance: number;
  /** An orbit's distance, height and speed (m/s, positive to the aircraft's right). */
  radius: number;
  height: number;
  speed: number;
  /** How far it has flown round the subject, to its right, in degrees. */
  turnedDeg: number;
  /** Where the subject's ring is in the picture, as shares of its width and height; null when out of view. */
  mark: { x: number; y: number } | null;
}

/** The controller's signal at the aircraft, and the flight limits. */
export interface SignalSnapshot {
  /** Decibels to spare; 0 and less is lost. */
  db: number;
  level: SignalLevel;
  /** Bars on the display, 5 (full) to 0. */
  bars: number;
  /** Metres of something solid in the straight line between the pilot and the aircraft. */
  blocked: number;
  /** How far the signal reaches in the open, in metres; null: it never fades. */
  range: number | null;
  /** Whether the aircraft hears the controller: the signal reaches it and the controller is connected. */
  heard: boolean;
  /** Seconds it has heard nothing, and seconds until it acts on that by itself (0: it has, or will not). */
  lostSeconds: number;
  failsafeIn: number;
  /** What it does then. */
  failsafe: FailsafeAction;
  /** The limits in metres (null: none), and whether the aircraft is held back by them. */
  maxHeight: number | null;
  maxDistance: number | null;
  heightLimited: boolean;
  distanceLimited: boolean;
}

/** The weather and its wind. */
export interface WeatherSnapshot {
  id: WeatherId;
  name: string;
  /** The wind 10 m above the ground: mean speed in m/s, where it comes from, how gusty it is (0 to 1). */
  wind: { speed: number; fromDeg: number; gusts: number };
  /** The wind where the aircraft is right now. */
  atAircraft: { speed: number; fromDeg: number };
  /** What the aircraft warns of, and the wind speed of its last few seconds of flight. */
  level: 'none' | 'high' | 'tooStrong';
  felt: number;
  /** The strongest wind the aircraft can hold its place in, in m/s. */
  holdLimit: number;
  /** The share of the sky that is covered by cloud, 0 to 1. */
  cloudCover: number;
  /** Where the haze begins and where it hides everything, in metres. */
  hazeStart: number;
  hazeEnd: number;
}

/** The water's surface at one spot; see `SimHook.getWater`. */
export interface WaterSample {
  x: number;
  z: number;
  /** Height of the surface in metres, from the simulation's own numbers. */
  level: number | null;
  /** The same height from the graphics card. */
  drawn: number | null;
}

/** Where the view is right now. */
export interface CameraSnapshot {
  mode: CameraMode;
  /** Camera position in the world, [x, y, z] in metres. */
  position: [number, number, number];
  /** Unit vector the camera looks along, [x, y, z]. */
  direction: [number, number, number];
  /** Free camera settings: direction from the aircraft in degrees, height angle in degrees, distance in metres. */
  free: { azimuthDeg: number; elevationDeg: number; distance: number };
}

/** A photo or a video that the camera has saved. */
export interface SavedCapture {
  /** The name of the file. */
  name: string;
  /** What kind of file it is, for example `image/jpeg`. */
  type: string;
  bytes: number;
  /** The size of the picture, in pixels. */
  width: number;
  height: number;
  /** A video: how long it ran, in seconds. */
  seconds?: number;
}

/** The camera's features: zoom, exposure compensation, grid lines, clean view, photo and video. */
export interface CameraFeaturesSnapshot {
  /** Digital zoom of the drone camera; 1 is none. */
  zoom: number;
  /** Exposure compensation of the drone camera: in steps of a third of an EV, and as it is shown. */
  evSteps: number;
  ev: string;
  grid: GridId;
  cleanView: boolean;
  /** The view's field of view from top to bottom, in degrees, as last drawn. */
  fovDeg: number;
  /** The exposure the last picture was drawn with, compensation included. */
  exposureUsed: number;
  /** True while a video is being recorded, and for how many seconds it has run. */
  recording: boolean;
  recordingSeconds: number;
  /** The kind of video this browser records, or null when it can record none. */
  videoType: string | null;
  /** The width a photo gets at the quality in use; its height follows the window. */
  photoWidthPx: number;
  /** How many photos and videos were saved, and the latest of each. */
  photos: number;
  videos: number;
  lastPhoto: SavedCapture | null;
  lastVideo: SavedCapture | null;
}

/**
 * `window.__sim`: a small remote control for automated tests and for the browser console.
 * It drives the same loop the app uses; it is not a second way to run the simulation.
 */
export interface SimHook {
  /** App version from package.json. */
  readonly version: string;
  /** Settings read from the page address. */
  readonly params: Readonly<SimParams>;
  /** Number of simulation steps completed. */
  readonly tick: number;
  /** Simulated time in seconds. */
  readonly time: number;
  readonly paused: boolean;
  /** Simulation speed relative to real time. */
  timeScale: number;
  pause(): void;
  resume(): void;
  /** Runs exactly `count` simulation steps (default 1) and draws a frame. Works while paused. */
  step(count?: number): void;
  /**
   * Puts the aircraft back at the start: on the ground with the motors off.
   * With `height`, it starts hovering at that many metres instead. With `x` and `z` as
   * well, it hovers over that spot of the place, that high above the land or the water
   * there, and the spot is where it holds its position.
   */
  reset(options?: { height?: number; x?: number; z?: number }): void;
  /**
   * Flies with these stick positions instead of the pilot's, until called with `null`.
   * Values go straight to the flight controller: no stick mode, deadzone or expo.
   */
  setControls(controls: ScriptedControls | null): void;
  /** A copy of the current simulation state. */
  getState(): SimSnapshot;
  /** Puts a charge into the battery, in percent. */
  setBattery(percent: number): void;
  /** Frame-rate and renderer numbers from the most recent frames. */
  getStats(): SimStatsSnapshot;
  /** A copy of the current controls and which device they come from. */
  getInput(): InputSnapshot;
  /** Switches the view and draws a frame. */
  setCamera(mode: CameraMode): void;
  /** Where the view is right now. */
  getCamera(): CameraSnapshot;
  /** The camera's features: zoom, exposure compensation, grid lines, clean view, photo and video. */
  getCameraFeatures(): CameraFeaturesSnapshot;
  /**
   * Sets zoom (the nearest step), exposure compensation (in EV), grid lines and the
   * clean view, whichever are given, and draws a frame.
   */
  setCameraFeatures(features: {
    zoom?: number;
    ev?: number;
    grid?: GridId;
    cleanView?: boolean;
  }): void;
  /**
   * Takes a photo of the view, as the shutter button does, and resolves with the file
   * once the browser has saved it; null when it could not be made.
   */
  takePhoto(): Promise<SavedCapture | null>;
  /** Starts recording the view to a video file. Returns null, or why it could not. */
  startRecording(): string | null;
  /** Ends the recording and resolves with the file; null when nothing was being recorded. */
  stopRecording(): Promise<SavedCapture | null>;
  /** What the sound is doing right now, with the loudness measured at the output. */
  getAudio(): AudioSnapshot & { voice: VoiceSnapshot };
  /** The flight stick and its setup. */
  getJoystick(): JoystickSnapshot;
  /** The cable link to a DJI remote controller. */
  getDjiRc(): RcLinkStatus & { supported: boolean };
  /** The place being flown in. */
  getWorld(): WorldSnapshot;
  /**
   * The height of the water's surface at some spots right now, worked out twice: `level`
   * as the aircraft meets it, `drawn` as the graphics card draws it. Null where there is
   * no water. The two must agree.
   */
  getWater(points: { x: number; z: number }[]): WaterSample[];
  /** Loads another place and resolves once it is ready and drawn, with whether it worked. */
  setEnvironment(id: EnvId): Promise<boolean>;
  /** The graphics quality in use and what it sets. */
  getQuality(): QualitySnapshot;
  /**
   * Takes a graphics quality into use (or 'auto': by machine) and resolves with the one
   * in use once the picture is drawn; a change of how much is drawn loads the place
   * again. Not kept in the browser.
   */
  setQuality(choice: QualityChoice): Promise<QualityId>;
  /** The time of day and the light it gives. */
  getSky(): SkySnapshot;
  /** Sets the time of day, as an hour (0 to 24) or as one of the six moments, and draws a frame. */
  setTime(time: number | TimePresetId): void;
  /** Sets how many seconds of the day pass in one second of flight (0 stands still). */
  setTimeSpeed(speed: number): void;
  /** The obstacle sensors. */
  getAvoidance(): AvoidanceSnapshot;
  /** Chooses what the aircraft does about obstacles. Not saved. */
  setAvoidance(mode: AvoidanceMode): void;
  /** The controller's signal and the flight limits. */
  getSignal(): SignalSnapshot;
  /** The automatic flights. */
  getAuto(): AutoSnapshot;
  /**
   * Asks for an automatic flight, as keys 4 to 9 do: it begins with the next step if the
   * aircraft can fly it. Asking for the one it is flying stops that one.
   */
  startAuto(kind: AutoKind): void;
  /** The training mission that is flown. */
  getMission(): MissionSnapshot;
  /**
   * Starts a training mission, as choosing it in the list does: its place is loaded if
   * another one is flown in. `null` leaves the mission for free flight. Resolves with
   * whether a mission is being flown, once it is ready and a frame is drawn.
   */
  startMission(id: MissionId | null): Promise<boolean>;
  /** The map in the corner. */
  getMap(): MapSnapshot;
  /** Shows the map small, large or not at all, and draws a frame. Not saved. */
  setMap(mode: MapMode): void;
  /** The settings of the settings screen. */
  getSettings(): SettingsSnapshot;
  /** Changes settings as the settings screen does: taken into use and kept. */
  setSettings(change: Partial<PilotSettings>): void;
  /** The tutorial. */
  getTutorial(): TutorialSnapshot;
  /** Starts the tutorial from its first step, as the settings screen does. */
  startTutorial(): void;
  /** Ends the tutorial, as its Skip button does. */
  stopTutorial(): void;
  /** The welcome screen and its film. */
  getWelcome(): WelcomeSnapshot;
  /** Opens the welcome screen, as the settings screen does. */
  openWelcome(): void;
  closeWelcome(): void;
  /**
   * Opens or closes the film, goes to a chapter and a second of it, plays or pauses.
   * Draws the moment.
   */
  setFilm(change: { open?: boolean; chapter?: number; time?: number; playing?: boolean }): void;
  /** Whether the app flies without a network and can be installed. */
  getOffline(): OfflineSnapshot;
  /** The flight log. */
  getFlightLog(): FlightLogSnapshot;
  /** Saves a flight of the log as a file, as the list does; the file's name, or null. */
  saveFlight(id: string, kind: 'json' | 'csv'): string | null;
  /** Takes a flight from the text of a flight file into the log; its id, or null. */
  openFlight(text: string): string | null;
  /**
   * Plays a flight of the log back, in its place and at its hour. Resolves with whether
   * it is being played, once the place is ready and a frame is drawn.
   */
  startReplay(id: string): Promise<boolean>;
  /** Ends the replay: back to flying, in the place that was flown in before. */
  stopReplay(): Promise<void>;
  getReplay(): ReplaySnapshot;
  /** Jumps to a moment, plays or stops, sets the speed; draws a frame. */
  setReplay(change: { time?: number; playing?: boolean; speed?: number }): void;
  /** Sets the height limit in metres, 20 to 500. Not saved. */
  setMaxHeight(metres: number): void;
  /** The weather and its wind. */
  getWeather(): WeatherSnapshot;
  /** Sets the weather and draws a frame. A wind set by hand stays. */
  setWeather(id: WeatherId): void;
  /**
   * Sets the wind by hand: its speed 10 m above the ground in m/s, the bearing it comes
   * from in degrees, how gusty it is. What is left out is the weather's own; null gives
   * the weather's wind back.
   */
  setWind(wind: WindOverride | null): void;
}

/** The map in the corner: where things were drawn on it, and its picture of the land. */
export interface MapSnapshot extends MinimapShown {
  /** True while a new picture of the land is being made. */
  painting: boolean;
  /** What one square of that picture costs to work out, in milliseconds, as last measured. */
  cellMs: number;
  /** The picture of the land in use: its middle and how far it reaches, in metres. */
  image: { centreX: number; centreZ: number; half: number } | null;
}

/** The flight log. */
export interface FlightLogSnapshot {
  /** Whether a flight is being written down, for how long, and how many points it has. */
  recording: boolean;
  seconds: number;
  points: number;
  /** The flights, newest first; `kept` says whether a flight can be played back. */
  flights: (FlightSummary & { kept: boolean })[];
}

/** The replay of a flight. */
export interface ReplaySnapshot {
  active: boolean;
  /** The flight that is played back. */
  id: string | null;
  /** Seconds into the flight, and how long it is. */
  time: number;
  duration: number;
  playing: boolean;
  speed: number;
  /** The aircraft at that moment. */
  pose: { x: number; y: number; z: number; heading: number; phase: string } | null;
}

declare global {
  interface Window {
    __sim?: SimHook;
  }
}

export function installTestHook(hook: SimHook): void {
  window.__sim = hook;
}
