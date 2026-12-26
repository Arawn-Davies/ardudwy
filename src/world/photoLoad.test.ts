import * as THREE from "three";
import { afterEach, expect, test, vi } from "vitest";
import { loadPhotoSet } from "./photo";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test("a busy texture host recovers in place and permanent failures report the original URL", async () => {
  vi.useFakeTimers();
  let attempts = 0;
  const fetch = vi.fn(async (url: string) => {
    if (url.endsWith("normal.jpg")) return new Response(null, {status:404});
    if (url.endsWith("color.jpg") && !attempts++) return new Response(null, {status:503});
    return new Response("image");
  });
  vi.stubGlobal("fetch", fetch);
  const image = { width: 64, height: 64 } as HTMLImageElement;
  vi.spyOn(THREE.ImageLoader.prototype, "loadAsync").mockResolvedValue(image);
  const release = vi.spyOn(URL, "revokeObjectURL");
  const failed = vi.fn();
  const set = loadPhotoSet("road", "/test/", failed);
  expect(loadPhotoSet("road", "/test/")).toBe(set);
  await vi.runAllTimersAsync();
  expect(fetch).toHaveBeenCalledTimes(4);
  expect(set.color.image).toBe(image);
  expect(set.color.version).toBe(1);
  expect(set.color.colorSpace).toBe(THREE.SRGBColorSpace);
  expect(set.roughness.colorSpace).toBe(THREE.NoColorSpace);
  expect(release).toHaveBeenCalledTimes(2);
  expect(failed).toHaveBeenCalledExactlyOnceWith("/test/road/normal.jpg");
});
