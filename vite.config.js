import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const root = path.dirname(fileURLToPath(import.meta.url));
const PROGRESS_FILE = process.env.PROGRESS_FILE || path.join(root, "progress.json"), PLAN_FILE = process.env.PLAN_FILE || path.join(root, "plan.json");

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
  /** The practice plan that Claude can leave here. The game only reads it. */
  const plan = (req, res) => { if (req.method !== "GET") { res.statusCode = 405; return res.end(); } if (!fs.existsSync(PLAN_FILE)) { res.statusCode = 204; return res.end(); } res.setHeader("Content-Type", "application/json"); res.end(fs.readFileSync(PLAN_FILE)); };
  const use = s => { s.middlewares.use("/api/progress", handler); s.middlewares.use("/api/plan", plan); };
  return { name: "progress-file", configureServer: use, configurePreviewServer: use };
}

export default defineConfig({
  plugins: [react(), progressFile()],
  build: { chunkSizeWarningLimit: 1500 }, // the simulator and all missions are bundled in on purpose
  server: { port: 5178, watch: { ignored: ["**/progress.json", "**/progress.json.tmp", "**/plan.json", "**/page.json"] } }
});
