import { execSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { loadConfig } from "../config.js";

export function generateKeyPair(privateKeyPath: string): void {
  const dir = dirname(privateKeyPath);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });

  const publicKeyPath = privateKeyPath.replace(/\.pem$/, "-public.pem");

  // Generate EC private key (P-256, which Tesla requires)
  execSync(`openssl ecparam -name prime256v1 -genkey -noout -out "${privateKeyPath}"`);
  execSync(`chmod 600 "${privateKeyPath}"`);

  // Extract public key
  execSync(
    `openssl ec -in "${privateKeyPath}" -pubout -out "${publicKeyPath}"`
  );

  console.log(`Private key: ${privateKeyPath}`);
  console.log(`Public key:  ${publicKeyPath}`);
}

export async function runPair(): Promise<void> {
  const config = loadConfig();

  if (!existsSync(config.paths.privateKey)) {
    console.log("No key pair found. Generating...");
    generateKeyPair(config.paths.privateKey);
  }

  const publicKeyPath = config.paths.privateKey.replace(/\.pem$/, "-public.pem");

  if (!existsSync(publicKeyPath)) {
    console.error(`Public key not found at ${publicKeyPath}. Regenerating...`);
    generateKeyPair(config.paths.privateKey);
  }

  const publicKey = readFileSync(publicKeyPath, "utf-8");
  const domain = config.auth.publicKeyDomain;

  console.log(`\n=== Virtual Key Pairing Setup ===\n`);
  console.log(`Step 1: Host this public key at:`);
  console.log(`  https://${domain}/.well-known/appspecific/com.tesla.3p.public-key.pem\n`);
  console.log(`Public key contents:\n`);
  console.log(publicKey);
  console.log(`Step 2: Open this link on your phone (with Tesla app installed):`);
  console.log(`  https://tesla.com/_ak/${domain}\n`);
  console.log(`Step 3: Tap "Pair" in the Tesla app to link the key to your vehicle.\n`);
  console.log(`After pairing, signed commands (lock, climate, etc.) will work.`);

  // Also generate self-signed TLS cert for the proxy if not present
  const configDir = dirname(config.paths.privateKey);
  const certPath = resolve(configDir, "tls-cert.pem");
  const tlsKeyPath = resolve(configDir, "tls-key.pem");

  if (!existsSync(certPath) || !existsSync(tlsKeyPath)) {
    console.log(`\nGenerating self-signed TLS certificate for the local proxy...`);
    execSync(
      `openssl req -x509 -nodes -newkey ec ` +
        `-pkeyopt ec_paramgen_curve:secp384r1 -pkeyopt ec_param_enc:named_curve ` +
        `-subj "/CN=localhost" ` +
        `-keyout "${tlsKeyPath}" -out "${certPath}" -sha256 -days 3650 ` +
        `-addext "subjectAltName=DNS:localhost,IP:127.0.0.1" ` +
        `-addext "extendedKeyUsage = serverAuth" ` +
        `-addext "keyUsage = digitalSignature, keyCertSign, keyAgreement"`,
      { stdio: "pipe" }
    );
    execSync(`chmod 600 "${tlsKeyPath}"`);
    console.log(`TLS cert: ${certPath}`);
    console.log(`TLS key:  ${tlsKeyPath}`);
  }
}
