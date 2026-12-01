import {
  ACESFilmicToneMapping,
  CanvasTexture,
  Frustum,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  Scene,
  SRGBColorSpace,
  type Texture,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { chunkKey, generateChunkLayouts } from '../../../src/components/moodboard/layouts/infinite';
import type { CardLayout, ChunkCoords } from '../../../src/components/moodboard/layouts/types';
import { calculateItemOpacity } from '../../../src/components/moodboard/utils/fading';
import { getPlayBadgeTexture } from '../../../src/components/moodboard/utils/playBadge';
import type { MoodboardItem } from '../../../src/types/moodboard';
import { attachCameraInput } from './camera-input.ts';
import { type Filter, imageProxyUrl, items, itemsById } from './cards.ts';

const chunkSize = 110;
const renderDistance = 2;
const filteredOpacity = 0.08;
const opacityThreshold = 0.01;
const initialChunk: ChunkCoords = { cx: 0, cy: 0, cz: 0 };

type CardMesh = Mesh<PlaneGeometry, MeshBasicMaterial>;

type Card = {
  item: MoodboardItem;
  layout: CardLayout;
  chunk: ChunkCoords;
  textureUrl: string;
  mesh?: CardMesh;
  badge?: CardMesh;
  opacity: number;
};

type Cover = {
  cards: Set<Card>;
  status: 'pending' | 'ready' | 'failed';
  texture?: CanvasTexture<ImageBitmap>;
};

export function mountRenderer(canvas: HTMLCanvasElement, initialFilter: Filter, onPick: (id: string) => void) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.toneMapping = ACESFilmicToneMapping;
  const scene = new Scene();
  const camera = new PerspectiveCamera(75, 1, 0.1, 1000);
  camera.position.set(0, 0, 50);

  const signalController = new AbortController();
  const { signal } = signalController;
  const covers = new Map<string, Cover>();
  const chunks = new Map<string, { coords: ChunkCoords; cards: Card[] }>();
  const meshes = new Map<CardMesh, Card>();
  const raycaster = new Raycaster();
  const pointer = new Vector2();
  const projected = new Vector3();
  const frustum = new Frustum();
  const viewProjection = new Matrix4();
  const badgeTexture = getPlayBadgeTexture()?.clone();
  let filter = initialFilter;
  let cameraChunk = initialChunk;
  let lastChunkUpdate = performance.now();
  let chunkUpdate: ReturnType<typeof setTimeout> | undefined;
  let keyboardLayoutId: string | undefined;
  const status = canvas.parentElement?.querySelector('output');

  function attachMesh(card: Card, texture: Texture) {
    const { layout } = card;
    const mesh = new Mesh(
      new PlaneGeometry(layout.width, layout.height),
      new MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, opacity: 0 }),
    );
    mesh.position.set(layout.x, layout.y, layout.z);
    mesh.rotation.set(layout.rotX, layout.rotY, layout.rotZ);
    mesh.scale.setScalar(matchesFilter(card) ? layout.scale : layout.scale * 0.8);
    card.mesh = mesh;
    if (card.item.youtubeId && badgeTexture) {
      const size = Math.min(layout.width, layout.height) * 0.28;
      const badge = new Mesh(
        new PlaneGeometry(size, size),
        new MeshBasicMaterial({ map: badgeTexture, transparent: true, depthWrite: false, opacity: 0 }),
      );
      badge.position.z = 0.01;
      mesh.add(badge);
      card.badge = badge;
    }
    meshes.set(mesh, card);
    scene.add(mesh);
  }

  async function loadCover(url: string, cover: Cover) {
    try {
      const response = await fetch(url, { signal });
      if (!response.ok || response.headers.has('X-Proxy-Fallback')) {
        cover.status = 'failed';
        return;
      }
      const bitmap = await createImageBitmap(await response.blob(), { imageOrientation: 'flipY' });
      if (typeof requestIdleCallback === 'function') {
        await new Promise<void>((resolve) => requestIdleCallback(() => resolve(), { timeout: 50 }));
      }
      if (signal.aborted) {
        bitmap.close();
        return;
      }
      const texture = new CanvasTexture(bitmap);
      texture.flipY = false;
      texture.colorSpace = SRGBColorSpace;
      cover.texture = texture;
      cover.status = 'ready';
      for (const card of cover.cards) attachMesh(card, texture);
    } catch {
      cover.status = 'failed';
    }
  }

  function addCard(layout: CardLayout, coords: ChunkCoords, item: MoodboardItem): Card {
    const textureUrl = imageProxyUrl(item);
    const card: Card = { item, layout, chunk: coords, textureUrl, opacity: 0 };
    const cover = covers.get(textureUrl);
    if (cover) {
      cover.cards.add(card);
      if (cover.texture) attachMesh(card, cover.texture);
    } else {
      const pending: Cover = { cards: new Set([card]), status: 'pending' };
      covers.set(textureUrl, pending);
      void loadCover(textureUrl, pending);
    }
    return card;
  }

  function detachCard(card: Card) {
    covers.get(card.textureUrl)?.cards.delete(card);
    if (!card.mesh) return;
    scene.remove(card.mesh);
    meshes.delete(card.mesh);
    card.mesh.geometry.dispose();
    card.mesh.material.dispose();
    card.badge?.geometry.dispose();
    card.badge?.material.dispose();
  }

  function updateChunks(coords: ChunkCoords) {
    for (let x = coords.cx - renderDistance; x <= coords.cx + renderDistance; x++) {
      for (let y = coords.cy - renderDistance; y <= coords.cy + renderDistance; y++) {
        for (let z = coords.cz - renderDistance; z <= coords.cz + renderDistance; z++) {
          const key = chunkKey(x, y, z);
          if (chunks.has(key)) continue;
          const chunk = { cx: x, cy: y, cz: z };
          const cards = generateChunkLayouts(x, y, z, items).flatMap((layout) => {
            const [id] = layout.id.split('-chunk-');
            const item = itemsById.get(id);
            return item ? [addCard(layout, chunk, item)] : [];
          });
          chunks.set(key, { coords: chunk, cards });
        }
      }
    }
    for (const [key, chunk] of chunks) {
      const distance = Math.max(
        Math.abs(chunk.coords.cx - coords.cx),
        Math.abs(chunk.coords.cy - coords.cy),
        Math.abs(chunk.coords.cz - coords.cz),
      );
      if (distance <= renderDistance + 1) continue;
      for (const card of chunk.cards) detachCard(card);
      chunks.delete(key);
    }
  }

  function matchesFilter(card: Card) {
    return filter === 'all' || card.item.contentType === filter;
  }

  function meshAt(clientX: number, clientY: number) {
    const bounds = canvas.getBoundingClientRect();
    pointer.set(
      ((clientX - bounds.left) / bounds.width) * 2 - 1,
      1 - ((clientY - bounds.top) / bounds.height) * 2,
    );
    raycaster.setFromCamera(pointer, camera);
    return raycaster.intersectObjects([...meshes.keys()], false).find(({ object }) => object.visible)?.object;
  }

  function projectedCards() {
    const bounds = canvas.getBoundingClientRect();
    return [...meshes].flatMap(([mesh, card]) => {
      if (!mesh.visible) return [];
      projected.copy(mesh.position).project(camera);
      if (Math.abs(projected.x) > 1 || Math.abs(projected.y) > 1 || Math.abs(projected.z) > 1) return [];
      const x = bounds.left + ((projected.x + 1) / 2) * bounds.width;
      const y = bounds.top + ((1 - projected.y) / 2) * bounds.height;
      return [{
        id: card.item.id,
        layoutId: card.layout.id,
        title: card.item.title,
        type: card.item.contentType,
        opacity: card.opacity,
        x,
        y,
        topPick: meshAt(x, y) === mesh,
      }];
    });
  }

  function onKeyboard(event: KeyboardEvent) {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter'].includes(event.key)) return;
    const candidates = projectedCards().filter((card) => card.topPick && (filter === 'all' || card.type === filter));
    if (!candidates.length) return;
    event.preventDefault();
    const index = candidates.findIndex((card) => card.layoutId === keyboardLayoutId);
    if (event.key === 'Enter') {
      onPick(candidates[Math.max(0, index)].id);
      return;
    }
    const step = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1;
    const next = candidates[(Math.max(index, step === 1 ? -1 : 0) + step + candidates.length) % candidates.length];
    keyboardLayoutId = next.layoutId;
    if (status) status.value = next.title;
  }

  const updateCamera = attachCameraInput(canvas, camera, (x, y) => {
    const mesh = meshAt(x, y);
    const item = mesh instanceof Mesh ? meshes.get(mesh)?.item : undefined;
    if (item) onPick(item.id);
  }, onKeyboard, signal);

  function resize() {
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    renderer.setPixelRatio(Math.min(2, Math.max(1, window.devicePixelRatio)));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  function frame(time: number) {
    updateCamera();
    const { x, y, z } = camera.position;
    const cx = Math.floor(x / chunkSize);
    const cy = Math.floor(y / chunkSize);
    const cz = Math.floor(z / chunkSize);
    if (cx !== cameraChunk.cx || cy !== cameraChunk.cy || cz !== cameraChunk.cz) {
      cameraChunk = { cx, cy, cz };
      clearTimeout(chunkUpdate);
      chunkUpdate = setTimeout(() => {
        updateChunks(cameraChunk);
        lastChunkUpdate = performance.now();
      }, time - lastChunkUpdate < 200 ? 400 : 100);
    }

    for (const [mesh, card] of meshes) {
      const matches = matchesFilter(card);
      const opacity = matches ? calculateItemOpacity(card.chunk, card.layout.z, cameraChunk, z, 1) : filteredOpacity;
      const targetScale = card.layout.scale * (matches ? 1 : 0.8);
      card.opacity = opacity < opacityThreshold && card.opacity < opacityThreshold
        ? 0
        : card.opacity + (opacity - card.opacity) * 0.18;
      const isOpaque = card.opacity > 0.99;
      mesh.material.opacity = isOpaque ? 1 : card.opacity;
      mesh.material.depthWrite = isOpaque;
      mesh.scale.setScalar(mesh.scale.x + (targetScale - mesh.scale.x) * 0.18);
      mesh.visible = card.opacity > opacityThreshold;
      if (card.badge) card.badge.material.opacity = mesh.material.opacity;
    }
    renderer.render(scene, camera);
  }

  function stats() {
    viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(viewProjection);
    const intersecting = [...meshes.keys()].filter((mesh) => frustum.intersectsObject(mesh));
    const coverStats = [...covers.values()];
    return {
      camera: { x: camera.position.x, y: camera.position.y, z: camera.position.z },
      chunkCount: chunks.size,
      placements: [...chunks.values()].reduce((count, chunk) => count + chunk.cards.length, 0),
      loadedMeshes: meshes.size,
      inFrustum: intersecting.length,
      visibleInFrustum: intersecting.filter((mesh) => mesh.visible).length,
      textureSuccesses: coverStats.filter((cover) => cover.status === 'ready').length,
      textureFailures: coverStats.filter((cover) => cover.status === 'failed').length,
      texturesPending: coverStats.filter((cover) => cover.status === 'pending').length,
      draws: renderer.info.render.calls,
    };
  }

  resize();
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvas);
  updateChunks(cameraChunk);
  renderer.setAnimationLoop(frame);

  const inspect = { stats, projectedCards };
  const inspectKey = '__moodboardPreview';
  if (import.meta.env.DEV && new URLSearchParams(location.search).get('inspect') === '1') {
    window[inspectKey] = inspect;
  }

  return {
    setFilter(next: Filter) {
      if (filter === next) return;
      filter = next;
      keyboardLayoutId = undefined;
      if (status) status.value = '';
    },
    dispose() {
      if (import.meta.env.DEV && window[inspectKey] === inspect) delete window[inspectKey];
      signalController.abort();
      clearTimeout(chunkUpdate);
      resizeObserver.disconnect();
      renderer.setAnimationLoop(null);
      for (const chunk of chunks.values()) for (const card of chunk.cards) detachCard(card);
      for (const { texture } of covers.values()) {
        texture?.dispose();
        texture?.image.close();
      }
      badgeTexture?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}

declare global {
  interface Window {
    __moodboardPreview?: {
      stats: () => {
        camera: { x: number; y: number; z: number };
        chunkCount: number;
        placements: number;
        loadedMeshes: number;
        inFrustum: number;
        visibleInFrustum: number;
        textureSuccesses: number;
        textureFailures: number;
        texturesPending: number;
        draws: number;
      };
      projectedCards: () => Array<{
        id: string;
        layoutId: string;
        title: string;
        type: string;
        opacity: number;
        x: number;
        y: number;
        topPick: boolean;
      }>;
    };
  }
}
