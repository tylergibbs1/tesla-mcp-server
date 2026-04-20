import { spawn, execFileSync, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { tmpdir } from "node:os";
import type { TeslaConfig } from "./types.js";
import { getConfigDir } from "./config.js";

const PROXY_BINARY_NAME = "tesla-http-proxy";
const VEHICLE_COMMAND_REPO =
  "https://github.com/teslamotors/vehicle-command.git";

function getProxyDir(): string {
  return resolve(getConfigDir(), "bin");
}

function getProxyPath(): string {
  return resolve(getProxyDir(), PROXY_BINARY_NAME);
}

export async function ensureProxyBinary(): Promise<string> {
  const proxyPath = getProxyPath();
  if (existsSync(proxyPath)) return proxyPath;

  const dir = getProxyDir();
  mkdirSync(dir, { recursive: true });

  // Tesla's go.mod uses replace directives, so `go install ...@latest` fails.
  // Clone the repo and build from source instead.
  const cloneDir = resolve(tmpdir(), `tesla-vehicle-command-${Date.now()}`);

  console.error(`Building tesla-http-proxy from source...`);

  try {
    execFileSync("git", ["clone", "--depth", "1", VEHICLE_COMMAND_REPO, cloneDir], {
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 60_000,
    });

    execFileSync("go", ["build", "-o", proxyPath, "./cmd/tesla-http-proxy"], {
      cwd: cloneDir,
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 120_000,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Failed to build tesla-http-proxy: ${msg}\n` +
        `Ensure Go and git are installed, or build manually and place the binary at ${proxyPath}`
    );
  } finally {
    rmSync(cloneDir, { recursive: true, force: true });
  }

  if (!existsSync(proxyPath)) {
    throw new Error(
      `Build completed but binary not found at ${proxyPath}.`
    );
  }

  console.error(`Built tesla-http-proxy at ${proxyPath}`);
  return proxyPath;
}

export class ProxyManager {
  private process: ChildProcess | null = null;
  private restartCount = 0;
  private maxRestarts = 3;

  constructor(private readonly config: TeslaConfig) {}

  get baseUrl(): string {
    return `https://${this.config.proxy.bind}`;
  }

  async start(): Promise<void> {
    const binaryPath = await ensureProxyBinary();

    if (!existsSync(this.config.paths.privateKey)) {
      throw new Error(
        `Private key not found at ${this.config.paths.privateKey}. ` +
          `Run \`tesla-mcp-server pair\` to generate one.`
      );
    }

    const [host, portStr] = this.config.proxy.bind.split(":");
    const port = portStr ?? "4443";

    this.process = spawn(binaryPath, [
      "-key-file", this.config.paths.privateKey,
      "-cert", resolve(getConfigDir(), "tls-cert.pem"),
      "-tls-key", resolve(getConfigDir(), "tls-key.pem"),
      "-port", port,
      "-host", host ?? "127.0.0.1",
    ], {
      stdio: ["ignore", "pipe", "pipe"],
    });

    this.process.stderr?.on("data", (chunk: Buffer) => {
      console.error(`[proxy] ${chunk.toString().trim()}`);
    });

    this.process.on("exit", (code) => {
      console.error(`[proxy] exited with code ${code}`);
      if (this.restartCount < this.maxRestarts) {
        this.restartCount++;
        console.error(`[proxy] restarting (attempt ${this.restartCount})...`);
        this.start().catch((err) =>
          console.error(`[proxy] restart failed: ${err}`)
        );
      }
    });

    // Give the proxy a moment to bind
    await sleep(1500);
    console.error(`[proxy] started on ${this.config.proxy.bind}`);
  }

  stop(): void {
    if (this.process) {
      this.maxRestarts = 0; // prevent restart on intentional stop
      this.process.kill("SIGTERM");
      this.process = null;
    }
  }

  isRunning(): boolean {
    return this.process !== null && this.process.exitCode === null;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
