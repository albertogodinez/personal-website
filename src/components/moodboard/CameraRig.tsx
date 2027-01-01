import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { type CameraTarget, createCameraMotion } from './camera';
import { $cameraChunk, $cameraPosition, type LayoutMode } from './stores';

const CHUNK_SIZE = 110;
const DRAG_SENSITIVITY = 0.025;
const TOUCH_DRAG_SENSITIVITY = 0.02;

interface CameraRigProps {
  mode: LayoutMode;
  target: CameraTarget;
  reducedMotion: boolean;
}

export default function CameraRig({ mode, target, reducedMotion }: CameraRigProps) {
  const { camera, gl } = useThree();
  const [motion] = useState(() => createCameraMotion(mode));
  const isDragging = useRef(false);
  const lastPointer = useRef({ x: 0, y: 0 });
  const lastTouchDist = useRef(0);
  const lastChunk = useRef({ cx: 0, cy: 0, cz: 0 });

  useLayoutEffect(() => {
    motion.focus(mode, target);
  }, [motion, mode, target]);

  useEffect(() => {
    // The resting `grab` cursor is set on the Canvas wrapper in
    // MoodboardCanvas; these handlers only swap it while dragging.
    const canvas = gl.domElement;

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      isDragging.current = true;
      lastPointer.current = { x: e.clientX, y: e.clientY };
      canvas.style.cursor = 'grabbing';
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging.current || e.pointerType === 'touch') return;
      motion.pan(e.clientX - lastPointer.current.x, e.clientY - lastPointer.current.y, DRAG_SENSITIVITY);
      lastPointer.current = { x: e.clientX, y: e.clientY };
    };

    const onPointerUp = () => {
      isDragging.current = false;
      canvas.style.cursor = 'grab';
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      motion.zoom(e.deltaY);
    };

    const touchDistance = (touches: TouchList) => {
      if (touches.length < 2) return 0;
      return Math.hypot(touches[1].clientX - touches[0].clientX, touches[1].clientY - touches[0].clientY);
    };

    const onTouchStart = (e: TouchEvent) => {
      lastTouchDist.current = touchDistance(e.touches);
      if (e.touches.length === 1) {
        lastPointer.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      e.preventDefault();
      if (e.touches.length === 1) {
        const touch = e.touches[0];
        motion.pan(
          touch.clientX - lastPointer.current.x,
          touch.clientY - lastPointer.current.y,
          TOUCH_DRAG_SENSITIVITY
        );
        lastPointer.current = { x: touch.clientX, y: touch.clientY };
      } else if (e.touches.length === 2 && lastTouchDist.current > 0) {
        const dist = touchDistance(e.touches);
        motion.zoom(lastTouchDist.current - dist);
        lastTouchDist.current = dist;
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      lastTouchDist.current = touchDistance(e.touches);
      if (e.touches.length === 1) {
        lastPointer.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      }
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('touchstart', onTouchStart, { passive: true });
    canvas.addEventListener('touchmove', onTouchMove, { passive: false });
    canvas.addEventListener('touchend', onTouchEnd, { passive: true });

    return () => {
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('touchstart', onTouchStart);
      canvas.removeEventListener('touchmove', onTouchMove);
      canvas.removeEventListener('touchend', onTouchEnd);
    };
  }, [gl, motion]);

  useFrame(() => {
    const p = motion.step(reducedMotion);
    camera.position.set(p.x, p.y, p.z);

    const cx = Math.floor(p.x / CHUNK_SIZE);
    const cy = Math.floor(p.y / CHUNK_SIZE);
    const cz = Math.floor(p.z / CHUNK_SIZE);

    if (cx !== lastChunk.current.cx || cy !== lastChunk.current.cy || cz !== lastChunk.current.cz) {
      lastChunk.current = { cx, cy, cz };
      $cameraChunk.set({ cx, cy, cz });
    }

    $cameraPosition.set({ x: p.x, y: p.y, z: p.z });
  });

  return null;
}
