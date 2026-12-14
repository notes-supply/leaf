import { type Notice, type NoticeButton, noticeCard } from "./live.ts";
import { outside } from "./net.ts";
import { report } from "./report.ts";

/** Unlike a broken entry script, a missing import can leave a working
 * page with a gesture or command in flight. Never tear that page down.
 * Only the member can reload, after Leaf has answered the last edit. */
export function partLoader(show: (notice: Notice) => void, reload: () => void) {
  let showing = false;
  return async <T>(request: Promise<T>, name: string, waiting?: () => boolean): Promise<T | null> => {
    try {
      return await request;
    } catch {
      report("assets", "Could not load " + name);
      if (showing) return null;
      showing = true;
      const stay: NoticeButton = {
        word: "Stay here",
        quiet: true,
        go: (away) => {
          away();
          showing = false;
        },
      };
      const offer = (line: string): void => {
        show({
          title: "Leaf was updated",
          ask: !waiting,
          keepCard: true,
          line,
          buttons: [
            ...(waiting ? [stay] : []),
            {
              word: "Reload",
              go: (away) => {
                away();
                if (waiting?.()) offer("Leaf is still saving your changes. Wait for them to finish before you reload.");
                else reload();
              },
            },
          ],
        });
      };
      offer("Reload to open " + name + ".");
      return null;
    }
  };
}

export const loadPart = partLoader(noticeCard, () => outside.reload());
