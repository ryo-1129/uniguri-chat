export class WebSocketUpgradeRouter {
  constructor({ server, logger }) {
    this.logger = logger;
    this.routes = new Map();

    server.on("upgrade", (request, socket, head) => {
      this.handleUpgrade(request, socket, head);
    });
  }

  register(pathname, handler) {
    this.routes.set(pathname, handler);
  }

  handleUpgrade(request, socket, head) {
    const url = new URL(request.url, "http://localhost");
    const handler = this.routes.get(url.pathname);

    if (!handler) {
      this.logger.info("websocket.upgrade.rejected", { path: url.pathname });
      socket.destroy();
      return;
    }

    handler(request, socket, head, url);
  }
}
