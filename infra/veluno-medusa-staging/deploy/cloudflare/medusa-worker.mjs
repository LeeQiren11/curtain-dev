import { DurableObject } from "cloudflare:workers";

const port = 9000;
const required = ["DATABASE_URL", "JWT_SECRET", "COOKIE_SECRET", "STORE_CORS", "ADMIN_CORS", "AUTH_CORS"];

export class MedusaBackend extends DurableObject {
  starting;

  async ensureReady() {
    const container = this.ctx.container;
    if (!container.running) {
      const env = Object.fromEntries(required.map((key) => [key, this.env[key]]));
      if (required.some((key) => !env[key])) throw new Error("Missing Medusa configuration");
      if (this.env.REDIS_URL) env.REDIS_URL = this.env.REDIS_URL;
      await container.start({ image: container.images.base, instance: "standard-2", enableInternet: true, env });
    }
    await container.setInactivityTimeout(120_000);
    const endpoint = container.getTcpPort(port);
    for (let attempt = 0; attempt < 40; attempt += 1) {
      try {
        const response = await endpoint.fetch("http://localhost/health");
        const ready = response.ok;
        await response.body?.cancel();
        if (ready) return endpoint;
      } catch {
        // The process can take several seconds to start.
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    throw new Error("Medusa failed its readiness check");
  }

  async fetch(request) {
    this.starting ??= this.ensureReady().finally(() => { this.starting = undefined; });
    try {
      const endpoint = await this.starting;
      const url = new URL(request.url);
      url.protocol = "http:";
      url.host = "container";
      const forwarded = new Request(url, request);
      forwarded.headers.delete("host");
      return await endpoint.fetch(forwarded);
    } catch {
      return new Response("Medusa staging is unavailable", { status: 503 });
    }
  }
}

export default {
  fetch(request, env) {
    return env.MEDUSA_BACKEND.getByName("staging").fetch(request);
  },
};
