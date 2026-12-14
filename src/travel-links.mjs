const states = Object.assign(Object.create(null), {
  "Beri Khas": "Haryana",
  Hasanpur: "Haryana",
  Vikramgad: "Maharashtra",
  Toto: "Jharkhand",
  Deota: "Rajasthan",
  "Mandholi Kalan": "Haryana",
  Bhadasar: "Rajasthan",
  Bajna: "Uttar Pradesh",
  Khardi: "Maharashtra",
  Waghai: "Gujarat",
  Daspalla: "Odisha",
  Kusmi: "Chhattisgarh",
  "Jodiya Bandar": "Gujarat",
});
const location = ({ lat, lon }) => [lat, lon].join(",");
export function internationalLinks(site, night, now = Date.now()) {
  if (site.private || !site.areaKey) throw Error("Only public destinations");
  const date = (t) => new Date(t).toISOString().slice(0, 10);
  const query = site.name + ", " + site.label;
  const checkin = date(night),
    checkout = date(night + 86400000);
  const localDay = new Intl.DateTimeFormat("sv-SE", {
    timeZone: site.zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(now));
  const late = checkin < localDay;
  const dy = 20 / 111.2,
    dx = dy / Math.cos((site.lat * Math.PI) / 180);
  return {
    late,
    maps: url("https://www.google.com/maps/dir/", {
      api: "1",
      destination: location(site),
      travelmode: "driving",
    }),
    airbnb: url(
      "https://www.airbnb.com/s/" +
        encodeURIComponent(query.replaceAll(", ", "--").replaceAll(" ", "-")) +
        "/homes",
      {
        query,
        ...(late ? {} : { checkin, checkout }),
        search_by_map: "true",
        ne_lat: (site.lat + dy).toFixed(5),
        ne_lng: Math.min(180, site.lon + dx).toFixed(5),
        sw_lat: (site.lat - dy).toFixed(5),
        sw_lng: Math.max(-180, site.lon - dx).toFixed(5),
      },
    ),
    hotels: url("https://www.google.com/travel/hotels", {
      q:
        `Hotels near ${query}` +
        (late ? "" : ` from ${checkin} to ${checkout}`),
    }),
  };
}
function url(base, params) {
  const target = new URL(base);
  target.search = new URLSearchParams(params).toString();
  return target.href;
}
export function travelLinks(origin, area, day) {
  const region =
    area.name === "Hasanpur" && area.lon > 78
      ? "Uttar Pradesh"
      : states[area.name];
  const query = [area.name, region, "India"].filter(Boolean).join(", ");
  // Google Hotels also knows a Deota near Pilani. Use the postal code
  // returned by Maps for the public Rajasthan point in this study.
  const hotelArea =
    area.name === "Deota" ? "Deota, Rajasthan 301405, India" : query;
  // An area search, not a specific rental. Bound it to about 20 km each
  // way so villages with the same name don't default to another state.
  const dy = 20 / 111.2;
  const dx = dy / Math.cos((area.lat * Math.PI) / 180);
  return {
    maps: url("https://www.google.com/maps/dir/", {
      api: "1",
      ...(origin.private ? {} : { origin: location(origin) }),
      destination: location(area),
      travelmode: "driving",
    }),
    airbnb: url(
      "https://www.airbnb.co.in/s/" +
        encodeURIComponent(query.replaceAll(", ", "--").replaceAll(" ", "-")) +
        "/homes",
      {
        checkin: "2026-12-" + day,
        checkout: "2026-12-" + (day + 1),
        query,
        search_by_map: "true",
        ne_lat: (area.lat + dy).toFixed(5),
        ne_lng: (area.lon + dx).toFixed(5),
        sw_lat: (area.lat - dy).toFixed(5),
        sw_lng: (area.lon - dx).toFixed(5),
      },
    ),
    hotels: url("https://www.google.com/travel/hotels", {
      q:
        "Hotels near " +
        hotelArea +
        ` from ${day} December 2026 to ${day + 1} December 2026`,
    }),
    region,
  };
}
