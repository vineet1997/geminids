import { test } from "node:test";
import assert from "node:assert/strict";
import { prepareRoads, rankRegions } from "../src/travel/regions.mjs";
import { clipNetwork, permitted } from "../src/travel/roads.mjs";
import { hour } from "../src/travel/recommend.mjs";
const home = ["Origin", 28, 77],
  times = [2 * hour, 3 * hour, 4 * hour];
test("an unnamed road crosses tiny polygon lobes and an internal hole, even with both endpoints outside", () => {
  const ring = (l, r) => [
    [l, 28],
    [r, 28],
    [r, 28.02],
    [l, 28.02],
    [l, 28],
  ];
  const shape = {
    type: "MultiPolygon",
    coordinates: [
      [
        ring(77.001, 77.04),
        [
          [77.02, 28.002],
          [77.03, 28.002],
          [77.03, 28.015],
          [77.02, 28.015],
          [77.02, 28.002],
        ],
      ],
      [ring(77.041, 77.042)],
    ],
  };
  const road = {
    points: [
      [76.999, 28.01],
      [77.049, 28.01],
    ],
    name: "",
    k: "secondary",
  };
  const net = clipNetwork(shape, [
    { a: road.points[0], b: road.points[1], k: road.k, name: "" },
  ]);
  const total = net.lines.reduce((sum, row) => sum + row[4] - row[2], 0);
  assert(Math.abs(total - 0.03) < 1e-7);
  for (const line of net.lines) assert(line[4] <= 77.02 || line[2] >= 77.03);
});
test("private, restricted and tunnel segments do not become candidate stops", () => {
  for (const props of [
    { motor_vehicle: "no" },
    { access: "private" },
    { tunnel: "yes" },
    { vehicle: "delivery" },
  ])
    assert(!permitted({ highway: "unclassified", ...props }));
  assert(permitted({ highway: "unclassified" }));
});
test("choose continuous road stretches independent of names, suppress a spike or isolated fragment, rescore with sky hour", () => {
  const network = prepareRoads({
    names: ["unclassified|"],
    lines: [
      [1, 0, 77, 28.1, 77.007, 28.1],
      [2, 0, 77.007, 28.1, 77.014, 28.1],
      [3, 0, 77.2, 28.15, 77.207, 28.15],
      [4, 0, 77.207, 28.15, 77.214, 28.15],
      [5, 0, 77.3, 28.2, 77.301, 28.2],
    ],
  });
  const score = ([, y], t) =>
    y === 28
      ? 0.5
      : y === 28.1
        ? t === 4 * hour
          ? 1
          : 2.5
        : y === 28.15
          ? t === 2 * hour
            ? 1
            : 2
          : 5;
  const r = (t) => rankRegions(network, home, score, times, t, 60, 0);
  assert.equal(r(2 * hour).picks[0].p[1], 28.1);
  assert.equal(r(3 * hour).picks[0].p[1], 28.15);
  assert.equal(r(2 * hour).picks.length, 2);
  assert.equal(r(2 * hour).picks[0].lines.length, 2);
  assert.equal(r(2 * hour).picks[0].peak, 2.5);
  assert.equal(r(4 * hour).picks.length, 0);
});
