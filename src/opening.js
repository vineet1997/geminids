// Motion is optional. Returning visitors can reopen the story from the masthead.
export function opening(sky, showScreen) {
  const dialog = document.getElementById("opening");
  const beats = [...dialog.querySelectorAll("section")];
  const next = dialog.querySelector("#advance"),
    pause = dialog.querySelector("#pause");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const video = document.querySelector(".meteor-film video");
  video.muted = true;
  const film = video.parentElement;
  const durations = [6700, 6200, 6600];
  let timer, started, remaining, held, part, pending;
  function startFilm() {
    // Keep both clocks at zero until the first frame is actually playing.
    // A pause, skip or scene change invalidates any outstanding play promise.
    dialog.classList.add("waiting");
    sky.hold(true);
    function ready(playing) {
      if (pending !== ready) return;
      pending = null;
      if (playing) video.classList.add("showing");
      else {
        video.pause();
        film.classList.add("still");
      }
      play();
    }
    pending = ready;
    timer = setTimeout(() => ready(false), 2400);
    video.play().then(() => ready(true), () => ready(false));
  }
  function play() {
    clearTimeout(timer);
    pending = null;
    dialog.classList.remove("waiting");
    const still = held || document.hidden;
    pause.textContent = held ? "Play" : "Pause";
    dialog.classList.toggle("held", still);
    if (part === 0 && !still && !film.classList.contains("still")) {
      if (video.paused) return startFilm();
    } else video.pause();
    sky.hold(still);
    if (!still) {
      started = performance.now();
      timer = setTimeout(() => show(part + 1), remaining);
    } else started = null;
  }
  function stopClock() {
    pending = null;
    if (started != null)
      remaining = Math.max(0, remaining - (performance.now() - started));
    started = null;
    clearTimeout(timer);
  }
  function show(i) {
    stopClock();
    if (i === beats.length) {
      finish();
      return;
    }
    part = i;
    remaining = durations[i];
    document.body.dataset.beat = i;
    sky.beat(i, durations[i]);
    beats.forEach((el, n) => {
      el.hidden = i !== n;
    });
    next.textContent = i === 2 ? "Plan my night →" : "Next →";
    dialog
      .querySelectorAll(".reel i")
      .forEach(
        (el, n) => (el.className = i === n ? "now" : i > n ? "seen" : ""),
      );
    dialog.style.setProperty("--duration", remaining + "ms");
    play();
  }
  function begin() {
    if (dialog.open) return;
    held = motion.matches;
    film.classList.toggle("still", held);
    video.classList.remove("showing");
    if (video.currentTime) video.currentTime = 0;
    document.body.classList.add("watching");
    sky.restart();
    show(0);
    dialog.showModal();
    dialog.focus({ preventScroll: true });
    showScreen("story");
    try {
      sessionStorage.setItem(window.geminidsFilmKey, "seen");
    } catch {}
  }
  function finish() {
    stopClock();
    video.pause();
    if (dialog.open) dialog.close();
    delete document.body.dataset.beat;
    document.body.classList.remove("watching");
    sky.beat(-1);
    sky.hold(false);
    sky.restart();
    document.querySelector("#panel h1")?.focus({ preventScroll: true });
    showScreen("start");
  }
  next.onclick = () => show(part + 1);
  pause.onclick = () => {
    stopClock();
    held = !held;
    play();
  };
  dialog.querySelector("#skip").onclick = finish;
  dialog.oncancel = (e) => {
    e.preventDefault();
    finish();
  };
  document.addEventListener("visibilitychange", () => {
    if (!dialog.open) return;
    if (document.hidden) stopClock();
    play();
  });
  motion.addEventListener("change", () => {
    if (dialog.open && motion.matches) finish();
  });
  document.getElementById("replay").onclick = begin;
  const root = document.documentElement;
  if (root.hasAttribute("data-first-frame") && !motion.matches && !location.hash)
    begin();
  else showScreen("start");
  delete root.dataset.firstFrame;
}
