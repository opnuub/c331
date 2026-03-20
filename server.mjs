import { createServer } from "node:http";
import { readFile, readdir } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";

const ROOT = fileURLToPath(new URL(".", import.meta.url));
const WEB_ROOT = join(ROOT, "web");
const CATEGORY_DIRS = [
  "theory",
  "lab",
  "attacktree-stride-style",
  "generated",
];
const PORT = Number(process.env.PORT || 3000);

const CONTENT_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
};

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(payload));
}

async function loadQuestions() {
  const questions = [];

  for (const category of CATEGORY_DIRS) {
    const categoryPath = join(ROOT, category);
    const entries = await readdir(categoryPath, { withFileTypes: true }).catch(() => []);

    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith(".json")) {
        continue;
      }

      const sourcePath = join(categoryPath, entry.name);
      const raw = await readFile(sourcePath, "utf8");
      const parsed = JSON.parse(raw);

      parsed.forEach((item, index) => {
        questions.push({
          id: `${category}::${entry.name.replace(/\.json$/, "")}::${index + 1}`,
          category,
          sourceFile: `${category}/${entry.name}`,
          ...item,
        });
      });
    }
  }

  return questions;
}

async function serveStatic(reqPath, res) {
  const requestedPath = reqPath === "/" ? "/index.html" : reqPath;
  const normalized = normalize(requestedPath).replace(/^(\.\.[/\\])+/, "");
  const filePath = join(WEB_ROOT, normalized);

  try {
    const body = await readFile(filePath);
    const contentType = CONTENT_TYPES[extname(filePath)] || "application/octet-stream";
    res.writeHead(200, {
      "Content-Type": contentType,
      "Cache-Control": "no-store",
    });
    res.end(body);
  } catch (error) {
    if (requestedPath !== "/index.html" && !extname(requestedPath)) {
      return serveStatic("/", res);
    }
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
  }
}

function openBrowser(url) {
  if (process.env.NO_OPEN === "1") {
    return;
  }

  const platform = process.platform;
  let child;

  try {
    if (platform === "win32") {
      child = spawn("cmd", ["/c", "start", "", url], {
        detached: true,
        stdio: "ignore",
      });
    } else if (platform === "darwin") {
      child = spawn("open", [url], { detached: true, stdio: "ignore" });
    } else {
      child = spawn("xdg-open", [url], { detached: true, stdio: "ignore" });
    }

    child.unref();
  } catch (error) {
    // Ignore browser-launch failures and just print the URL.
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "127.0.0.1"}`);

  if (url.pathname === "/api/questions") {
    try {
      const questions = await loadQuestions();
      return sendJson(res, 200, {
        generatedAt: new Date().toISOString(),
        total: questions.length,
        categories: CATEGORY_DIRS,
        questions,
      });
    } catch (error) {
      return sendJson(res, 500, {
        error: "Failed to load question banks",
        detail: String(error),
      });
    }
  }

  return serveStatic(url.pathname, res);
});

server.listen(PORT, "127.0.0.1", () => {
  const url = `http://127.0.0.1:${PORT}`;
  console.log(`C331 quiz running at ${url}`);
  openBrowser(url);
});
