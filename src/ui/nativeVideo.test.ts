import { describe, expect, it } from "vitest";
import { DEFAULT_NATIVE_VIDEO, nativeVideoFailed, parseNativeVideo } from "./nativeVideo";

describe("the native ports' renderer settings", () => {
  it("start on Classic, the scans at full size", () => {
    expect(DEFAULT_NATIVE_VIDEO).toEqual({ engine: "classic", textures: 1 });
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
