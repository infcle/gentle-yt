# gentle-yt

Control [Pear Desktop](https://github.com/pear-devs/pear-desktop) (YouTube Music) from Gentle Shell / Pi, in the terminal or in [gentle-shell-gpui](https://github.com/Gentleman-Programming/gentle-shell-gpui).

Slash commands plus a now-playing row in the footer.

```
/yt            toggle play/pause
/yt play       play
/yt pause      pause
/yt next       next track
/yt prev       previous track
/yt np         now playing
/yt vol <0-100> set volume
/yt check      test connection
/yt auth       re-authenticate
/yt help       show commands
```

```
♪ LISA — SaWaDiKa
```

## Requirements

- Pear Desktop installed and running.
- Its **api-server** plugin enabled (it ships disabled by default).
- Node >= 22.19 (the same minimum as Pi).

## Enable the api-server plugin

The extension talks to Pear Desktop's local HTTP API (`api-server`). Enable it by
adding this to Pear Desktop's `config.json` (`%APPDATA%\YouTube Music\config.json`
on Windows) under `plugins`, then restart Pear Desktop:

```json
"api-server": {
  "enabled": true,
  "authStrategy": "NONE",
  "hostname": "127.0.0.1"
}
```

`authStrategy: "NONE"` plus `hostname: "127.0.0.1"` keeps the API local-only and
without an Allow/Deny dialog. If you prefer the dialog, use `"AUTH_AT_FIRST"` and
run `/yt auth` once.

## Install

```bash
pi install git:github.com/infcle/gentle-yt
# or, inside Gentle Shell:
gentle-shell install git:github.com/infcle/gentle-yt
```

Then `/reload` (or restart).

## How it works

`/yt` and the footer row call `http://127.0.0.1:26538/api/v1/*`. The token (when
using `AUTH_AT_FIRST`) is stored at runtime in `~/.gentle-yt.json` (`0600`) and
never committed. The now-playing footer row polls every 5 seconds, silently; it
never pops the auth dialog on its own.

## Development

```bash
npm install
npm run build   # tsc --noEmit (type-check only)
```

The extension runs directly from TypeScript (`src/extension.ts`); Pi strips types
with jiti. No compiled output is committed.

## License

MIT
