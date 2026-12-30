import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { $activeFilter, clearFilter, getBoardState } from '../src/components/moodboard/stores.ts';

test('an empty adapter result takes precedence over the filter', async () => {
  // Supply a manifest with no usable covers without touching the checked-in file.
  const hooks = registerHooks({
    load(url, context, nextLoad) {
      if (url.endsWith('/raindrop-collection.json')) {
        return { format: 'module', shortCircuit: true, source: 'export default [{ _id: 1, cover: "" }]' };
      }
      return nextLoad(url, context);
    },
  });
  try {
    const { getMoodboardItems } = await import('../src/components/moodboard/data-adapter.ts');
    const items = getMoodboardItems();
    assert.deepEqual(items, []);
    assert.equal(getBoardState(items, 'all'), 'empty');
    assert.equal(getBoardState(items, 'gif'), 'empty');
  } finally {
    hooks.deregister();
  }
});

test('clearing a filter with no matches restores the board', () => {
  const items = [{ contentType: 'image' }];
  assert.equal(getBoardState(items, 'image'), 'ready');
  $activeFilter.set('gif');
  assert.equal(getBoardState(items, $activeFilter.get()), 'no-matches');
  clearFilter();
  assert.equal($activeFilter.get(), 'all');
  assert.equal(getBoardState(items, $activeFilter.get()), 'ready');
});
