import { serveDrives } from "../server/drives.mjs";

export default function handler(req, res) {
  return serveDrives(req, res, process.env.GOOGLE_MAPS_SERVER_KEY);
}
