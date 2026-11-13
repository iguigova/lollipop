import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseHTML } from "linkedom";

import { KEY, start } from "../src/app.js";
import { sign, newsecret, pubkeyof } from "../../boca/src/event.js";
import { RELAYS } from "../../boca/src/relay.js";
import { relays } from "../../boca/test/fakes.js";
import { request, hasit, offer, back } from "../src/request.js";

const HTML = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const BOCA = JSON.parse(readFileSync(
    new URL("../../boca/package.json", import.meta.url), "utf8"));
const PRODUCT = "https://example.com/app";
const OTHER = "https://example.org/tool";
const ADA = newsecret();
const GRACE = newsecret();

// --- harness ----------------------------------------------------------------

function matches(filter, event) {
    const has = (name, values) => values === undefined
        || event.tags.some(([n, v]) => n === name && values.includes(v));
    return filter.kinds.includes(event.kind)
        && has("I", filter["#I"]) && has("e", filter["#e"]);
}

// A relay that keeps what it is sent and answers requests from it.
function relay(stored) {
    return (message, socket) => {
        const [type, second, filter] = message;
        if (type === "EVENT") {
            stored.push(second);
            socket.reply(JSON.stringify(["OK", second.id, true, ""]));
        }
        if (type === "REQ") {
            for (const e of stored.filter((e) => matches(filter, e))) {
                socket.reply(JSON.stringify(["EVENT", second, e]));
            }
            socket.reply(JSON.stringify(["EOSE", second]));
        }
    };
}

function storage(initial = {}) {
    const data = new Map(Object.entries(initial));
    return {
        getItem: (k) => (data.has(k) ? data.get(k) : null),
        setItem: (k, v) => data.set(k, v)
    };
}

async function settled() {
    for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
}

async function page({ search = `?product=${PRODUCT}`, stored = [],
    answer, options, keep = storage({ [KEY]: ADA }) } = {}) {
    const { document } = parseHTML(HTML);
    const fake = relays(answer ?? relay(stored), options);
    start({ doc: document, storage: keep, search: search,
        now: () => 100000, open: fake.open });
    await settled();
    return { doc: document, fake: fake, stored: stored };
}

function status(doc) {
    return doc.getElementById("status").textContent;
}

function cards(doc) {
    return [...doc.querySelectorAll("#board article")];
}

function click(node) {
    node.dispatchEvent(new node.ownerDocument.defaultView.Event("click"));
}

function submit(form) {
    const Event = form.ownerDocument.defaultView.Event;
    form.dispatchEvent(new Event("submit", { cancelable: true }));
}

function scene() {
    const dark = sign(GRACE, request(PRODUCT, "Dark mode for the editor", 10));
    const csv = sign(ADA, request(PRODUCT, "Export to CSV", 20));
    return [
        dark, csv,
        sign(ADA, hasit(PRODUCT, dark, OTHER, "it has it", 30)),
        sign(ADA, offer(PRODUCT, dark, "I can", 31)),
        sign(ADA, back(dark, 32))
    ];
}

// --- loading ----------------------------------------------------------------

test("with no product named the page asks nothing of the relays", async () => {
    const { doc, fake } = await page({ search: "" });
    assert.equal(fake.sent.length, 0);
    assert.equal(doc.getElementById("ask").hidden, true);
    assert.equal(doc.getElementById("identity").textContent,
        `You post as ${pubkeyof(ADA).slice(0, 8)}.`);
});

test("a product that is no web address is refused", async () => {
    const { doc, fake } = await page({ search: "?product=nonsense" });
    assert.equal(fake.sent.length, 0);
    assert.equal(status(doc), "Name a product by its web address.");
});

test("the board shows each request with its backers and answers", async () => {
    const { doc } = await page({ stored: scene() });
    const [first, second] = cards(doc);
    assert.equal(status(doc), "2 requests.");
    assert.match(first.querySelector("header").textContent, /· 1 backer$/);
    assert.equal(first.querySelector(".text").textContent,
        "Dark mode for the editor");
    const answers = [...first.querySelectorAll("ul li")]
        .map((li) => li.textContent);
    assert.deepEqual(answers, [`Has it: ${OTHER} it has it`,
        `Offer from ${pubkeyof(ADA).slice(0, 8)}: I can`]);
    assert.equal(first.querySelector("a").getAttribute("href"), OTHER);
    assert.match(second.querySelector("header").textContent, /0 backers$/);
});

test("the url field holds the product as the page names it", async () => {
    const { doc } = await page({ search: `?product=${PRODUCT}%23top` });
    assert.equal(doc.getElementById("url").value, PRODUCT);
    assert.equal(status(doc), "0 requests.");
});

test("the backers are asked for only when there are requests", async () => {
    const { fake } = await page();
    assert.equal(fake.sent.length, RELAYS.length);
});

test("a relay that does not answer is named", async () => {
    const { doc } = await page({ stored: scene(),
        options: { refuse: [RELAYS[1]] } });
    assert.equal(status(doc), `2 requests. ${RELAYS[1]} did not answer.`);
});

test("one request is counted in the singular", async () => {
    const { doc } = await page({ stored: scene().slice(1, 2) });
    assert.equal(status(doc), "1 request.");
});

test("when no relay answers the page says so", async () => {
    const { doc } = await page({ options: { refuse: RELAYS } });
    assert.equal(status(doc),
        "Could not load the requests: no relay answered.");
});

