# Jhola design system

The shared design tokens live in `src/styles/tokens.css` and are mapped into Tailwind CSS 4. Use these tokens as the source of truth; do not introduce new one-off colors, font sizes, spacing, or radii for shared UI.

## Tokens

| Token | Value | Use |
| --- | --- | --- |
| `--color-bg` | `#FFF6F5` | Page background |
| `--color-surface` | `#FFFFFF` | Cards and fields |
| `--color-text` | `#3B1F3A` | Main text |
| `--color-primary` | `#B4235A` | Primary actions |
| `--color-primary-edge` | `#6E1236` | Primary button edge |
| `--color-highlight` | `#FFD666` | Active tab |
| `--color-success` | `#A8E6CB` | Settled money |
| `--color-memory` | `#FF9AAB` | Memory/photo surfaces |
| `--color-border` | `#EBC9D3` | Card borders and separators |
| `--color-border-strong` | `#A8718A` | Text field borders |
| `--font-heading` | Baloo 2 | Headings, weights 600 and 700 |
| `--font-body` | Nunito | Body, weights 400 and 700 |
| `--text-body` | `1rem` | Body text |
| `--text-h3` | `1.375rem` | H3 |
| `--text-h2` | `1.875rem` | H2 |
| `--text-h1` | `3rem` | H1 |
| `--space-1` to `--space-4` | `8px`, `16px`, `24px`, `32px` | Spacing scale |
| `--radius-input` | `12px` | Inputs |
| `--radius-card` | `20px` | Cards |
| `--radius-pill` | `999px` | Pill buttons and tabs |

## Components

- **Button**: use the `systemPrimary` variant for the main action, `systemSecondary` for a lower-emphasis action, and `systemDestructive` for a destructive action. Use `loading` while the action is pending and `disabled` when unavailable. Buttons are at least 44px tall.
- **Card**: use `variant="system"` for a surface with token border, radius, and text color.
- **TextField**: always provide a visible `label`; pass `error` to show an associated error message.
- **TabPill**: set `active` for the selected tab. Active tabs use the highlight color and underline.
- **ListRow**: use `label` and `value` for a content/value row with a dashed divider.

All clickable elements need a visible focus outline and a minimum 44px target. Google Fonts for Baloo 2 and Nunito are loaded by `index.html`.

## UI rules

- No gradients, glass effects, or emoji.
- Do not use three identical feature cards.
- Use plain verbs in button labels.
- Add motion only after a user action.
