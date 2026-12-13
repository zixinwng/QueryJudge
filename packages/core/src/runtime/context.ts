import { createMiddleware } from "hono/factory";
import type { Context, Env as HonoEnv } from "hono";
import type { SessionData } from "../auth/session";
import type { Database } from "../db/database";
import type { Services } from "./services";

export interface AuthVariables {
  session: SessionData;
  authMethod: "session" | "token";
}

export interface AppEnv {
  Bindings: Record<string, unknown>;
  Variables: AuthVariables & { services: Services };
}

/** Any context whose variables carry request services. Hono's `Context` is
 * invariant in its env (because of `set`), so handlers on a richer env such
 * as `TenantAppEnv` would not be assignable to `Context<AppEnv>` directly. */
interface ServicesEnv extends HonoEnv {
  Variables: { services: Services };
}

/** Request-scoped services, installed by `withServices` at the app entry. */
export function services<E extends ServicesEnv>(c: Context<E>): Services {
  const value = c.get("services");
  if (!value) {
    throw new Error("services not initialized: withServices middleware missing");
  }
  return value;
}

export function dbFor<E extends ServicesEnv>(c: Context<E>): Database {
  return services(c).db;
}

/** Builds the platform services once per request and stores them on the
 * context so handlers and domain code never touch raw bindings. */
export function withServices(
  buildServices: (
    bindings: Record<string, unknown>,
  ) => Services | Promise<Services>,
) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const built = await buildServices(c.env);
    if (built.background) {
      c.set("services", built);
    } else {
      // Cloudflare exposes ExecutionContext.waitUntil; Node (and Hono's
      // app.request tests) do not. Fall back to a detached promise there.
      c.set("services", {
        ...built,
        background: {
          waitUntil(promise: Promise<unknown>) {
            try {
              c.executionCtx.waitUntil(promise);
            } catch {
              void promise.catch((error) => {
                console.error("background task failed:", error);
              });
            }
          },
        },
      });
    }
    await next();
  });
}
