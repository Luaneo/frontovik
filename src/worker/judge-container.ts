/**
 * The code runner as a Cloudflare Container (ticket #13): one Durable Object per instance, which
 * starts the container on demand, with no internet access, and forwards requests to its port.
 * Configured only when the build sets JUDGE_CONTAINER=1 (cloudflare.config.ts); judge.ts is the
 * only caller.
 */
import { DurableObject } from "cloudflare:workers";

const RUNNER_PORT = 8080;
/** How long an idle instance stays up, so the next check in a class session starts warm. */
const IDLE_MS = 5 * 60_000;
/** A cold start pulls and boots the image: keep trying the port for this long. */
const STARTUP_MS = 60_000;

export class JudgeContainer extends DurableObject<Env> {
	override async fetch(request: Request): Promise<Response> {
		const container = this.ctx.container;
		if (!container) return Response.json({ error: "no container" }, { status: 503 });
		if (!container.running) {
			container.start({
				// No internet for the programs; the runner refuses to start unless told so.
				enableInternet: false,
				env: {
					JUDGE_NETWORK: "isolated",
					// With a token, a program can't queue jobs on the runner over loopback.
					...(this.env.JUDGE_TOKEN && { JUDGE_TOKEN: this.env.JUDGE_TOKEN }),
				},
			});
		}
		await container.setInactivityTimeout(IDLE_MS);
		const body = request.method === "GET" ? undefined : await request.arrayBuffer();
		const path = new URL(request.url).pathname;
		const deadline = Date.now() + STARTUP_MS;
		for (;;) {
			try {
				return await container.getTcpPort(RUNNER_PORT).fetch(`http://judge${path}`, {
					method: request.method,
					headers: request.headers,
					body,
				});
			} catch (error) {
				// Not listening yet: the container is still starting.
				if (Date.now() > deadline) throw error;
				await scheduler.wait(500);
			}
		}
	}
}
