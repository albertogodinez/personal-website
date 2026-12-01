import { HtmlLocator, HtmlScene } from '@effect/ui/html/testing';
import { Story } from '@effect/ui/testing';
import { Effect, Schema } from 'effect';
import { expect, test } from 'vitest';
import { CanvasEvent, Moodboard, MoodboardCanvas, MoodboardMessage } from './moodboard.ts';
import recorded from './selection-replay.json';

const messages = Schema.decodeUnknownSync(Schema.Tuple([
  MoodboardMessage.cases.SetFilter,
  MoodboardMessage.cases.CanvasPicked,
  MoodboardMessage.cases.PressedEscape,
  MoodboardMessage.cases.CanvasPicked,
  MoodboardMessage.cases.ClickedClose,
]))(recorded);

const [filter, imagePick, escape, linkPick, close] = messages;
const imageId = 'raindrop:896647198';
const linkId = 'raindrop:370304615';
const dialog = HtmlLocator.role('dialog');

test('Story replays the captured filter, picks and dismissals', () =>
  Effect.gen(function* () {
    const story = yield* Story.make(Moodboard, {});
    story.send(filter);
    expect(story.model.activeFilter).toBe('image');
    story.send(imagePick);
    expect(story.model.selectedCardId).toBe(imageId);
    story.send(escape);
    expect(story.model.selectedCardId).toBeNull();
    story.send(linkPick);
    expect(story.model.selectedCardId).toBe(linkId);
    story.send(close);
    expect(story.model.selectedCardId).toBeNull();
  }).pipe(Effect.scoped, Effect.runPromise));

test('Scene shows each recorded Card title and closes through Escape and Close', () =>
  Effect.gen(function* () {
    const scene = yield* HtmlScene.make(Moodboard, {});
    scene.click(HtmlLocator.role('button', { name: filter.activeFilter }));
    scene.childEmit(MoodboardCanvas, CanvasEvent.PickedCard({ cardId: imagePick.cardId }));
    scene.expect(dialog).toHaveAccessibleName('multiscreen');
    scene.fireDocument('keydown', { key: 'Escape' }).expectDefaultPrevented();
    scene.expect(dialog).toBeAbsent();
    scene.childEmit(MoodboardCanvas, CanvasEvent.PickedCard({ cardId: linkPick.cardId }));
    scene.expect(dialog).toHaveAccessibleName('Archillect on Twitter');
    scene.click(HtmlLocator.role('button', { name: 'Close' }));
    scene.expect(dialog).toBeAbsent();
  }).pipe(Effect.scoped, Effect.runPromise));
