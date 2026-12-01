import { type PerspectiveCamera, Vector3 } from 'three';

const dragThreshold = 4;
const maxVelocity = 3.2;
const dragSensitivity = 0.025;
const touchDragSensitivity = 0.02;
const scrollSensitivity = 0.006;
const velocityLerp = 0.16;
const velocityDecay = 0.9;
const scrollDecay = 0.8;

export function attachCameraInput(
  canvas: HTMLCanvasElement,
  camera: PerspectiveCamera,
  onPick: (x: number, y: number) => void,
  onKeyboard: (event: KeyboardEvent) => void,
  signal: AbortSignal,
) {
  const velocity = new Vector3();
  const targetVelocity = new Vector3();
  const touches = new Map<number, PointerEvent>();
  let drag: { id: number; x: number; y: number; distance: number } | null = null;
  let scroll = 0;
  let lastPinchDistance = 0;

  function onPointerDown(event: PointerEvent) {
    if (event.button !== 0) return;
    if (event.isTrusted) canvas.setPointerCapture(event.pointerId);
    canvas.focus({ preventScroll: true });
    if (event.pointerType === 'touch') {
      touches.set(event.pointerId, event);
      if (touches.size > 1) {
        drag = null;
        lastPinchDistance = pinchDistance();
        return;
      }
    }
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, distance: 0 };
    canvas.dataset.dragging = 'true';
  }

  function pinchDistance() {
    const [first, second] = touches.values();
    return first && second ? Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY) : 0;
  }

  function onPointerMove(event: PointerEvent) {
    if (touches.has(event.pointerId)) touches.set(event.pointerId, event);
    if (touches.size > 1) {
      const distance = pinchDistance();
      scroll += (lastPinchDistance - distance) * scrollSensitivity;
      lastPinchDistance = distance;
      return;
    }
    if (drag?.id !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    const sensitivity = event.pointerType === 'touch' ? touchDragSensitivity : dragSensitivity;
    drag.distance += Math.hypot(dx, dy);
    drag.x = event.clientX;
    drag.y = event.clientY;
    targetVelocity.x -= dx * sensitivity;
    targetVelocity.y += dy * sensitivity;
  }

  function endPointer(event: PointerEvent) {
    touches.delete(event.pointerId);
    if (drag?.id === event.pointerId) {
      if (event.type === 'pointerup' && drag.distance <= dragThreshold) onPick(event.clientX, event.clientY);
      drag = null;
    }
    if (touches.size === 0) delete canvas.dataset.dragging;
  }

  canvas.addEventListener('pointerdown', onPointerDown, { signal });
  canvas.addEventListener('pointermove', onPointerMove, { signal });
  canvas.addEventListener('pointerup', endPointer, { signal });
  canvas.addEventListener('pointercancel', endPointer, { signal });
  canvas.addEventListener('lostpointercapture', endPointer, { signal });
  canvas.addEventListener('keydown', onKeyboard, { signal });
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    scroll += event.deltaY * scrollSensitivity;
  }, { signal, passive: false });

  return () => {
    targetVelocity.z += scroll;
    scroll *= scrollDecay;
    targetVelocity.clampScalar(-maxVelocity, maxVelocity);
    velocity.lerp(targetVelocity, velocityLerp);
    camera.position.add(velocity);
    targetVelocity.multiplyScalar(velocityDecay);
  };
}
