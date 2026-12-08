import { animated, useSpring } from '@react-spring/three';
import { Suspense, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { CanvasTexture, SRGBColorSpace, Texture } from 'three';
import type * as THREE from 'three';
import type { CardLayout, ChunkCoords } from './layouts/types';
import { getPlayBadgeTexture } from './utils/playBadge';

export type CardEntry = {
  layoutId: string;
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  badgeMaterial: THREE.MeshBasicMaterial | null;
  opacity: number;
  chunkCoords: ChunkCoords;
  layout: CardLayout;
  filterMatch: boolean;
};

interface CardMeshProps {
  layout: CardLayout;
  imageUrl: string;
  onClick: () => void;
  filterMatch: boolean;
  layoutId: string;
  registry: Map<string, CardEntry>;
  youtubeId?: string;
}

// Global texture cache to share textures across cards with same image
const ORIGIN_CHUNK: ChunkCoords = { cx: 0, cy: 0, cz: 0 };

const textureCache = new Map<string, Texture>();
const loadingCache = new Map<string, Promise<Texture>>();
const errorCache = new Set<string>();

async function loadTextureOffthread(url: string): Promise<Texture> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`proxy ${res.status}`);
  const fallback = res.headers.get('X-Proxy-Fallback');
  if (fallback) throw new Error(`proxy fallback: ${fallback}`);
  const blob = await res.blob();
  const bitmap = await createImageBitmap(blob, { imageOrientation: 'flipY' });
  const texture = new CanvasTexture(bitmap);
  texture.flipY = false;
  texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function sharedTexture(url: string): Promise<Texture> {
  const cached = textureCache.get(url);
  if (cached) return Promise.resolve(cached);
  const pending = loadingCache.get(url);
  if (pending) return pending;

  // The shared request can outlive any one Card or canvas layout.
  const load = async () => {
    try {
      const texture = await loadTextureOffthread(url);
      await new Promise<void>((resolve) => {
        if (typeof requestIdleCallback === 'undefined') {
          setTimeout(resolve, 0);
        } else {
          requestIdleCallback(() => resolve(), { timeout: 50 });
        }
      });
      textureCache.set(url, texture);
      return texture;
    } catch (error) {
      errorCache.add(url);
      throw error;
    } finally {
      loadingCache.delete(url);
    }
  };
  const request = load();
  loadingCache.set(url, request);
  return request;
}

function CardMeshInner({
  layout,
  imageUrl,
  onClick,
  filterMatch,
  layoutId,
  registry,
  youtubeId,
}: CardMeshProps) {
  const [texture, setTexture] = useState<Texture | null>(() => textureCache.get(imageUrl) || null);
  const [hasError, setHasError] = useState(() => errorCache.has(imageUrl));
  const meshRef = useRef<THREE.Mesh>(null);
  const materialRef = useRef<THREE.MeshBasicMaterial>(null);
  const badgeMaterialRef = useRef<THREE.MeshBasicMaterial>(null);

  useEffect(() => {
    if (errorCache.has(imageUrl)) return;
    let cancelled = false;

    const load = async () => {
      try {
        const loaded = await sharedTexture(imageUrl);
        if (!cancelled) setTexture(loaded);
      } catch {
        if (!cancelled) setHasError(true);
      }
    };
    void load();

    // Textures are NOT disposed here: they are shared across cards via
    // textureCache and persist for reuse.
    return () => {
      cancelled = true;
    };
  }, [imageUrl]);

  const chunkCoords = layout.chunk ?? ORIGIN_CHUNK;

  const finalScale = filterMatch ? layout.scale : layout.scale * 0.8;

  // Memoize spring config to avoid retargeting when values haven't changed
  const springConfig = useMemo(() => ({
    posX: layout.x,
    posY: layout.y,
    posZ: layout.z,
    // Scalars, not a tuple: a tuple spring doesn't type-check as an Euler.
    rotX: layout.rotX,
    rotY: layout.rotY,
    rotZ: layout.rotZ,
    scale: finalScale,
    config: { tension: 170, friction: 26, precision: 0.01 },
  }), [layout.x, layout.y, layout.z, layout.rotX, layout.rotY, layout.rotZ, finalScale]);

  const spring = useSpring(springConfig);

  // Reads the latest props without making them dependencies: re-registering
  // on every layout or filter change would reset the entry's opacity. The
  // effect below keeps those fields current instead.
  const currentFields = useEffectEvent(() => ({ chunkCoords, layout, filterMatch }));

  useEffect(() => {
    if (!texture || !meshRef.current || !materialRef.current) return;

    registry.set(layoutId, {
      layoutId,
      mesh: meshRef.current,
      material: materialRef.current,
      badgeMaterial: badgeMaterialRef.current,
      opacity: registry.get(layoutId)?.opacity ?? 0,
      ...currentFields(),
    });

    return () => {
      registry.delete(layoutId);
    };
    // `texture` is load-bearing: the mesh only mounts once its texture has
    // loaded (the component renders null before), so refs are null until then.
  }, [layoutId, registry, texture]);

  useEffect(() => {
    const entry = registry.get(layoutId);
    if (entry) {
      entry.filterMatch = filterMatch;
      entry.layout = layout;
      entry.chunkCoords = chunkCoords;
    }
  }, [filterMatch, layout, chunkCoords, layoutId, registry]);

  if (hasError || !texture) {
    return null;
  }

  const badgeTexture = youtubeId ? getPlayBadgeTexture() : null;
  const badgeSize = Math.min(layout.width, layout.height) * 0.28;

  return (
    <animated.mesh
      ref={meshRef}
      position-x={spring.posX}
      position-y={spring.posY}
      position-z={spring.posZ}
      rotation-x={spring.rotX}
      rotation-y={spring.rotY}
      rotation-z={spring.rotZ}
      scale={spring.scale}
      onClick={onClick}
      onPointerOver={() => { document.body.style.cursor = 'pointer'; }}
      onPointerOut={() => { document.body.style.cursor = 'default'; }}
    >
      <planeGeometry args={[layout.width, layout.height]} />
      <meshBasicMaterial
        ref={materialRef}
        map={texture}
        transparent
        opacity={0}
        depthWrite={false}
      />
      {badgeTexture && (
        <mesh position={[0, 0, 0.01]}>
          <planeGeometry args={[badgeSize, badgeSize]} />
          <meshBasicMaterial
            ref={badgeMaterialRef}
            map={badgeTexture}
            transparent
            opacity={0}
            depthWrite={false}
          />
        </mesh>
      )}
    </animated.mesh>
  );
}

export default function CardMesh(props: CardMeshProps) {
  return (
    <Suspense fallback={null}>
      <CardMeshInner key={props.imageUrl} {...props} />
    </Suspense>
  );
}
