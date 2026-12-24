import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const root = path.dirname(fileURLToPath(import.meta.url));
const PROGRESS_FILE = process.env.PROGRESS_FILE || path.join(root, "progress.json");

/** Serves GET/PUT /api/progress so the game can read and write progress.json in the project folder. */
function progressFile() {
  const handler = (req, res) => {
    if (req.method === "GET") {
      if (!fs.existsSync(PROGRESS_FILE)) { res.statusCode = 204; return res.end(); }
      res.setHeader("Content-Type", "application/json"); return res.end(fs.readFileSync(PROGRESS_FILE));
    }
    if (req.method === "PUT") {
      let body = ""; req.on("data", chunk => { body += chunk; });
      req.on("end", () => {
        try {
          JSON.parse(body); const tmp = PROGRESS_FILE + ".tmp";
          fs.writeFileSync(tmp, body); fs.renameSync(tmp, PROGRESS_FILE); res.statusCode = 204; res.end();
        } catch (e) { res.statusCode = 400; res.end(String(e)); }
      });
      return;
    }
    res.statusCode = 405; res.end();
  };
  return { name: "progress-file", configureServer(s) { s.middlewares.use("/api/progress", handler); }, configurePreviewServer(s) { s.middlewares.use("/api/progress", handler); } };
}

export default defineConfig({
  plugins: [react(), progressFile()],
  build: { chunkSizeWarningLimit: 1500 }, // the simulator and all missions are bundled in on purpose
  server: { port: 5178, watch: { ignored: ["**/progress.json", "**/progress.json.tmp"] } }
});
