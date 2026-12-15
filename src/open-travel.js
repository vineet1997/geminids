import { skyJourney } from "./travel/sky-journey.js";

// The location is handed to a same-origin document in memory. Nothing is
// placed in the URL, browser history state, analytics or the invitation.
export function openTravel({ onExit, ...context }) {
  if (document.querySelector("#region-planner")) return;
  const modal = document.createElement("dialog");
  modal.id = "region-planner";
  modal.setAttribute("aria-label", "Find a better sky");
  modal.style.cssText =
    "margin:0;padding:0;max-width:none;max-height:none;width:100%;height:100%;border:none;background:#0a1322;color:#fff8ef";
  const frame = document.createElement("iframe");
  frame.title = "Explore by drive time";
  frame.style.cssText =
    "position:absolute;inset:0;width:100%;height:100%;border:0;background:#0a1322";
  frame.referrerPolicy = "no-referrer";
  let exit;
  const back = (mode) => {
    exit = mode;
    history.back();
  };
  const restore = () => {
    clearTimeout(watchdog);
    journey.dispose();
    modal.close();
    modal.remove();
    onExit(exit);
  };
  const journey = skyJourney({
    back: () => back(),
    towns: () => back("towns"),
  });
  frame.inert = true;
  const watchdog = setTimeout(journey.slow, 12000);
  frame.plannerContext = {
    ...context,
    forecast: context.snapshot().catch(() => null),
    close: back,
    progress: journey.progress,
    ready() {
      if (!frame.inert) return;
      clearTimeout(watchdog);
      journey.dispose();
      frame.inert = false;
      frame.focus();
    },
  };
  modal.addEventListener("cancel", (e) => {
    e.preventDefault();
    back();
  });
  history.pushState({ regionPlanner: true }, "");
  window.addEventListener("popstate", restore, { once: true });
  frame.src = "/travel.html";
  modal.append(frame, journey.element);
  document.body.append(modal);
  modal.showModal();
}
