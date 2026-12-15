import assert from "node:assert/strict";
import { test } from "node:test";
import {
  approaches,
  eligibleTags,
  fastRoadIndex,
} from "../src/travel/access.mjs";
const area = { p: ["Area 1", 28, 77], q: 2 };
test("A seed on an expressway never becomes the suggested destination", () => {
  const fast = fastRoadIndex({
    cells: [
      {
        parts: [
          { kind: "motorway", length: 2.22, a: [77, 27.99], b: [77, 28.01] },
        ],
      },
    ],
  });
  const rows = [
    ["motorway", "NE-4", [[77, 28]]],
    ["unclassified", "overpass", [[77.001, 28]]],
    ["residential", "test", [[77.009, 28]]],
    ["tertiary", "outside", [[77.04, 28]]],
  ];
  const options = approaches(
    area,
    rows,
    () => 2,
    1,
    () => true,
    fast,
  );
  assert.equal(options.length, 1);
  assert.equal(options[0].name, "test");
  assert.deepEqual(
    approaches(
      area,
      rows.slice(0, 2),
      () => 2,
      1,
      () => true,
      fast,
    ),
    [],
  );
});
test("Mapped parking is distinguished from ordinary roads. Outside options remain labelled.", () => {
  const rows = [
    ["residential", "A", [[77.007, 28]]],
    ["parking", "B", [[76.99, 28]], "24/7"],
    ["unclassified", "C", [[77.02, 28]]],
  ];
  const options = approaches(
    area,
    rows,
    () => 2,
    1,
    (p) => p[2] < 77.01,
    () => false,
  );
  assert.equal(options[0].kind, "parking");
  assert.equal(options[0].hours, "24/7");
  assert.equal(options[2].inside, false);
  assert.equal(options[1].kind, "residential");
});
test("Reject known barriers and unsuitable road classes before tiling", () => {
  for (const tags of [
    { motor_vehicle: "no" },
    { access: "private" },
    { access: "customers" },
    { "access:conditional": "yes @ (Mo-Fr)" },
    { tunnel: "yes" },
    { bridge: "yes" },
    { highway: "motorway" },
    { highway: "track" },
    { maxspeed: "80" },
    { "parking:both:restriction": "no_stopping" },
  ])
    assert.equal(eligibleTags(tags), false);
  assert(eligibleTags({ highway: "unclassified" }));
});
test("Traffic alone cannot qualify a visibly worse approach", () => {
  assert.equal(
    approaches(
      area,
      [["tertiary", "r", [[77.01, 28]]]],
      () => 1.2,
      1,
      () => true,
      () => false,
    ).length,
    0,
  );
});
