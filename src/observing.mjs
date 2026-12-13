import { nightName } from "./point.ts";

export const clock = (h, minute = "") =>
  ((h + 7) % 12) + 1 + minute + (h < 4 ? " pm" : " am");
export const windowName = Array.from({ length: 9 }, (_, h) =>
  h === 3 ? "11 pm to midnight" : clock(h).split(" ")[0] + "–" + clock(h + 1),
);
export const calendarHour = (day, h) =>
  nightName(day + Number(h >= 4)) + " · " + windowName[h];
export const localHourFor = (trip, hour) => hour ?? trip.homeHour;

export function outlook(trip) {
  const remaining = trip.home.checks.slice(trip.first);
  const weak =
    trip.first >= 0 &&
    remaining.length > 0 &&
    remaining.every((c) => !c.split && c.high < 30);
  // Use raw percentages so a rounded 94.6 cannot turn into a blanket claim.
  const covered =
    weak && remaining.every((c) => Math.min(c.f.gfs, c.f.ifs) >= 95);
  return { weak, covered };
}

export function settle(day, check, now) {
  const minutes = Math.floor((check.at - 3600000 - now) / 60000);
  const h = check.h - 1;
  const when = nightName(day + Number(h >= 4)) + ", " + clock(h, ":30");
  if (minutes < 0)
    return { when: null, left: "The suggested arrival time has passed." };
  const duration = [
    minutes >= 60 ? Math.floor(minutes / 60) + "h" : "",
    (minutes % 60) + "m",
  ]
    .filter(Boolean)
    .join(" ");
  return { when, left: minutes <= 360 ? duration + " to get there" : "" };
}

export function inviteTime(day, check, now) {
  const { when } = settle(day, check, now);
  const slot =
    now > check.at - 1800000
      ? nightName(day + Number(check.h >= 4)) +
        ", now until " +
        clock(check.h + 1)
      : calendarHour(day, check.h);
  return (
    nightName(day) +
    " night. " +
    (when
      ? "Be at the viewing spot by " + when + ". "
      : "The suggested arrival time has passed. ") +
    "Watch " +
    slot +
    " IST."
  );
}

// Share a public gazetteer ID and the original issue cycle. Never serialize a Site.
export function planHash(id, night, hour, away) {
  if (!id || !/^\d{1,10}$/.test(id)) return "";
  return (
    "#g26/" +
    (away ? "area" : "town") +
    "/" +
    id +
    "/" +
    hour +
    "/" +
    night.file.slice(3, -4)
  );
}
export function readPlan(hash) {
  const match =
    /^#g26\/(area|town)\/(\d{1,10})\/([0-8])\/((1[2-5])-(?:1[1-5](?:00|06|12|18)-){2}1[1-5](?:00|06|12|18))$/.exec(
      hash,
    );
  if (!match) return null;
  const [, kind, id, h, run, day] = match;
  const file = "wx-" + run + ".bin";
  if (
    file
      .slice(6, -4)
      .split("-")
      .some((cycle) => Number(cycle.slice(0, 2)) > Number(day))
  )
    return null;
  return { away: kind === "area", id, hour: Number(h), file, day: Number(day) };
}
// Each collision constraint excludes an interval. The nearest open position
// must be at the anchor, an edge, or one of the interval boundaries.
export function pinX(x, y, width, half, placed, compact) {
  const intervals = placed
    .filter((p) => Math.abs(y - p.y) < (compact && !p.origin ? 45 : 82))
    .map((p) => [p.x - p.half - half - 4, p.x + p.half + half + 4]);
  const edge = half + 3;
  const positions = [x, edge, width - edge, ...intervals.flat()].filter(
    (u) =>
      u >= edge &&
      u <= width - edge &&
      intervals.every(([left, right]) => u <= left || u >= right),
  );
  return positions.sort((a, b) => Math.abs(a - x) - Math.abs(b - x))[0] ?? x;
}