test("a has-it answer with no openable link shows no link", async () => {
    const [dark] = scene();
    const bad = sign(ADA, {
        ...offer(PRODUCT, dark, "x", 33),
        tags: [...hasit(PRODUCT, dark, OTHER, "x", 33).tags.slice(0, -1),
            ["r", "javascript:alert(1)"]]
    });
    const { doc } = await page({ stored: [dark, bad] });
    assert.equal(cards(doc)[0].querySelector("a"), null);
    assert.match(cards(doc)[0].querySelector("ul li").textContent,
        /\(no link\)/);
});

// --- posting ----------------------------------------------------------------

test("asking posts a signed request and redraws the board", async () => {
    const { doc, stored } = await page();
    doc.getElementById("text").value = "Offline mode";
    submit(doc.getElementById("request"));
    await settled();
    assert.equal(new Set(stored.map((e) => e.id)).size, 1);
    assert.equal(stored[0].pubkey, pubkeyof(ADA));
    assert.deepEqual(stored[0].tags.at(-1), ["t", "request"]);
    assert.equal(doc.getElementById("text").value, "");
    assert.equal(cards(doc).length, 1);
    assert.equal(status(doc), "Posted.");
});

test("typing shows the requests already asked in like words", async () => {
    const { doc } = await page({ stored: scene() });
    const text = doc.getElementById("text");
    const Event = doc.defaultView.Event;
    text.value = "a dark editor theme";
    text.dispatchEvent(new Event("input"));
    assert.equal(doc.getElementById("asked").hidden, false);
    assert.match(doc.querySelector("#similar li").textContent,
        /^Dark mode for the editor/);
    text.value = "";
    text.dispatchEvent(new Event("input"));
    assert.equal(doc.getElementById("asked").hidden, true);
});

test("backing a request posts a like and counts it", async () => {
    const { doc, stored } = await page({ stored: scene() });
    click(cards(doc)[1].querySelector("button"));
    await settled();
    assert.equal(stored.at(-1).kind, 7);
    assert.match(cards(doc)[0].querySelector("header").textContent,
        /1 backer$/);
});

test("a has-it answer posts the other product's address", async () => {
    const { doc, stored } = await page({ stored: scene() });
    const form = cards(doc)[1].querySelectorAll("form")[0];
    form.querySelector('[name="url"]').value = OTHER;
    form.querySelector('[name="note"]').value = "see here";
    submit(form);
    await settled();
    assert.deepEqual(stored.at(-1).tags.slice(-2),
        [["t", "has-it"], ["r", OTHER]]);
});

test("a has-it answer that is no web address is refused", async () => {
    const { doc, stored } = await page({ stored: scene() });
    const form = cards(doc)[0].querySelectorAll("form")[0];
    form.querySelector('[name="url"]').value = "nowhere";
    submit(form);
    await settled();
    assert.equal(stored.length, 5);
    assert.equal(status(doc), "That is not a web address.");
});

test("an offer posts a reply labelled offer", async () => {
    const { doc, stored } = await page({ stored: scene() });
    const form = cards(doc)[0].querySelectorAll("form")[1];
    form.querySelector('[name="text"]').value = "By Friday";
    submit(form);
    await settled();
    assert.deepEqual(stored.at(-1).tags.at(-1), ["t", "offer"]);
    assert.equal(stored.at(-1).content, "By Friday");
});

test("a post a relay misses names it, and one none take fails", async () => {
    const missing = RELAYS[2];
    const flaky = (stored) => (message, socket) => {
        if (message[0] === "EVENT" && socket.url === missing) {
            return socket.reply(JSON.stringify(
                ["OK", message[1].id, false, "blocked"]));
        }
        return relay(stored)(message, socket);
    };
    const stored = [];
    const { doc } = await page({ answer: flaky(stored), stored: stored });
    doc.getElementById("text").value = "Offline mode";
    submit(doc.getElementById("request"));
    await settled();
    assert.equal(status(doc), `Posted. ${missing} did not answer.`);

    const refusing = (message, socket) => (message[0] === "EVENT"
        ? socket.reply(JSON.stringify(["OK", message[1].id, false, "no"]))
        : relay([])(message, socket));
    const second = await page({ answer: refusing });
    second.doc.getElementById("text").value = "Offline mode";
    submit(second.doc.getElementById("request"));
    await settled();
    assert.equal(status(second.doc), "Could not post: no relay answered.");
});

// --- the key ----------------------------------------------------------------

test("a key is made once and kept in the browser", async () => {
    const keep = storage();
    await page({ search: "", keep: keep });
    const made = keep.getItem(KEY);
    assert.match(made, /^[0-9a-f]{64}$/);
    await page({ search: "", keep: keep });
    assert.equal(keep.getItem(KEY), made);
});

// --- the page ---------------------------------------------------------------

test("the import map pins the versions boca is built and tested with", () => {
    const map = JSON.parse(HTML.match(
        /<script type="importmap">([\s\S]*?)<\/script>/)[1]).imports;
    for (const [name, url] of Object.entries(map)) {
        const pkg = name.split("/").slice(0, 2).join("/");
        assert.ok(url.includes(`${pkg}@${BOCA.dependencies[pkg]}/`), name);
    }
});

test("main wires the page to the browser", async () => {
    const { document } = parseHTML(HTML);
    const saved = globalThis.WebSocket;
    function Refused() {
        queueMicrotask(() => this.onerror(new Event("error")));
        this.close = () => {};
    }
    Object.assign(globalThis, {
        document: document, localStorage: storage({ [KEY]: ADA }),
        location: { search: `?product=${PRODUCT}` }, WebSocket: Refused
    });
    await import("../src/main.js");
    await settled();
    assert.equal(document.getElementById("status").textContent,
        "Could not load the requests: no relay answered.");
    globalThis.WebSocket = saved;
    for (const name of ["document", "localStorage", "location"]) {
        delete globalThis[name];
    }
});
