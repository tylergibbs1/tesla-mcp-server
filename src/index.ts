#!/usr/bin/env node

import { Command } from "commander";
import { runServer } from "./commands/run.js";
import { runLogin } from "./commands/login.js";
import { runPair } from "./commands/pair.js";
import { runDoctor } from "./commands/doctor.js";

const program = new Command();

program
  .name("tesla-mcp-server")
  .description("MCP server for Tesla vehicle control via Fleet API")
  .version("1.0.0");

program
  .command("run")
  .description("Start the MCP server (connects via stdio)")
  .action(runServer);

program
  .command("login")
  .description("Authenticate with Tesla and store tokens")
  .action(runLogin);

program
  .command("pair")
  .description("Generate virtual key and print pairing instructions")
  .action(runPair);

program
  .command("doctor")
  .description("Check config, connectivity, and pairing state")
  .action(runDoctor);

program.parse();
