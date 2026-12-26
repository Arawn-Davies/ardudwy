import { describe, expect, it } from "vitest";
import { DEFAULT_NATIVE_VIDEO, nativeVideoFailed, parseNativeVideo } from "./nativeVideo";

describe("the native ports' renderer settings", () => {
  it("start on ERYRI, the scans at full size", () => {
    expect(DEFAULT_NATIVE_VIDEO).toEqual({ engine: "eryri", textures: 1 });
    expect(parseNativeVideo('{"engine":"classic"}').engine).toBe("classic");
    expect(parseNativeVideo(null)).toEqual(DEFAULT_NATIVE_VIDEO);
  });

  it("keep what was chosen", () => {
    expect(parseNativeVideo(JSON.stringify({ engine: "eryri", textures: 4 }))).toEqual({ engine: "eryri", textures: 4 });
    expect(parseNativeVideo(JSON.stringify({ engine: "eryri", textures: 2 }))).toEqual({ engine: "eryri", textures: 2 });
  });

  it("take anything else as the default, a field at a time", () => {
    expect(parseNativeVideo("not json")).toEqual(DEFAULT_NATIVE_VIDEO);
    expect(parseNativeVideo(JSON.stringify({ engine: "vulkan", textures: 3 }))).toEqual(DEFAULT_NATIVE_VIDEO);
    expect(parseNativeVideo(JSON.stringify({ engine: "eryri" }))).toEqual({ engine: "eryri", textures: 1 });
    expect(parseNativeVideo("[]")).toEqual(DEFAULT_NATIVE_VIDEO);
  });

  it("go back to Classic when ERYRI can't start, keeping the texture quality, with the reason to tell", () => {
    const v = { engine: "eryri" as const, textures: 2 as const };
    const back = nativeVideoFailed(v, "a shader didn't compile");
    expect(back.video).toEqual({ engine: "classic", textures: 2 });
    expect(back.note).toBe("a shader didn't compile");
  });
});

it("keeps either adaptive target and rejects other values", () => {
  for (const target of [30, 60]) expect(parseNativeVideo(JSON.stringify({ target })).target).toBe(target);
  expect(parseNativeVideo('{"target":120}')).toEqual(DEFAULT_NATIVE_VIDEO);
});

it("persists the render distance within the web slider range across renderer changes", () => {
  for (const distance of [0.5, 0.75, 1, 1.25, 1.5]) {
    const video = parseNativeVideo(JSON.stringify({ distance }));
    expect(video.distance).toBe(distance);
    expect(nativeVideoFailed(video, "fallback").video.distance).toBe(distance);
  }
  expect(parseNativeVideo('{"distance":0}').distance).toBe(0.5);
  expect(parseNativeVideo('{"distance":100}').distance).toBe(1.5);
  expect(parseNativeVideo('{"distance":"bad"}')).toEqual(DEFAULT_NATIVE_VIDEO);
});
