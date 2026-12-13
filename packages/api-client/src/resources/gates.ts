import type { GateListResponse, GateRecord, GatesResource } from "../types.js";
import type { RequestFn } from "./rounds.js";

/** Creates the offline regression gate resource bound to a transport request. */
export function createGatesResource(request: RequestFn): GatesResource {
  return {
    create(projectId, body) {
      return request<GateRecord>(
        "POST",
        `/projects/${encodeURIComponent(projectId)}/gates`,
        { body },
      );
    },

    list(projectId, query) {
      return request<GateListResponse>(
        "GET",
        `/projects/${encodeURIComponent(projectId)}/gates`,
        { query },
      );
    },

    get(gateRunId) {
      return request<GateRecord>(
        "GET",
        `/gates/${encodeURIComponent(gateRunId)}`,
      );
    },
  };
}
