import { test } from "node:test";
import assert from "node:assert/strict";
import { matchParams } from "./routeParams.ts";
import { routeLabel } from "./routeMeta.ts";

test("matchParams decodes params like useParams", () => {
    assert.deepEqual(matchParams("/pathways/tracker/:name", "/pathways/tracker/Great%20Poster%20Wall"), { name: "Great Poster Wall" });
});

test("matchParams decodes an encoded slash inside a param", () => {
    assert.deepEqual(matchParams("/pathways/tracker/:name", "/pathways/tracker/A%2FB"), { name: "A/B" });
});

test("matchParams keeps a malformed escape as typed", () => {
    assert.deepEqual(matchParams("/pathways/tracker/:name", "/pathways/tracker/100%"), { name: "100%" });
});

test("matchParams returns null for a path that doesn't match", () => {
    assert.equal(matchParams("/pathways/tracker/:name", "/trackers/blutopia"), null);
});

test("routeLabel names a pathway tracker with its decoded name", () => {
    assert.equal(routeLabel("/pathways/tracker/Great%20Poster%20Wall"), "Great Poster Wall");
});
