import assert from 'node:assert/strict';
import test from 'node:test';

import { cameraTarget, createCameraMotion } from '../src/components/moodboard/camera.ts';
import { clusterCenters } from '../src/components/moodboard/layouts/clustered.ts';

const clustered = (filter) => cameraTarget('clustered', 'ready', filter);

function settle(motion) {
  for (let frame = 0; frame < 100; frame++) motion.step(false);
  return motion.step(false);
}

test('matching filters have stable targets and clearing a no-match resets a panned board', () => {
  for (const filter of ['image', 'gif', 'video', 'link']) {
    assert.equal(clustered(filter), clustered(filter));
    assert.deepEqual(clustered(filter), { ...clusterCenters[filter], z: 55 });
  }
  const noMatches = cameraTarget('clustered', 'no-matches', 'gif');
  assert.deepEqual(noMatches, { x: 0, y: 0, z: 95 });
  assert.notEqual(noMatches, clustered('all'));
  assert.deepEqual(clustered('all'), noMatches);
});

test('zero movement allows focus to settle, while drag or zoom takes control mid-flight', () => {
  for (const input of ['none', 'drag', 'zoom']) {
    const motion = createCameraMotion('clustered');
    motion.focus('clustered', clustered('image'));
    const { y, z } = motion.step(false);
    assert.ok(y < 0 && y > -40);
    motion.pan(input === 'drag' ? 30 : 0, 0, 0.025);
    motion.zoom(input === 'zoom' ? 100 : 0);
    const result = settle(motion);
    if (input === 'none') {
      assert.deepEqual(result, clustered('image'));
    } else {
      assert.equal(result.y, y);
      if (input === 'drag') assert.ok(result.x < -1);
      if (input === 'zoom') assert.ok(result.z > z);
    }
  }
});

test('new selections reset inertia and queued input, including a rapid return to all', () => {
  const motion = createCameraMotion('clustered');
  motion.pan(40, 20, 0.02);
  motion.zoom(200);
  motion.step(false);
  motion.focus('clustered', clustered('image'));
  motion.step(false);
  motion.focus('clustered', clustered('video'));
  motion.pan(30, 30, 0.025);
  motion.zoom(-100);
  motion.focus('clustered', clustered('link'));
  assert.deepEqual(settle(motion), clustered('link'));
  motion.focus('clustered', clustered('video'));
  motion.step(false);
  motion.focus('clustered', clustered('all'));
  assert.deepEqual(settle(motion), { x: 0, y: 0, z: 95 });
});

test('reduced motion snaps pending focus without replaying it after manual pan', () => {
  const motion = createCameraMotion('clustered');
  motion.focus('clustered', clustered('link'));
  motion.step(false);
  assert.deepEqual(motion.step(true), clustered('link'));
  motion.pan(25, 0, 0.02);
  assert.ok(motion.step(true).x < 40);
  assert.ok(settle(motion).x < 39);
});

test('timeline and infinite filters keep a stable home and preserve queued pan during mode changes', () => {
  for (const mode of ['timeline', 'infinite']) {
    const home = cameraTarget(mode, 'ready', 'all');
    assert.equal(cameraTarget(mode, 'ready', 'image'), home);
    assert.equal(cameraTarget(mode, 'no-matches', 'gif'), home);
    const motion = createCameraMotion('clustered');
    motion.focus(mode, home);
    motion.pan(20, 0, 0.025);
    assert.equal(motion.step(false).x, 0);
    const result = settle(motion);
    assert.ok(result.x < 0);
    assert.equal(result.z, mode === 'timeline' ? 45 : 50);
  }
});
