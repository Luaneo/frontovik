# The code runner (see runner.mjs and README.md). Runs as a Cloudflare Container, or anywhere with
# Docker: docker build -t judge judge
#         docker run --rm --cap-add NET_ADMIN -p 8090:8080 -e JUDGE_TOKEN=… judge
FROM debian:trixie-slim

ENV DEBIAN_FRONTEND=noninteractive LANG=C.UTF-8

# Compilers and runtimes, one per language in languages.mjs, plus prlimit and setpriv
# (util-linux), pkill (procps) and nft for the firewall that keeps programs off the network.
RUN apt-get update \
	&& apt-get install -y --no-install-recommends \
		gcc g++ libc6-dev \
		python3 \
		nodejs \
		default-jdk-headless \
		golang-go \
		rustc \
		fp-compiler \
		procps util-linux nftables tini \
	&& rm -rf /var/lib/apt/lists/*

# The compiler and the program run as two unprivileged users; the server stays root to switch.
RUN useradd --system --uid 1001 --user-group --no-create-home --shell /usr/sbin/nologin judge-build \
	&& useradd --system --uid 1002 --user-group --no-create-home --shell /usr/sbin/nologin judge-run \
	&& mkdir -p /jobs /var/cache/judge-go \
	&& chmod 711 /jobs

# Warm Go's build cache with the standard library, so the first build of each instance is fast.
RUN printf 'package main\nimport ("bufio"; "fmt"; "os"; "strings"; "sort"; "strconv"; "math")\nfunc main() { r := bufio.NewReader(os.Stdin); _ = r; fmt.Println(strings.TrimSpace(strconv.Itoa(int(math.Sqrt(4)))), sort.IntsAreSorted(nil)) }\n' > /tmp/warm.go \
	&& cd /tmp && GOCACHE=/var/cache/judge-go GOTOOLCHAIN=local CGO_ENABLED=0 go build -o /tmp/warm /tmp/warm.go \
	&& rm -f /tmp/warm /tmp/warm.go \
	&& chown -R judge-build:judge-build /var/cache/judge-go

COPY languages.mjs runner.mjs selftest.mjs /judge/

EXPOSE 8080
# tini is PID 1: it reaps the orphans of killed programs, which would otherwise stay as zombies.
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "/judge/runner.mjs"]
