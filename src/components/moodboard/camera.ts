import { clusterCenters } from './layouts/clustered.ts';
import type { FilterValue, LayoutMode, getBoardState } from './stores';

export type CameraTarget = Readonly<{ x: number; y: number; z: number }>;

const MODE_HOME: Record<LayoutMode, CameraTarget> = {
  infinite: { x: 0, y: 0, z: 50 },
  clustered: { x: 0, y: 0, z: 95 },
  timeline: { x: 0, y: 0, z: 45 }
};

const CLUSTER_FOCUS_Z = 55;
const CLUSTER_TARGETS: Record<FilterValue, CameraTarget> = {
  all: { ...MODE_HOME.clustered },
  image: { ...clusterCenters.image, z: CLUSTER_FOCUS_Z },
  gif: { ...clusterCenters.gif, z: CLUSTER_FOCUS_Z },
  video: { ...clusterCenters.video, z: CLUSTER_FOCUS_Z },
  link: { ...clusterCenters.link, z: CLUSTER_FOCUS_Z }
};

export function cameraTarget(mode: LayoutMode, state: ReturnType<typeof getBoardState>, filter: FilterValue) {
  return mode === 'clustered' && state === 'ready' ? CLUSTER_TARGETS[filter] : MODE_HOME[mode];
}

const MAX_VELOCITY = 3.2;
const VELOCITY_LERP = 0.16;
const VELOCITY_DECAY = 0.9;
const SCROLL_ACCUM_DECAY = 0.8;
const SCROLL_SENSITIVITY = 0.006;
const DRAG_REFERENCE_DISTANCE = 50;
const TRANSITION_LERP = 0.12;
const TRANSITION_EPSILON = 0.5;

const MODE_Z_BOUNDS: Record<LayoutMode, [number, number] | null> = {
  infinite: null,
  clustered: [18, 220],
  timeline: [14, 160]
};

const clamp = (velocity: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, velocity));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function createCameraMotion(initialMode: LayoutMode) {
  let mode = initialMode;
  const position = { ...MODE_HOME[mode] };
  const velocity = { x: 0, y: 0, z: 0 };
  const targetVelocity = { x: 0, y: 0, z: 0 };
  let scroll = 0;
  let destination: CameraTarget | null = null;

  function focus(nextMode: LayoutMode, target: CameraTarget) {
    mode = nextMode;
    destination = target;
    velocity.x = velocity.y = velocity.z = 0;
    targetVelocity.x = targetVelocity.y = targetVelocity.z = 0;
    scroll = 0;
  }

  function pan(dx: number, dy: number, sensitivity: number) {
    const factor = mode === 'infinite' ? sensitivity : (sensitivity * Math.abs(position.z)) / DRAG_REFERENCE_DISTANCE;
    targetVelocity.x -= dx * factor;
    targetVelocity.y += dy * factor;
  }

  function zoom(delta: number) {
    scroll += delta * SCROLL_SENSITIVITY;
  }

  function step(reducedMotion: boolean) {
    if (destination && mode === 'clustered' && (targetVelocity.x || targetVelocity.y || scroll)) destination = null;
    const target = destination;
    if (target) {
      const rate = reducedMotion ? 1 : TRANSITION_LERP;
      position.x = lerp(position.x, target.x, rate);
      position.y = lerp(position.y, target.y, rate);
      position.z = lerp(position.z, target.z, rate);
      const settled =
        Math.abs(position.x - target.x) < TRANSITION_EPSILON &&
        Math.abs(position.y - target.y) < TRANSITION_EPSILON &&
        Math.abs(position.z - target.z) < TRANSITION_EPSILON;
      if (settled) {
        position.x = target.x;
        position.y = target.y;
        position.z = target.z;
        destination = null;
      }
    } else {
      targetVelocity.z += scroll;
      scroll *= SCROLL_ACCUM_DECAY;

      targetVelocity.x = clamp(targetVelocity.x, -MAX_VELOCITY, MAX_VELOCITY);
      targetVelocity.y = clamp(targetVelocity.y, -MAX_VELOCITY, MAX_VELOCITY);
      targetVelocity.z = clamp(targetVelocity.z, -MAX_VELOCITY, MAX_VELOCITY);

      velocity.x = lerp(velocity.x, targetVelocity.x, VELOCITY_LERP);
      velocity.y = lerp(velocity.y, targetVelocity.y, VELOCITY_LERP);
      velocity.z = lerp(velocity.z, targetVelocity.z, VELOCITY_LERP);

      position.x += velocity.x;
      position.y += velocity.y;
      position.z += velocity.z;

      const bounds = MODE_Z_BOUNDS[mode];
      if (bounds) {
        const clamped = clamp(position.z, bounds[0], bounds[1]);
        if (clamped !== position.z) {
          position.z = clamped;
          velocity.z = 0;
          targetVelocity.z = 0;
        }
      }

      targetVelocity.x *= VELOCITY_DECAY;
      targetVelocity.y *= VELOCITY_DECAY;
      targetVelocity.z *= VELOCITY_DECAY;
    }

    return position;
  }

  return { focus, pan, zoom, step };
}
