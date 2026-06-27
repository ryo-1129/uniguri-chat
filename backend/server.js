import http from "node:http";
import { fileURLToPath } from "node:url";
import express from "express";
import { WebClientGateway } from "./src/WebClientGateway.js";
import { Logger } from "./src/Logger.js";

const port = Number(process.env.PORT || 8787);
const app = express();
const server = http.createServer(app);
const logger = new Logger({
  logRoot: fileURLToPath(new URL("../logs", import.meta.url)),
});

app.get("/health", (_request, response) => {
  response.json({
    ok: true,
    service: "uniguri-chat-backend",
  });
});

new WebClientGateway({
  server,
  logger,
});

server.listen(port, () => {
  logger.info("server.listen", { port });
});
