// Only the text being searched and a short-lived search token go to Places.
// Never use the server IP as the user's location.
const endpoint = "https://places.googleapis.com/v1/places";
const idPattern = /^[A-Za-z0-9_-]{6,400}$/;
function fail(status) {
  throw Object.assign(Error("Place unavailable"), { status });
}

export function places(key, send = fetch, now = Date.now) {
  let calls = [];
  return async (data) => {
    const { sessionToken, input, placeId, region } = data ?? {};
    if (
      typeof sessionToken !== "string" ||
      !/^[a-f0-9-]{36}$/i.test(sessionToken)
    )
      fail(400);
    const search = typeof input === "string";
    if (
      search
        ? placeId !== undefined ||
          input.trim().length < 3 ||
          input.length > 180 ||
          /^[\s.0-9,+-]+$/.test(input)
        : input !== undefined ||
          typeof placeId !== "string" ||
          !idPattern.test(placeId)
    )
      fail(400);
    const t = now();
    calls = calls.filter((v) => v > t - 60000);
    if (calls.length >= 120) fail(429);
    calls.push(t);
    const url = search
      ? endpoint + ":autocomplete"
      : endpoint + "/" + placeId + "?" + new URLSearchParams({ sessionToken });
    const response = await send(url, {
      method: search ? "POST" : "GET",
      redirect: "error",
      signal: AbortSignal.timeout(5000),
      headers: {
        "X-Goog-Api-Key": key,
        "X-Goog-FieldMask": search
          ? "suggestions.placePrediction.placeId,suggestions.placePrediction.structuredFormat"
          : "location",
        ...(search ? { "Content-Type": "application/json" } : {}),
      },
      body: search
        ? JSON.stringify({
            input: input.trim(),
            sessionToken,
            ...(typeof region === "string" && /^[a-z]{2}$/i.test(region)
              ? { regionCode: region }
              : {}),
          })
        : undefined,
    });
    if (!response.ok) fail(response.status === 429 ? 429 : 502);
    const result = await response.json();
    if (search) {
      const options = [];
      for (const { placePrediction: p } of result.suggestions || []) {
        const name = p?.structuredFormat?.mainText?.text;
        if (!name || !p.placeId || !idPattern.test(p.placeId)) continue;
        options.push({
          placeId: p.placeId,
          name,
          label: p.structuredFormat.secondaryText?.text || "",
        });
      }
      return { options: options.slice(0, 5) };
    }
    const { latitude: lat, longitude: lon } = result.location || {};
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      Math.abs(lat) > 90 ||
      Math.abs(lon) > 180
    )
      fail(502);
    return { lat, lon };
  };
}
