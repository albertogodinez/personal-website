import { BrowserHost } from '@effect/ui/html';
import { Effect, Layer } from 'effect';
import '../../../src/styles/moodboard-canvas.css';
import './preview.css';
import { Moodboard } from './moodboard.ts';

const app = document.getElementById('app');
if (app) Layer.launch(BrowserHost.mount(Moodboard, {}, app)).pipe(Effect.runFork);
