import { CodexProxyGateway } from "./CodexProxyGateway.js";
import { WebSocketUpgradeRouter } from "./WebSocketUpgradeRouter.js";

export class WebClientGateway {
  constructor({
    server,
    logger,
    codexUpstreamUrl = process.env.CODEX_APP_SERVER_WS || "ws://127.0.0.1:4500",
  }) {
    const router = new WebSocketUpgradeRouter({ server, logger });
    const codexProxyGateway = new CodexProxyGateway({
      upstreamUrl: codexUpstreamUrl,
      logger,
    });

    router.register("/codex", (request, socket, head) => {
      codexProxyGateway.handleUpgrade(request, socket, head);
    });

    this.router = router;
    this.codexProxyGateway = codexProxyGateway;
  }
}
