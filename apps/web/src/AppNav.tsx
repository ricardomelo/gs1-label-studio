import { useEffect, useState } from "react";
import { t } from "./i18n.ts";
import { isInstalled } from "./install.ts";

// Getting back (backlog 8.1, mock-up A of two; the owner, 23 November 2026): an installed app, on a computer or a phone,
// has no browser buttons, so a person could be stuck on a page and close the app to get out. There, and only there,
// Back and Forward (the browser's history, which the studios' addresses fill) and All studios (the start page) come
// before the name; in a browser's tab its own buttons and the name, a link to the start page, already do this. B, set
// aside, showed them in a tab too, beside the browser's own.

/** The Navigation API where the browser has it: whether there is a page to go back or forward to. */
interface Navigation extends EventTarget {
  canGoBack: boolean;
  canGoForward: boolean;
}
const navigation = (): Navigation | undefined => (window as Window & { navigation?: Navigation }).navigation;

/** Where the history allows a move: without the Navigation API both are offered (a press with nowhere to go does nothing). */
function moves(): { back: boolean; forward: boolean } {
  const nav = navigation();
  return nav ? { back: nav.canGoBack, forward: nav.canGoForward } : { back: true, forward: true };
}

export function AppNav({ atStart }: { atStart: boolean }) {
  const [installed] = useState(isInstalled);
  const [can, setCan] = useState(moves);
  useEffect(() => {
    if (!installed) return;
    const update = () => setCan(moves());
    update();
    const nav = navigation();
    nav?.addEventListener("currententrychange", update);
    window.addEventListener("hashchange", update);
    return () => {
      nav?.removeEventListener("currententrychange", update);
      window.removeEventListener("hashchange", update);
    };
  }, [installed]);
  if (!installed) return null;
  const icon = (d: string) => (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
  return (
    <nav className="app-nav" aria-label={t("Getting around")}>
      <button type="button" title={t("Back")} aria-label={t("Back")} disabled={!can.back} onClick={() => history.back()}>
        {icon("M15 18l-6-6 6-6")}
      </button>
      <button type="button" title={t("Forward")} aria-label={t("Forward")} disabled={!can.forward} onClick={() => history.forward()}>
        {icon("M9 18l6-6-6-6")}
      </button>
      <a href="#/" className="home" title={t("All studios")} aria-label={t("All studios")} aria-current={atStart ? "page" : undefined}>
        {icon("M3 11l9-8 9 8M5 10v10h14V10")}
      </a>
    </nav>
  );
}
