import type { Plugin, ResolvedConfig } from "vite";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { isLaunchSocialPath, renderLaunchSocialHtml } from "./launchSocialHtml.ts";

/** Static production delivery: do not depend on JS execution or bot detection.
 * Keep the original SPA index byte-for-byte unchanged for all other routes.
 */
export function launchSocialPlugin(): Plugin {
  let config: ResolvedConfig;
  return {
    name: "ibhub-launch-social-html",
    configResolved(resolved) { config = resolved; },
    transformIndexHtml: {
      order: "post",
      handler(html, context) {
        // Vite's SPA fallback calls this with path=/index.html. The original
        // request is the only reliable route identity in development.
        return isLaunchSocialPath(context.originalUrl ?? context.path) ? renderLaunchSocialHtml(html) : html;
      },
    },
    async writeBundle() {
      const output = path.resolve(config.root, config.build.outDir);
      const html = await readFile(path.join(output, "index.html"), "utf8");
      const directory = path.join(output, "lancamento");
      await mkdir(directory, { recursive: true });
      await writeFile(path.join(directory, "index.html"), renderLaunchSocialHtml(html));
    },
    configurePreviewServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!["GET", "HEAD"].includes(req.method ?? "") || !isLaunchSocialPath(req.url ?? "")) return next();
        try {
          const file = path.resolve(config.root, config.build.outDir, "lancamento/index.html");
          const html = await readFile(file, "utf8");
          res.statusCode = 200;
          res.setHeader("Content-Type", "text/html; charset=utf-8");
          res.setHeader("Cache-Control", "no-cache");
          res.end(req.method === "HEAD" ? undefined : html);
        } catch (error) { next(error); }
      });
    },
  };
}
