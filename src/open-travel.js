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
    modal.close();
    modal.remove();
    onExit(exit);
  };
  const fallback = document.createElement("div");
  fallback.style.cssText =
    "position:absolute;inset:0;display:grid;place-content:center;gap:1rem;text-align:center;background:#0a1322";
  fallback.innerHTML =
    "<p>Opening the drive map…</p><button>Back to your sky</button>";
  fallback.querySelector("button").onclick = () => back();
  const watchdog = setTimeout(() => {
    fallback.querySelector("p").textContent = "The map is taking a while.";
    const towns = document.createElement("button");
    towns.textContent = "Compare nearby towns";
    towns.onclick = () => back("towns");
    fallback.append(towns);
  }, 12000);
  frame.plannerContext = {
    ...context,
    forecast: context.snapshot().catch(() => null),
    close: back,
    ready() {
      clearTimeout(watchdog);
      fallback.remove();
    },
  };
  modal.addEventListener("cancel", (e) => {
    e.preventDefault();
    back();
  });
  history.pushState({ regionPlanner: true }, "");
  window.addEventListener("popstate", restore, { once: true });
  frame.src = "/travel.html";
  modal.append(frame, fallback);
  document.body.append(modal);
  modal.showModal();
}
