# Security notes

- Model calls go only through DSH `ctx.llm` using the current session's selected route. The plugin sends board coordinates, legal move numbering, computed threat notes and (if enabled) one local engine reference. It does not send chat history, screenshots, credentials or environment variables.
- Rapfi receives only the stones and side-to-move over stdin. It is spawned from `engine/` with a restricted environment (`SystemRoot`, `WINDIR`, `TEMP`, `TMP`) and hidden stdio pipes. It runs with the OS user's normal permissions as a local native executable.
- All plugin RPC endpoints are owner-only. Board shape, turn counts, final game state, move id, level, color and request metadata are validated by the Host.
- Game saves live in browser localStorage under session-scoped keys; no API keys or chat text are stored. “Discard” in the close confirmation removes the saved board. Thinking text exists only in page memory.
- The bundled Rapfi executable and weights are unmodified files from the official `dotb1ue/rapfi` release `250615`; see `THIRD_PARTY_NOTICES.md` for the archive checksum and corresponding source link.

Report security issues through the repository's GitHub issues, without including credentials or private session data.
