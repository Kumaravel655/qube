import type { RunEvent } from "@/lib/types";

export class RunWebSocket {
  private ws: WebSocket | null = null;
  private reconnectAttempts = 0;
  private readonly maxReconnects = 5;
  private shouldReconnect = true;

  constructor(
    private readonly runId: string,
    private readonly token: string,
    private readonly onEvent: (event: RunEvent) => void,
  ) {}

  connect() {
    const base = process.env.NEXT_PUBLIC_WS_URL || "ws://localhost/ws";
    const url = `${base}/ws/runs/${this.runId}/logs?token=${this.token}`;
    this.ws = new WebSocket(url);

    this.ws.onopen = () => {
      this.reconnectAttempts = 0;
    };

    this.ws.onmessage = (event) => {
      const payload = JSON.parse(event.data) as RunEvent;
      this.onEvent(payload);
      if (payload.type === "run_complete") {
        this.shouldReconnect = false;
      }
    };

    this.ws.onclose = (event) => {
      if (!this.shouldReconnect) {
        return;
      }
      if (event.code !== 1000 && this.reconnectAttempts < this.maxReconnects) {
        const delay = 1000 * 2 ** this.reconnectAttempts;
        this.reconnectAttempts += 1;
        setTimeout(() => this.connect(), delay);
      }
    };
  }

  disconnect() {
    this.shouldReconnect = false;
    this.ws?.close(1000);
  }
}
