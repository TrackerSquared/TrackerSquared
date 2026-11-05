import { beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import {
    boolParam,
    dateTimeParam,
    intParam,
    listParam,
    migrateStoredKeys,
    oneOfParam,
    optionalParam,
    parseFlags,
    rememberParam,
    parseRememberedParam,
    readStored,
    readStoredRaw,
    removeStored,
    resolveParam,
    storageKey,
    stringParam,
    subscribeStored,
    writeParam,
    writeStored,
} from "./viewState.ts";

class MemoryStorage implements Storage {
    private items = new Map<string, string>();
    get length() { return this.items.size; }
    clear() { this.items.clear(); }
    getItem(key: string) { return this.items.get(key) ?? null; }
    key(i: number) { return [...this.items.keys()][i] ?? null; }
    removeItem(key: string) { this.items.delete(key); }
    setItem(key: string, value: string) { this.items.set(key, String(value)); }
}

let store: MemoryStorage;
beforeEach(() => {
    store = new MemoryStorage();
    Object.defineProperty(globalThis, "localStorage", { value: store, configurable: true, writable: true });
});

const SORTS = ["buffer-desc", "name-asc"] as const;
const sortParam = oneOfParam(SORTS);

describe("param codecs", () => {
    it("oneOf accepts only the listed values", () => {
        assert.equal(sortParam.parse("name-asc"), "name-asc");
        assert.equal(sortParam.parse("nonsense"), undefined);
        assert.equal(sortParam.parse(""), undefined);
    });

    it("int rejects non-integers and values below min", () => {
        const p = intParam({ min: 1 });
        assert.equal(p.parse("25"), 25);
        assert.equal(p.parse("0"), undefined);
        assert.equal(p.parse("2.5"), undefined);
        assert.equal(p.parse("10abc"), undefined);
        assert.equal(p.parse(""), undefined);
        assert.equal(p.parse("99999999999999999999"), undefined);
        assert.equal(intParam().parse("-3"), -3);
    });

    it("bool reads only true and false", () => {
        assert.equal(boolParam.parse("true"), true);
        assert.equal(boolParam.parse("false"), false);
        assert.equal(boolParam.parse("1"), undefined);
    });

    it("list round-trips and rejects any bad item", () => {
        const p = listParam(intParam({ min: 1 }));
        assert.deepEqual(p.parse("3,1,2"), [3, 1, 2]);
        assert.equal(p.format([3, 1, 2]), "3,1,2");
        assert.deepEqual(p.parse(""), []);
        assert.equal(p.parse("1,x"), undefined);
        assert.equal(p.parse("1,,2"), undefined);
    });

    it("dateTime round-trips local YYYY-MM-DDTHH:mm and rejects impossible values", () => {
        const d = dateTimeParam.parse("2026-03-09T14:05")!;
        assert.equal(d.getFullYear(), 2026);
        assert.equal(d.getMonth(), 2);
        assert.equal(d.getDate(), 9);
        assert.equal(d.getHours(), 14);
        assert.equal(d.getMinutes(), 5);
        assert.equal(dateTimeParam.format(d), "2026-03-09T14:05");
        assert.equal(dateTimeParam.parse("2026-02-31T10:00"), undefined);
        assert.equal(dateTimeParam.parse("2026-03-09T25:00"), undefined);
        assert.equal(dateTimeParam.parse("2026-03-09"), undefined);
        assert.equal(dateTimeParam.parse("yesterday"), undefined);
    });

    it("optional reads an empty or missing value as null and keeps the default out of the URL", () => {
        const p = optionalParam(intParam({ min: 1 }));
        assert.equal(p.parse(""), null);
        assert.equal(p.parse("4"), 4);
        assert.equal(p.parse("0"), undefined);
        assert.equal(p.format(null), "");
        const params = new URLSearchParams("n=4");
        writeParam(params, "n", p, null, null);
        assert.equal(params.toString(), "");
    });

    it("string keeps the value as given", () => {
        assert.equal(stringParam.parse(" a b "), " a b ");
    });
});

describe("writeParam", () => {
    it("sets a non-default value", () => {
        const params = new URLSearchParams("tab=x");
        writeParam(params, "sort", sortParam, "name-asc", "buffer-desc");
        assert.equal(params.toString(), "tab=x&sort=name-asc");
    });

    it("removes the param when the value is the default", () => {
        const params = new URLSearchParams("tab=x&sort=name-asc");
        writeParam(params, "sort", sortParam, "buffer-desc", "buffer-desc");
        assert.equal(params.toString(), "tab=x");
    });

    it("compares list defaults by value, not identity", () => {
        const params = new URLSearchParams("ids=1,2");
        writeParam(params, "ids", listParam(intParam()), [], []);
        assert.equal(params.toString(), "");
    });
});

describe("resolveParam", () => {
    it("uses a readable URL value, ignoring any remembered one", () => {
        assert.deepEqual(resolveParam("name-asc", sortParam, "buffer-desc", "buffer-desc"), { value: "name-asc", fix: "none" });
    });

    it("uses the default when the URL has nothing and nothing is remembered", () => {
        assert.deepEqual(resolveParam(null, sortParam, "buffer-desc"), { value: "buffer-desc", fix: "none" });
    });

    it("uses and fills in a remembered value when the URL has nothing", () => {
        assert.deepEqual(resolveParam(null, sortParam, "buffer-desc", "name-asc"), { value: "name-asc", fix: "fill" });
    });

    it("leaves the URL alone when the remembered value is the default", () => {
        assert.deepEqual(resolveParam(null, sortParam, "buffer-desc", "buffer-desc"), { value: "buffer-desc", fix: "none" });
    });

    it("removes an unreadable value and shows the default", () => {
        assert.deepEqual(resolveParam("nonsense", sortParam, "buffer-desc"), { value: "buffer-desc", fix: "remove" });
    });

    it("replaces an unreadable value with the remembered one", () => {
        assert.deepEqual(resolveParam("nonsense", sortParam, "buffer-desc", "name-asc"), { value: "name-asc", fix: "fill" });
    });

    it("treats an empty value as unreadable when the codec does", () => {
        assert.deepEqual(resolveParam("", sortParam, "buffer-desc"), { value: "buffer-desc", fix: "remove" });
    });
});

describe("parseRememberedParam", () => {
    it("reads a stored string through the codec", () => {
        assert.equal(parseRememberedParam(JSON.stringify("name-asc"), sortParam), "name-asc");
    });

    it("ignores values the codec rejects, non-strings and bad JSON", () => {
        assert.equal(parseRememberedParam(JSON.stringify("gone-asc"), sortParam), undefined);
        assert.equal(parseRememberedParam("5", intParam()), undefined);
        assert.equal(parseRememberedParam("{", sortParam), undefined);
        assert.equal(parseRememberedParam(null, sortParam), undefined);
    });
});

describe("rememberParam", () => {
    it("stores a value that parseRememberedParam reads back", () => {
        rememberParam("k", sortParam, "name-asc");
        assert.equal(parseRememberedParam(readStoredRaw("k"), sortParam), "name-asc");
    });
});

describe("parseFlags", () => {
    const defaults = { a: true, b: false };

    it("takes stored booleans for known flags", () => {
        assert.deepEqual(parseFlags({ a: false, b: true }, defaults), { a: false, b: true });
    });

    it("falls back per flag for missing or non-boolean values, and drops unknown ones", () => {
        assert.deepEqual(parseFlags({ a: "no", c: true }, defaults), { a: true, b: false });
    });

    it("falls back entirely for non-objects", () => {
        assert.deepEqual(parseFlags(null, defaults), defaults);
        assert.deepEqual(parseFlags("x", defaults), defaults);
    });
});

describe("storage", () => {
    const isBool = (v: unknown) => (typeof v === "boolean" ? v : undefined);

    it("builds keys as tracker_squared:<area>:<name>", () => {
        assert.equal(storageKey("trackers", "sort"), "tracker_squared:trackers:sort");
    });

    it("round-trips JSON values", () => {
        writeStored("k", { a: [1, 2] });
        assert.deepEqual(readStored("k", (v) => v), { a: [1, 2] });
    });

    it("returns undefined for missing, malformed or rejected values", () => {
        assert.equal(readStored("missing", isBool), undefined);
        store.setItem("bad", "{");
        assert.equal(readStored("bad", isBool), undefined);
        writeStored("wrong", "yes");
        assert.equal(readStored("wrong", isBool), undefined);
    });

    it("removes values", () => {
        writeStored("k", true);
        removeStored("k");
        assert.equal(readStoredRaw("k"), null);
    });

    it("tells subscribers about writes to their key only, until unsubscribed", () => {
        let calls = 0;
        const unsubscribe = subscribeStored("watched", () => calls++);
        writeStored("watched", 1);
        writeStored("other", 1);
        removeStored("watched");
        assert.equal(calls, 2);
        unsubscribe();
        writeStored("watched", 2);
        assert.equal(calls, 2);
    });

    it("keeps working when storage throws", () => {
        const throwing = {
            getItem() { throw new Error("blocked"); },
            setItem() { throw new Error("blocked"); },
            removeItem() { throw new Error("blocked"); },
        };
        Object.defineProperty(globalThis, "localStorage", { value: throwing, configurable: true, writable: true });
        const originalError = console.error;
        console.error = () => {};
        try {
            assert.equal(readStoredRaw("k"), null);
            assert.doesNotThrow(() => writeStored("k", 1));
            assert.doesNotThrow(() => removeStored("k"));
            assert.doesNotThrow(() => migrateStoredKeys([["a", "b"]]));
        } finally {
            console.error = originalError;
        }
    });
});

describe("migrateStoredKeys", () => {
    it("moves an old value to the new key and removes the old one", () => {
        store.setItem("old", "[1]");
        migrateStoredKeys([["old", "new"]]);
        assert.equal(store.getItem("new"), "[1]");
        assert.equal(store.getItem("old"), null);
    });

    it("keeps a value already at the new key and still removes the old one", () => {
        store.setItem("old", "[1]");
        store.setItem("new", "[2]");
        migrateStoredKeys([["old", "new"]]);
        assert.equal(store.getItem("new"), "[2]");
        assert.equal(store.getItem("old"), null);
    });

    it("does nothing when there is nothing to move, so it can run every load", () => {
        store.setItem("new", "[2]");
        migrateStoredKeys([["old", "new"]]);
        migrateStoredKeys([["old", "new"]]);
        assert.equal(store.getItem("new"), "[2]");
        assert.equal(store.length, 1);
    });
});
