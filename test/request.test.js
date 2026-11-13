import { test } from "node:test";
import assert from "node:assert/strict";

import { comment, reply, sign, newsecret } from "../../boca/src/event.js";
import {
    REACTION, request, hasit, offer, back, board, similar
} from "../src/request.js";

const PRODUCT = "https://example.com/app";
const OTHER = "https://example.org/tool";
const ADA = newsecret();
const GRACE = newsecret();
const LIN = newsecret();

function signed(secret, draft) {
    return sign(secret, draft);
}

// --- drafts -----------------------------------------------------------------

test("a request is a comment on the product labelled request", () => {
    const draft = request(PRODUCT, "dark mode", 10);
    assert.equal(draft.kind, 1111);
    assert.deepEqual(draft.tags.find(([n]) => n === "I"), ["I", PRODUCT]);
    assert.deepEqual(draft.tags.at(-1), ["t", "request"]);
    assert.equal(draft.content, "dark mode");
});

test("a has-it answer replies to the request and names the other product", () => {
    const asked = signed(ADA, request(PRODUCT, "dark mode", 10));
    const draft = hasit(PRODUCT, asked, OTHER + "#top", "it has it", 11);
    assert.ok(draft.tags.some(([n, v]) => n === "e" && v === asked.id));
    assert.deepEqual(draft.tags.slice(-2), [["t", "has-it"], ["r", OTHER]]);
});

test("a has-it answer refuses a link no reader can open", () => {
    const asked = signed(ADA, request(PRODUCT, "dark mode", 10));
    assert.throws(() => hasit(PRODUCT, asked, "ftp://x", "", 11),
        /not a web page/);
});

test("an offer replies to the request labelled offer", () => {
    const asked = signed(ADA, request(PRODUCT, "dark mode", 10));
    assert.deepEqual(offer(PRODUCT, asked, "I will", 12).tags.at(-1),
        ["t", "offer"]);
});

test("backing is a NIP-25 like of the request", () => {
    const asked = signed(ADA, request(PRODUCT, "dark mode", 10));
    assert.deepEqual(back(asked, 13), {
        kind: REACTION, created_at: 13, content: "+",
        tags: [["e", asked.id], ["p", asked.pubkey], ["k", "1111"]]
    });
});

// --- the board --------------------------------------------------------------

function scene() {
    const dark = signed(ADA, request(PRODUCT, "Dark mode for the editor", 10));
    const csv = signed(GRACE, request(PRODUCT, "Export to CSV", 20));
    const plain = signed(LIN, comment(PRODUCT, "Nice app", 5));
    const has = signed(GRACE, hasit(PRODUCT, dark, OTHER, "here", 30));
    const offered = signed(LIN, offer(PRODUCT, dark, "I can", 31));
    const talk = signed(ADA, reply(PRODUCT, dark, "thanks", 32));
    return { dark, csv, plain, has, offered, talk };
}

test("the board holds only requests, each with its answers sorted out", () => {
    const s = scene();
    const comments = [s.dark, s.csv, s.plain, s.has, s.offered, s.talk];
    const [first, second] = board(PRODUCT, comments, []);
    assert.equal(first.event.id, s.dark.id);
    assert.deepEqual(first.hasit.map((n) => [n.event.id, n.link]),
        [[s.has.id, OTHER]]);
    assert.deepEqual(first.offers.map((n) => n.event.id), [s.offered.id]);
    assert.deepEqual(first.talk.map((n) => n.event.id), [s.talk.id]);
    assert.equal(second.event.id, s.csv.id);
    assert.equal(board(PRODUCT, comments, []).length, 2);
});

test("a request is backed once per key, by valid likes only", () => {
    const s = scene();
    const likes = [
        signed(ADA, back(s.csv, 40)),
        signed(ADA, back(s.csv, 41)),
        signed(GRACE, back(s.csv, 42)),
        signed(LIN, { ...back(s.csv, 43), content: "-" }),
        { ...signed(LIN, back(s.csv, 44)), sig: "0".repeat(128) },
        signed(LIN, { ...back(s.csv, 45), kind: 1 })
    ];
    const [first, second] = board(PRODUCT, [s.dark, s.csv], likes);
    assert.equal(first.event.id, s.csv.id);
    assert.equal(first.backers, 2);
    assert.equal(second.backers, 0);
});

test("equally backed requests stand oldest first", () => {
    const s = scene();
    const ids = board(PRODUCT, [s.csv, s.dark], []).map((c) => c.event.id);
    assert.deepEqual(ids, [s.dark.id, s.csv.id]);
});

test("a has-it link a reader cannot open is not linked", () => {
    const s = scene();
    const bad = signed(GRACE, {
        ...reply(PRODUCT, s.dark, "x", 33),
        tags: [...reply(PRODUCT, s.dark, "x", 33).tags,
            ["t", "has-it"], ["r", "javascript:alert(1)"]]
    });
    const [first] = board(PRODUCT, [s.dark, bad], []);
    assert.equal(first.hasit[0].link, null);
});

// --- similar wording --------------------------------------------------------

test("similar requests come closest first and unrelated ones not at all", () => {
    const s = scene();
    const cards = board(PRODUCT, [s.dark, s.csv], []);
    const found = similar("a dark theme for the editor", cards);
    assert.deepEqual(found.map((c) => c.event.id), [s.dark.id]);
    assert.deepEqual(similar("export data as csv or dark", cards)
        .map((c) => c.event.id), [s.csv.id, s.dark.id]);
});

test("a draft with no words of three letters matches nothing", () => {
    const s = scene();
    const terse = signed(LIN, request(PRODUCT, "UI?", 50));
    const cards = board(PRODUCT, [s.dark, terse], []);
    assert.deepEqual(similar("a b", cards), []);
    assert.deepEqual(similar("", board(PRODUCT, [], [])), []);
});
