import { servePlanner } from "../server/planner.mjs";
export default function handler(req, res) {
  const search =
    new URL(req.url, "http://localhost").searchParams.get("path") === "/places";
  if (
    (search ? process.env.ENABLE_PLACES : process.env.ENABLE_REGION_PLANNER) !==
    "1"
  ) {
    res.statusCode = 404;
    return res.end();
  }
  return servePlanner(req, res, process.env.GOOGLE_MAPS_SERVER_KEY);
}
