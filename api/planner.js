import { servePlanner } from "../server/planner.mjs";
export default function handler(req, res) {
  if (process.env.ENABLE_REGION_PLANNER !== "1") {
    res.statusCode = 404;
    return res.end();
  }
  return servePlanner(req, res, process.env.GOOGLE_MAPS_SERVER_KEY);
}
