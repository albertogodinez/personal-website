import { fileURLToPath } from 'node:url';
import { defineConfig, type UserConfig } from 'vite';

export default defineConfig(async ({ command, isPreview }): Promise<UserConfig> => {
  const plugins =
    command === 'serve' && !isPreview && process.env.MOODBOARD_DEVTOOLS === '1'
      ? [(await import('@effect/ui-devtools/node')).DevToolsVite.plugin({
          hot: false,
          dispatch: true,
          fields: ['cardId', 'activeFilter'],
          overlay: { position: 'TopRight', webMcp: false },
        })]
      : [];
  return {
    plugins,
    publicDir: false,
    resolve: { dedupe: ['three'] },
    server: {
      fs: { allow: [fileURLToPath(new URL('../../', import.meta.url))] },
      proxy: {
        '/api/proxy-image': process.env.MOODBOARD_IMAGE_ORIGIN ?? 'http://127.0.0.1:4381',
      },
    },
  };
});
