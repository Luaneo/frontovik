// The code runner: compiles a program and runs it on each input, with limits. It knows nothing
// about expected outputs: the Worker compares them, so a program can't read the answers.
//
// POST /run  { language, source, inputs: string[], timeLimitMs, memoryLimitMb }
//         -> { compile: { ok, output }, runs: [{ status, exitCode, signal, stdout, stderr, timeMs }] }
//            status: "ok" | "timeout" | "runtime_error" | "output_limit"
// GET /health -> { ok: true, languages: [...], network: "firewall" | "none" | "outside" }
//
// The server runs as root only to switch users: the compiler runs as judge-build, the program as
// judge-run, so a program can't touch the server, the compiler's caches or the job's sources
// after the build. Jobs run one at a time; after each, every process of both users is killed and
// their files are removed. Set JUDGE_TOKEN to require `Authorization: Bearer <token>`.
//
// Programs get no network (see isolateNetwork): a program with one could send the hidden tests'
// inputs away. The server refuses to start when it can't tell that they are cut off.
import { spawn, spawnSync } from "node:child_process";
import { chmod, chown, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { LANGUAGES } from "./languages.mjs";

const PORT = Number(process.env.PORT ?? 8080);
const TOKEN = process.env.JUDGE_TOKEN ?? "";
const JOBS_DIR = process.env.JUDGE_JOBS_DIR ?? "/jobs";
const BUILD = { uid: 1001, gid: 1001, name: "judge-build" };
const RUN = { uid: 1002, gid: 1002, name: "judge-run" };

const MB = 1024 * 1024;
const LIMITS = {
	maxBodyBytes: 4 * MB,
	maxSourceChars: 65_536,
	maxInputs: 50,
	maxInputChars: 65_536,
	timeLimitMs: [100, 10_000],
	memoryLimitMb: [16, 1024],
	compileMs: 30_000,
	/**
	 * All tests of one job together. When it runs out, the tests left count as timed out without
	 * running, so a slow program can't hold the runner (and the student's page) for minutes.
	 */
	runsMs: 60_000,
	/** Output kept per test; more is cut and the test fails with "output_limit". */
	stdoutBytes: 256 * 1024,
	stderrBytes: 4 * 1024,
	compileOutputBytes: 8 * 1024,
};

/** The environment of every child: nothing from the server (it may hold JUDGE_TOKEN). */
const CHILD_ENV = {
	PATH: "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
	LANG: "C.UTF-8",
	HOME: "/tmp",
	TMPDIR: "/tmp",
	// Go: a warm, build-user-owned cache, no network, no cgo.
	GOCACHE: "/var/cache/judge-go",
	GOPATH: "/tmp/go",
	GOTOOLCHAIN: "local",
	GOPROXY: "off",
	CGO_ENABLED: "0",
};

/**
 * How the programs are kept off the network, or null when they aren't:
 * - "firewall": our own rule rejects everything both users send, loopback included (so a program
 *   can't call this server either). Needs NET_ADMIN: `docker run --cap-add NET_ADMIN`. The users
 *   hold no capabilities and can't gain any (no_new_privs), so they can't remove the rule.
 * - "none": the container has no network at all (`docker run --network none`).
 * - "outside": JUDGE_NETWORK=isolated, the operator's word that something outside blocks it
 *   (Cloudflare's `enableInternet: false`, an internal Docker network).
 */
export function isolateNetwork() {
	const rules = `add table inet judge
delete table inet judge
table inet judge {
	chain output {
		type filter hook output priority 0; policy accept;
		meta skuid { ${BUILD.uid}, ${RUN.uid} } reject
	}
}
`;
	const nft = spawnSync("nft", ["-f", "-"], { input: rules, encoding: "utf8" });
	if (nft.status === 0) return "firewall";
	const connected = Object.values(networkInterfaces())
		.flat()
		.some((address) => address && !address.internal);
	if (!connected) return "none";
	return process.env.JUDGE_NETWORK === "isolated" ? "outside" : null;
}

/** Set once at start; /health reports it. */
let network = null;

/**
 * Runs argv as `user` under prlimit, feeding `stdin`. Resolves when it exits or is killed: by the
 * wall-clock timer, or when its stdout passes `stdoutBytes`.
 */
function execLimited(
	argv,
	{ user, cwd, stdin, wallMs, memoryMb, nproc, stdoutBytes, stderrBytes },
) {
	const limits = [
		`--cpu=${Math.ceil(wallMs / 1000) + 1}`,
		`--nproc=${nproc}`,
		`--fsize=${64 * MB}`,
		"--nofile=256",
		"--core=0",
	];
	if (memoryMb) limits.push(`--as=${memoryMb * MB}`);
	return new Promise((resolve) => {
		const started = performance.now();
		// no_new_privs: a setuid program in the image can't make the user root again.
		const child = spawn("prlimit", [...limits, "--", "setpriv", "--no-new-privs", "--", ...argv], {
			cwd,
			env: CHILD_ENV,
			uid: user.uid,
			gid: user.gid,
			detached: true,
			stdio: ["pipe", "pipe", "pipe"],
		});
		const out = [];
		const err = [];
		let outBytes = 0;
		let errBytes = 0;
		let timedOut = false;
		let overflow = false;
		/** The main process's exit; output pipes may stay open after it (see below). */
		let exited = null;
		let grace;
		const killGroup = () => {
			try {
				process.kill(-child.pid, "SIGKILL");
			} catch {
				// Already gone.
			}
		};
		// Everything the user runs: also children that left the process group (setsid).
		const killUser = () => void quietly(["pkill", "-KILL", "-u", user.name]);
		const timer = setTimeout(() => {
			timedOut = true;
			killGroup();
			killUser();
		}, wallMs);
		child.stdout.on("data", (chunk) => {
			if (outBytes + chunk.length > stdoutBytes) {
				out.push(chunk.subarray(0, Math.max(0, stdoutBytes - outBytes)));
				outBytes = stdoutBytes;
				overflow = true;
				killGroup();
				killUser();
				return;
			}
			out.push(chunk);
			outBytes += chunk.length;
		});
		child.stderr.on("data", (chunk) => {
			if (errBytes >= stderrBytes) return;
			err.push(chunk.subarray(0, stderrBytes - errBytes));
			errBytes += Math.min(chunk.length, stderrBytes - errBytes);
		});
		child.stdin.on("error", () => {});
		child.stdin.end(stdin);
		child.on("error", (error) => {
			clearTimeout(timer);
			resolve({
				status: "runtime_error",
				exitCode: null,
				signal: null,
				stdout: "",
				stderr: String(error),
				timeMs: 0,
			});
		});
		child.on("exit", (exitCode, signal) => {
			exited = { exitCode, signal, timeMs: Math.round(performance.now() - started) };
			clearTimeout(timer);
			// A child it left behind may hold the output open: let it flush, then stop it.
			grace = setTimeout(killUser, 200);
		});
		child.on("close", (closeCode, closeSignal) => {
			clearTimeout(timer);
			clearTimeout(grace);
			const exitCode = exited ? exited.exitCode : closeCode;
			const signal = exited ? exited.signal : closeSignal;
			const timeMs = exited ? exited.timeMs : Math.round(performance.now() - started);
			const status =
				timedOut || signal === "SIGXCPU"
					? "timeout"
					: overflow
						? "output_limit"
						: exitCode === 0 && signal === null
							? "ok"
							: "runtime_error";
			resolve({
				status,
				exitCode,
				signal,
				stdout: Buffer.concat(out).toString("utf8"),
				stderr: Buffer.concat(err).toString("utf8"),
				timeMs,
			});
		});
	});
}

function quietly(argv) {
	return new Promise((resolve) => {
		const child = spawn(argv[0], argv.slice(1), { stdio: "ignore" });
		child.on("error", () => resolve());
		child.on("close", () => resolve());
	});
}

/** Kills whatever the users left running and deletes the files they left in temp directories. */
async function sweep() {
	for (const user of [RUN, BUILD]) await quietly(["pkill", "-KILL", "-u", user.name]);
	await quietly([
		"find",
		"/tmp",
		"/var/tmp",
		"/dev/shm",
		"-mindepth",
		"1",
		"(",
		"-user",
		RUN.name,
		"-o",
		"-user",
		BUILD.name,
		")",
		"-delete",
	]);
}

async function runJob({ language, source, inputs, timeLimitMs, memoryLimitMb }) {
	const lang = LANGUAGES[language];
	const dir = await mkdtemp(`${JOBS_DIR}/job-`);
	try {
		await chown(dir, BUILD.uid, BUILD.gid);
		await chmod(dir, 0o755);
		const file = lang.file(source);
		await writeFile(`${dir}/${file}`, source);
		await chown(`${dir}/${file}`, BUILD.uid, BUILD.gid);

		const build = await execLimited(lang.compile(file), {
			user: BUILD,
			cwd: dir,
			stdin: "",
			wallMs: LIMITS.compileMs,
			memoryMb: null,
			nproc: 512,
			stdoutBytes: LIMITS.compileOutputBytes,
			stderrBytes: LIMITS.compileOutputBytes,
		});
		const compileOutput = `${build.stdout}${build.stderr}`.slice(0, LIMITS.compileOutputBytes);
		if (build.status !== "ok") {
			return {
				compile: {
					ok: false,
					output:
						build.status === "timeout"
							? "Компиляция заняла больше 30 секунд и была остановлена."
							: compileOutput,
				},
				runs: [],
			};
		}

		// The program writes only to its own directory; the build directory is read-only to it.
		const workDir = `${dir}/work`;
		await mkdir(workDir);
		await chown(workDir, RUN.uid, RUN.gid);
		await chmod(workDir, 0o700);
		const wallMs = Math.round(timeLimitMs * lang.timeFactor + lang.startupMs);
		// JUDGE_RUNS_MS: the self-test shortens the budget to check it.
		const deadline = performance.now() + Number(process.env.JUDGE_RUNS_MS ?? LIMITS.runsMs);
		const runs = [];
		for (const input of inputs) {
			const left = Math.ceil(deadline - performance.now());
			if (left <= 0) {
				runs.push({
					status: "timeout",
					exitCode: null,
					signal: null,
					stdout: "",
					stderr: "Тест не запускался: программа исчерпала общее время проверки.",
					timeMs: 0,
				});
				continue;
			}
			const result = await execLimited(lang.run(dir, file, memoryLimitMb), {
				user: RUN,
				cwd: workDir,
				stdin: input,
				wallMs: Math.min(wallMs, left),
				memoryMb: lang.limitAddressSpace ? memoryLimitMb : null,
				nproc: 64,
				stdoutBytes: LIMITS.stdoutBytes,
				stderrBytes: LIMITS.stderrBytes,
			});
			runs.push(result);
			await quietly(["pkill", "-KILL", "-u", RUN.name]);
		}
		return { compile: { ok: true, output: compileOutput }, runs };
	} finally {
		await sweep();
		await rm(dir, { recursive: true, force: true });
	}
}

/** Checks a /run body; returns an error message or null. */
function invalid(body) {
	if (!body || typeof body !== "object") return "body must be a JSON object";
	const { language, source, inputs, timeLimitMs, memoryLimitMb } = body;
	if (!Object.hasOwn(LANGUAGES, language)) return "unknown language";
	if (typeof source !== "string" || source.length > LIMITS.maxSourceChars) return "bad source";
	if (
		!Array.isArray(inputs) ||
		inputs.length > LIMITS.maxInputs ||
		inputs.some((input) => typeof input !== "string" || input.length > LIMITS.maxInputChars)
	) {
		return "bad inputs";
	}
	const inRange = (value, [min, max]) => Number.isInteger(value) && value >= min && value <= max;
	if (!inRange(timeLimitMs, LIMITS.timeLimitMs)) return "bad timeLimitMs";
	if (!inRange(memoryLimitMb, LIMITS.memoryLimitMb)) return "bad memoryLimitMb";
	return null;
}

// One job at a time: the limits assume the program has the instance to itself.
let queue = Promise.resolve();
function enqueue(job) {
	const result = queue.then(job, job);
	queue = result.catch(() => {});
	return result;
}

function send(res, status, body) {
	const text = JSON.stringify(body);
	res.writeHead(status, {
		"content-type": "application/json; charset=utf-8",
		"content-length": Buffer.byteLength(text),
	});
	res.end(text);
}

/** The server; throws when the programs would have a network. */
export function createRunnerServer() {
	network = isolateNetwork();
	if (!network) {
		throw new Error(
			"Programs would have network access. Start the container with `--cap-add NET_ADMIN` " +
				"(the runner then blocks it itself) or with `--network none`; or set " +
				"JUDGE_NETWORK=isolated if the network is already blocked outside the container.",
		);
	}
	return createServer(async (req, res) => {
		try {
			if (TOKEN && req.headers.authorization !== `Bearer ${TOKEN}`) {
				return send(res, 401, { error: "unauthorized" });
			}
			if (req.method === "GET" && req.url === "/health") {
				return send(res, 200, { ok: true, languages: Object.keys(LANGUAGES), network });
			}
			if (req.method !== "POST" || req.url !== "/run")
				return send(res, 404, { error: "not found" });
			const chunks = [];
			let size = 0;
			for await (const chunk of req) {
				size += chunk.length;
				if (size > LIMITS.maxBodyBytes) return send(res, 413, { error: "body too large" });
				chunks.push(chunk);
			}
			let body;
			try {
				body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
			} catch {
				return send(res, 400, { error: "body must be JSON" });
			}
			const error = invalid(body);
			if (error) return send(res, 400, { error });
			send(res, 200, await enqueue(() => runJob(body)));
		} catch (error) {
			console.error(error);
			if (!res.headersSent) send(res, 500, { error: "runner failed" });
		}
	});
}

if (import.meta.url === `file://${process.argv[1]}`) {
	let server;
	try {
		server = createRunnerServer();
	} catch (error) {
		console.error(`runner: ${error.message}`);
		process.exit(1);
	}
	server.listen(PORT, () => console.log(`runner listening on :${PORT}, network: ${network}`));
}
