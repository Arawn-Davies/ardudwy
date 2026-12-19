import { expect, test } from "vitest";
import { SEA_LEVEL } from "../shared/look";
import { REGION_API } from "./api";
import { region } from "./active";

test("the default region is Gogledd Cymru, served from its own path", () => {
  const r = region();
  expect(r.api).toBe(REGION_API);
  expect(r.id).toBe("gogledd-cymru");
  expect(r.names).toEqual({ en: "North Wales", cy: "Gogledd Cymru" });
  expect(r.worldPath).toBe("regions/gogledd-cymru/");
  expect(r.seaLevel).toBe(0.4);
  expect(SEA_LEVEL).toBe(r.seaLevel);
  // south-west of the castle, level with its towers, looking north-east at it
  expect(r.start).toEqual({ x: -250, z: 250, y: 75, yaw: -Math.PI / 4, pitch: -0.05 });
});
