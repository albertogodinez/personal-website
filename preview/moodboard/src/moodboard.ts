import { Mount, UiSchema } from '@effect/ui';
import { Html, HtmlSubscription } from '@effect/ui/html';
import { Effect, Queue, Schema, Stream } from 'effect';
import { imageProxyUrl, itemsById } from './cards.ts';
import { mountRenderer } from './renderer.ts';

const ActiveFilter = Schema.Literals(['all', 'image']);
const CanvasMessage = UiSchema.TaggedEnum({ PickedCard: { cardId: Schema.String } });
export const CanvasEvent = UiSchema.TaggedEnum({ PickedCard: { cardId: Schema.String } });

export const AttachCanvas = Mount.makeStream(
  'AttachMoodboardCanvas',
  { args: { activeFilter: ActiveFilter } },
  (canvas: HTMLCanvasElement, { activeFilter }, changes) =>
    Stream.callback<string>(Effect.fnUntraced(function* (queue) {
      const renderer = yield* Effect.acquireRelease(
        Effect.sync(() => mountRenderer(canvas, activeFilter, (id) => {
          Queue.offerUnsafe(queue, id);
        })),
        (mounted) => Effect.sync(() => mounted.dispose()),
      );
      yield* Stream.runForEach(changes, ({ activeFilter: next }) =>
        Effect.sync(() => renderer.setFilter(next))).pipe(Effect.forkScoped);
    })),
);

export const MoodboardCanvas = Html.component({
  name: 'MoodboardCanvas',
  props: Schema.Struct({ activeFilter: ActiveFilter }),
  model: Schema.Null,
  message: CanvasMessage,
  events: CanvasEvent,
}).make({
  init: () => null,
  update: {
    PickedCard: ($, { cardId }) => $.emit(CanvasEvent.PickedCard({ cardId })),
  },
  view: (h) =>
    h.div.attr('id', 'moodboard-canvas-root').children(
      h.canvas.attr('tabindex', '0').attr('aria-label', 'Moodboard Cards. Use arrow keys to browse and Enter to inspect.')
        .onMount(AttachCanvas({ activeFilter: h.props.activeFilter }).pipe(
          Mount.map((cardId) => CanvasMessage.PickedCard({ cardId })),
        ))
        .children('Moodboard Cards'),
      h.output.attr('class', 'keyboard-card').attr('aria-live', 'polite'),
    ),
});

export const MoodboardMessage = UiSchema.TaggedEnum({
  SetFilter: { activeFilter: ActiveFilter },
  CanvasPicked: { cardId: Schema.String },
  ClickedClose: {},
  PressedEscape: {},
});

export const Moodboard = Html.component({
  name: 'Moodboard',
  model: Schema.Struct({
    activeFilter: ActiveFilter,
    selectedCardId: Schema.NullOr(Schema.String),
  }),
  message: MoodboardMessage,
}).make({
  init: () => ({ activeFilter: 'all', selectedCardId: null }),
  update: {
    SetFilter: ($, { activeFilter }) => $.evolve({ activeFilter }),
    CanvasPicked: ($, { cardId }) => $.evolve({ selectedCardId: itemsById.has(cardId) ? cardId : null }),
    ClickedClose: ($) => $.evolve({ selectedCardId: null }),
    PressedEscape: ($) => $.evolve({ selectedCardId: null }),
  },
  subscriptions: ({ model }) => [
    model.selectedCardId !== null && HtmlSubscription.shortcuts([{
      key: 'Escape',
      whileModal: true,
      message: MoodboardMessage.PressedEscape(),
    }]),
  ],
  view: (h, model) => {
    const item = model.selectedCardId === null ? undefined : itemsById.get(model.selectedCardId);
    return h.main(
      MoodboardCanvas(h, {
        props: { activeFilter: model.activeFilter },
        onEmit: { PickedCard: ({ cardId }) => MoodboardMessage.CanvasPicked({ cardId }) },
        fallback: () => h.p.attr('role', 'status').children('The moodboard needs WebGL.'),
      }),
      h.div.attr('class', 'moodboard-chrome preview-filters').children(
        h.div.attr('class', 'glass-ui').attr('role', 'group').attr('aria-label', 'Filter Cards').children(
          ActiveFilter.literals.map((activeFilter) =>
            h.button.attr('type', 'button')
              .attr('class', model.activeFilter === activeFilter ? 'active' : '')
              .attr('aria-pressed', model.activeFilter === activeFilter ? 'true' : 'false')
              .on('click', MoodboardMessage.SetFilter({ activeFilter }))
              .children(activeFilter)),
        ),
      ),
      h.div.attr('class', 'moodboard-chrome preview-hints').children(
        h.p('drag to pan'),
        h.p('scroll to zoom'),
        h.p('click to inspect'),
      ),
      item && h.dialog.attr('class', 'preview-dialog detail-overlay')
        .attr('aria-labelledby', 'detail-overlay-title')
        .attr('data-card-id', item.id)
        .modal(true)
        .on('cancel', MoodboardMessage.PressedEscape(), { preventDefault: true })
        .children(
          h.button.attr('type', 'button').attr('class', 'close-button').attr('aria-label', 'Close')
            .on('click', MoodboardMessage.ClickedClose()).children('×'),
          h.div.attr('class', 'detail-content').children(
            h.div.attr('class', 'detail-media').children(
              h.img.attr('src', imageProxyUrl(item)).attr('alt', item.title),
            ),
            h.div.attr('class', 'detail-info').children(
              h.div.attr('class', 'detail-meta').children(
                h.span.attr('class', 'detail-id').children(item.id),
                h.span.attr('class', 'detail-category').children(item.contentType),
              ),
              h.h2.attr('class', 'detail-title').attr('id', 'detail-overlay-title').children(item.title),
              item.description && h.p.attr('class', 'detail-description').children(item.description),
            ),
          ),
        ),
    );
  },
});
