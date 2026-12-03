# PR draft — Russian UI localization + language switcher (dsh-image-gen)

Target: https://github.com/shanliuling/dsh-image-gen (main)
Source: https://github.com/dimasites/dsh-image-gen (feature/localization-en-ru)

## Title

feat(i18n): full Russian UI localization + in-plugin language switcher

## Body

### What

- Adds **Russian** as a first-class UI language across all surfaces: settings card, gallery, studio, GIF player, inspiration library, provider pill, watermark control, canvas buttons, relative time formatting, ratio/quality/resolution labels, provider & channel names, regenerate dialog, shortcuts.
- Introduces `src/app-language.ts` — a shared `AppLanguage = 'zh' | 'en' | 'ru'` type with `pickAppLanguage()` (app-language detection) and `pickLocaleText()` (zh-fallback lookup), replacing 15 scattered `startsWith('en') ? 'en' : 'zh'` ternaries.
- Adds an **in-plugin language switcher** (settings card → «Язык интерфейса»): `auto` (follow the DSH app language — new default), `zh`, `en`, `ru`. Stored in plugin config (`language` field, hot-reloads across all surfaces), see `src/client/language-setting.ts`.
- README: adds `README.ru.md`; README.md/README.en.md now advertise the supported UI languages.
- Version bumped to `0.12.5-ru.1` (pre-release marker for our fork installs).

### How it stays maintainable

- All dictionaries keep English camelCase keys; `zh`/`en`/`ru` blocks mirror the same key sets in the same order.
- New test `tests/locale-parity.spec.ts` enforces parity: identical key sets across `zh`/`en`/`ru`, matching `{placeholder}` sets, non-empty values, no Han glyphs in `en`/`ru`, Russian names for every provider.
- `tests/ratio-labels.spec.ts` extended with Russian ratio/quality/channel/profile cases.
- Chinese behavior is untouched: server messages stay zh, dictionaries' zh blocks are byte-identical.

### Verification

- `pnpm run typecheck` — clean
- `pnpm test` — 1372 tests / 92 files green
- `pnpm run build`, `pnpm run pack:check` — clean
- End-to-end: installed into a DSH desktop profile, image generation works (openai-compatible endpoint)

## Notes for integration

- If accepted as-is, publish `0.12.5-ru.1` (or renumber) so fork installs (`link:`-based, npm registry) don't silently lose the localization on update checks.
- The plugin config gains one optional field (`language`); old configs keep working (default `auto`).

## Commit plan

1. feat(i18n): Russian localization of all UI surfaces + app-language module
2. feat: in-plugin language switcher (auto/zh/en/ru)
3. test: locale parity + Russian ratio/quality labels
4. docs: README.ru.md + UI language notes in README.md / README.en.md

(If the maintainer prefers, squash on merge.)
