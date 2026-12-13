import type { Webhook, WebhooksResource } from "../types.js";
import type { RequestFn } from "./rounds.js";

/** Creates the project webhook CRUD resource bound to a transport request. */
export function createWebhooksResource(request: RequestFn): WebhooksResource {
  return {
    list(projectId) {
      return request<{ items: Webhook[] }>(
        "GET",
        `/projects/${encodeURIComponent(projectId)}/webhooks`,
      );
    },

    create(projectId, body) {
      return request<Webhook>(
        "POST",
        `/projects/${encodeURIComponent(projectId)}/webhooks`,
        { body },
      );
    },

    update(projectId, webhookId, body) {
      return request<Webhook>(
        "PATCH",
        `/projects/${encodeURIComponent(projectId)}/webhooks/${encodeURIComponent(webhookId)}`,
        { body },
      );
    },

    delete(projectId, webhookId) {
      return request<void>(
        "DELETE",
        `/projects/${encodeURIComponent(projectId)}/webhooks/${encodeURIComponent(webhookId)}`,
      );
    },

    test(projectId, webhookId) {
      return request<{
        delivered: boolean;
        status: number | null;
        delivery_id: string;
        has_secret: boolean;
      }>(
        "POST",
        `/projects/${encodeURIComponent(projectId)}/webhooks/${encodeURIComponent(webhookId)}/test`,
      );
    },
  };
}
