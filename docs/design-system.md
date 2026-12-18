# Strength AI design system

[DESIGN.md](../DESIGN.md) is the Obsidian Kinetic export from Stitch. The shared tokens in [src/styles.css](../src/styles.css) define the app and Storybook theme. The Foundations stories show these values in context.

| Role        | Tokens and usage                                                                                                                                                                                                                                 |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Surface     | Use `obsidian` for page backgrounds, `panel` for grouped content, `elevated` and `overlay` for controls, and `selected` for pressed or active states. Workout execution uses `execution-panel` and `execution-control` for its neutral surfaces. |
| Boundaries  | Choose `edge`, `edge-panel`, or `edge-strong` according to the surface. Use visible labels or icons alongside selected and status colors.                                                                                                        |
| Text        | Use Manrope, `body-text` or `bright-text` for content, and `secondary-text` for supporting details. Use `section-label` for compact uppercase headings and tabular figures for weights, reps, and timers.                                        |
| Interaction | Use `mint` with `on-mint` for the primary action, `ring` for keyboard focus, and `danger-text` for error copy. The shadcn semantic utilities resolve against the same palette.                                                                   |

Use the local `Button` for actions, with `asChild` for links and `icon-touch` for a 44 px named icon control. Reserve the mint action for the main next step. Workout actions use their larger, full-width treatment. Keep footer positioning and safe-area padding with the feature, and check that focused inputs and actions remain reachable together at short heights.

Use `ProgramDisclosure` for expandable program sections. It uses native details and summary elements for keyboard operation. Use `WorkoutEditorHeader` on the on-demand generator and preview. It preserves their distinct heading hierarchy and back-link labels.

The shipped screens cover all 12 Stitch references. Feedback records fatigue and free-form notes. The generator offers Strength, Hypertrophy, and Mixed focus. Active Program displays the real schedule and progression data. During rest, the primary action points to the actual next set. The app also provides offline, sync, and error states for the real workflows.

Keep page stories under their feature groups. Use fixed sample data and injected callbacks. Use the app header and a static sync message where they affect layout. Review the narrow phone, mobile, and desktop viewports for changes to reusable controls.
