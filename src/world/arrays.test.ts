import { expect, test } from "vitest";
import { replaceFront } from "./arrays";

test("the first n of a list replaced by a county's worth of items (spreading them into a call overflowed the stack)", () => {
  const list = [-1, -2, -3, 7, 8];
  const many = Array.from({ length: 600_000 }, (_, i) => i);
  replaceFront(list, 3, many);
  expect(list.length).toBe(600_002);
  expect(list.slice(0, 2)).toEqual([0, 1]);
  expect(list.slice(-3)).toEqual([599_999, 7, 8]);
  replaceFront(list, 600_000, [9]);
  expect(list).toEqual([9, 7, 8]);
});
