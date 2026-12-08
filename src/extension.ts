import { PearApi } from "./pear.ts";

interface NotifyUI {
  notify(message: string, type?: "info" | "warning" | "error"): void;
  setStatus(key: string, text: string | undefined): void;
}

interface CommandCtx {
  mode: string;
  ui: NotifyUI;
}

interface ExtensionAPI {
  registerCommand(
    name: string,
    options: {
      description: string;
      handler: (args: string, ctx: CommandCtx) => Promise<void> | void;
    },
  ): void;
  on(event: "session_start", handler: (event: unknown, ctx: CommandCtx) => void): () => void;
  on(event: "session_shutdown", handler: (event: unknown) => void): () => void;
}

const HELP = "/yt toggle|play|pause|next|prev|np|vol <0-100>|check|auth";

const POLL_MS = 5000;

export default function gentleYt(pi: ExtensionAPI): void {
  const api = new PearApi();

  let activeCtx: CommandCtx | undefined;
  let pollTimer: ReturnType<typeof setInterval> | undefined;
  let lastDisplayed: string | undefined;

  const setStatusRow = (text: string | undefined): void => {
    if (!activeCtx) return;
    try {
      activeCtx.ui.setStatus("gentle-yt", text);
    } catch {
      // best-effort
    }
  };

  const refreshNowPlaying = async (): Promise<void> => {
    if (!activeCtx) return;
    const song = await api.nowPlaying(true); // silent: no auto-auth dialog
    const text = song && song.title ? `♪ ${song.artist || "Unknown artist"} — ${song.title}` : undefined;
    if (text === lastDisplayed) return;
    lastDisplayed = text;
    setStatusRow(text);
  };

  pi.on("session_start", (_event, ctx) => {
    activeCtx = ctx;
    lastDisplayed = undefined;
    void refreshNowPlaying();
    if (!pollTimer) pollTimer = setInterval(() => void refreshNowPlaying(), POLL_MS);
  });

  pi.on("session_shutdown", () => {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = undefined;
    }
    setStatusRow(undefined);
    activeCtx = undefined;
    lastDisplayed = undefined;
  });

  pi.registerCommand("yt", {
    description: "Control Pear Desktop (YouTube Music) playback",
    handler: async (rawArgs, ctx) => {
      const args = rawArgs.trim().split(/\s+/).filter(Boolean);
      const cmd = (args[0] ?? "").toLowerCase();

      const notify = (msg: string, type: "info" | "warning" | "error" = "info") => {
        try {
          ctx.ui.notify(msg, type);
        } catch {
          // notification is best-effort
        }
      };

      try {
        switch (cmd) {
          case "":
          case "toggle": {
            await api.toggle();
            notify("Pear: toggled play/pause.");
            break;
          }
          case "play": {
            await api.play();
            notify("Pear: play.");
            break;
          }
          case "pause": {
            await api.pause();
            notify("Pear: pause.");
            break;
          }
          case "next": {
            await api.next();
            notify("Pear: next track.");
            break;
          }
          case "prev":
          case "previous": {
            await api.previous();
            notify("Pear: previous track.");
            break;
          }
          case "np":
          case "now":
          case "song": {
            const song = await api.nowPlaying(false); // explicit: auto-auth
            if (song && song.title) {
              notify(`♪ ${song.artist || "Unknown artist"} — ${song.title}`);
            } else {
              notify("Pear: nothing playing.");
            }
            break;
          }
          case "vol":
          case "volume": {
            const value = Number(args[1]);
            if (!Number.isFinite(value) || value < 0 || value > 100) {
              notify("Usage: /yt vol <0-100>", "warning");
              break;
            }
            await api.setVolume(value);
            notify(`Pear: volume ${value}.`);
            break;
          }
          case "auth": {
            await api.authenticate();
            notify("Pear: authenticated.");
            break;
          }
          case "check": {
            const song = await api.nowPlaying(false);
            notify(
              song && song.title
                ? `Pear OK — ${song.artist || "?"} — ${song.title}`
                : "Pear OK — connected, nothing playing.",
            );
            break;
          }
          case "help":
          case "-h":
          case "--help": {
            notify(HELP);
            break;
          }
          default: {
            notify(`Unknown /yt command "${cmd}". ${HELP}`, "warning");
          }
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        notify(`Pear: ${message}`, "error");
      }
    },
  });
}
