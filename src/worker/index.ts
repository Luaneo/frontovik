import { Hono } from "hono";
import { errorHandler, notFoundHandler } from "./http.ts";
import { originGuard, sessionMiddleware } from "./middleware.ts";
import { adminRoutes } from "./routes/admin.ts";
import { authRoutes } from "./routes/auth.ts";
import { studentRoutes } from "./routes/student.ts";
import { teacherRoutes } from "./routes/teacher.ts";
import type { AppEnv } from "./types.ts";

/**
 * API Worker. Static assets (the React SPA) are served by Workers Static Assets; only /api/*
 * reaches this code (see `runWorkerFirst` in cloudflare.config.ts).
 *
 * Route groups are split by role, and each group enforces its role with requireRole().
 */
const app = new Hono<AppEnv>().basePath("/api");

app.use(originGuard);
app.use(sessionMiddleware);

app.get("/health", (c) => c.json({ ok: true }));
app.route("/auth", authRoutes);
app.route("/student", studentRoutes);
app.route("/teacher", teacherRoutes);
app.route("/admin", adminRoutes);

app.notFound(notFoundHandler);
app.onError(errorHandler);

export default {
	fetch: app.fetch,
} satisfies ExportedHandler<Env>;
