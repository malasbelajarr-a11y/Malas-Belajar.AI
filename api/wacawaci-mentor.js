import mentorContentHandler from "./mentor-content-v2.js";

// Compatibility alias: all WACAWACI Drive reads are handled in one place.
export default async function handler(req, res) {
  req.query = { ...(req.query || {}), action: "wacawaci" };
  return mentorContentHandler(req, res);
}
