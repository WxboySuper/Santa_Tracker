import { beforeEach, describe, expect, it, vi } from "vitest";
import { featureAccess } from "@/lib/access";
import { loadRouteNodesRaw } from "@/lib/locations";
import { dynamic, GET } from "./route";

vi.mock("@/lib/access", () => ({
  featureAccess: vi.fn(),
  closedResponse: () => new Response(JSON.stringify({ error: "Not found" }), { status: 404, headers: { "Cache-Control": "private, no-store" } }),
}));
vi.mock("@/lib/locations", () => ({ loadRouteNodesRaw: vi.fn() }));

const request = () => new Request("https://example.test/api/route");

describe("route API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(loadRouteNodesRaw).mockResolvedValue([{ id: "a", type: "START", location: { lat: 90, lng: 0 } }] as never);
  });

  it("is never prerendered or statically optimized", () => {
    expect(dynamic).toBe("force-dynamic");
  });

  it("serves the route with a shared-cache header when the tracker is open", async () => {
    vi.mocked(featureAccess).mockResolvedValue("open");
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toContain("s-maxage=10");
    const body = await response.json() as { route_nodes: unknown[]; version: string; serverTime?: unknown };
    expect(body.route_nodes).toEqual([{ id: "a", type: "START", location: { lat: 90, lng: 0 } }]);
    expect(body.version).toMatch(/^sha256-[a-f0-9]{64}$/);
    expect(body).not.toHaveProperty("serverTime");
  });

  it("serves an admin preview as private no-store so it cannot reach visitors", async () => {
    vi.mocked(featureAccess).mockResolvedValue("admin");
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("answers a closed gate with an uncacheable 404 and never reads the route", async () => {
    vi.mocked(featureAccess).mockResolvedValue("closed");
    const response = await GET(request());
    expect(response.status).toBe(404);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(loadRouteNodesRaw).not.toHaveBeenCalled();
  });

  it.each(["open", "admin"] as const)("never caches the error 404 (access=%s)", async (access) => {
    vi.mocked(featureAccess).mockResolvedValue(access);
    vi.mocked(loadRouteNodesRaw).mockRejectedValue(new Error("store unavailable"));
    const logError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const response = await GET(request());
    expect(response.status).toBe(404);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(logError).toHaveBeenCalledWith("Santa route error", expect.any(Error));
    logError.mockRestore();
  });
});
