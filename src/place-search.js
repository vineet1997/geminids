// The only long-lived state here belongs to the currently mounted search box.
export function placeSearch(field, { publish, choose, fallback }) {
  let timer,
    controller,
    token,
    stopped = false;
  function cancel() {
    clearTimeout(timer);
    controller?.abort();
    controller = null;
  }
  function session() {
    if (!token) token = crypto.randomUUID();
    return token;
  }
  const current = (req) => req === controller && field.isConnected;
  async function request(req, body) {
    const r = await fetch("/api/planner?path=/places", {
      method: "POST",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      headers: { "X-Night": "1", "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.any([req.signal, AbortSignal.timeout(7000)]),
    });
    if (!r.ok) throw Error();
    return r.json();
  }
  function recover(req) {
    if (!current(req)) return;
    stopped = true;
    token = null;
    fallback();
  }
  function search(q) {
    cancel();
    if (!q) {
      token = null;
      publish([], "");
      return;
    }
    if (q.length < 3 || /^[\s.0-9,+-]+$/.test(q)) {
      publish([], "");
      return;
    }
    const req = (controller = new AbortController());
    publish([], "");
    timer = setTimeout(async () => {
      if (!current(req)) return;
      publish([], "Searching Google Maps…");
      try {
        const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
        const region = ["Asia/Kolkata", "Asia/Calcutta"].includes(zone)
          ? "in"
          : new Intl.Locale(navigator.language).region?.toLowerCase();
        const { options } = await request(req, {
          input: q,
          sessionToken: session(),
          region,
        });
        if (current(req))
          publish(
            options,
            options.length ? "" : "Try a nearby landmark or include the city.",
          );
      } catch {
        recover(req);
      }
    }, 320);
  }
  async function resolve(option) {
    cancel();
    const req = (controller = new AbortController());
    publish([], "Finding this location…");
    try {
      const sessionToken = session();
      token = null;
      const point = await request(req, {
        placeId: option.placeId,
        sessionToken,
      });
      if (!current(req)) return;
      // Treat searches as private even when the result is a whole city.
      field.value = "";
      publish([], "");
      choose({ ...point, name: "Your location", private: true });
    } catch {
      recover(req);
    }
  }
  return {
    search,
    resolve,
    cancel,
    get enabled() {
      return !stopped;
    },
  };
}
