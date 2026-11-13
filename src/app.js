// The page: it shows the requests on the product named in its address,
// and posts a request, a backing, a has-it answer or an offer, each signed
// with a key kept in this browser. Every post reloads the board, so what
// the page shows is what the relays hold.

import { sign, newsecret, pubkeyof } from "../../boca/src/event.js";
import { commentable, pageof } from "../../boca/src/page.js";
import {
    RELAYS, fetchcomments, fetchevents, publish
} from "../../boca/src/relay.js";
import {
    REACTION, request, hasit, offer, back, board, similar
} from "./request.js";

const KEY = "lollipop.secret";
const SHOWN = 5;

// --- the key ----------------------------------------------------------------

function secretof(storage) {
    const kept = storage.getItem(KEY);
    if (kept) return kept;
    const made = newsecret();
    storage.setItem(KEY, made);
    return made;
}

function short(pubkey) {
    return pubkey.slice(0, 8);
}

// --- reading the relays -----------------------------------------------------

const NOLIKES = { events: [], failed: [] };

function likesof(open, ids) {
    const filter = { kinds: [REACTION], "#e": ids };
    return ids.length === 0 ? NOLIKES : fetchevents(open, RELAYS, filter);
}

async function load(open, product) {
    const got = await fetchcomments(open, RELAYS, product);
    const likes = await likesof(open, got.events.map((e) => e.id));
    const failed = [...new Set([...got.failed, ...likes.failed])];
    return { cards: board(product, got.events, likes.events), failed: failed };
}

function unreached(failed) {
    return failed.length === 0 ? "" : ` ${failed.join(", ")} did not answer.`;
}

function counted(n) {
    return n === 1 ? "1 request." : `${n} requests.`;
}

// --- drawing ----------------------------------------------------------------

function el(doc, tag, text) {
    const node = doc.createElement(tag);
    if (text !== undefined) node.textContent = text;
    return node;
}

function button(doc, text, act) {
    const node = el(doc, "button", text);
    node.type = "button";
    node.addEventListener("click", act);
    return node;
}

function byline(doc, card) {
    const backed = card.backers === 1 ? "1 backer" : `${card.backers} backers`;
    return el(doc, "header", `${short(card.event.pubkey)} · ${backed}`);
}

function text(doc, content) {
    const p = el(doc, "p", content);
    p.className = "text";
    return p;
}

function target(doc, link) {
    if (!link) return el(doc, "span", "(no link)");
    const a = el(doc, "a", link);
    a.href = link;
    return a;
}

function linked(doc) {
    return (node) => {
        const item = el(doc, "li", "Has it: ");
        item.append(target(doc, node.link), ` ${node.event.content}`);
        return item;
    };
}

function said(doc, label) {
    return (node) => el(doc, "li",
        `${label}${short(node.event.pubkey)}: ${node.event.content}`);
}

function answers(doc, card) {
    const list = el(doc, "ul");
    list.append(...card.hasit.map(linked(doc)),
        ...card.offers.map(said(doc, "Offer from ")),
        ...card.talk.map(said(doc, "")));
    return list;
}

function field(doc, tag, label, attrs) {
    const wrap = el(doc, "label", label);
    const input = el(doc, tag);
    for (const [name, value] of Object.entries(attrs)) {
        input.setAttribute(name, value);
    }
    wrap.append(input);
    return wrap;
}

function valueof(f, name) {
    return f.querySelector(`[name="${name}"]`).value;
}

function form(doc, title, fields, send) {
    const details = el(doc, "details");
    const f = el(doc, "form");
    const submit = el(doc, "button", "Post");
    submit.type = "submit";
    f.append(...fields, submit);
    f.addEventListener("submit", (e) => { e.preventDefault(); send(f); });
    details.append(el(doc, "summary", title), f);
    return details;
}

// --- the page ---------------------------------------------------------------

function page(env) {
    const doc = env.doc;
    const byid = (id) => doc.getElementById(id);
    const secret = secretof(env.storage);
    const now = () => Math.floor(env.now() / 1000);
    const state = { product: null, cards: [] };

    function say(message) {
        byid("status").textContent = message;
    }

    async function show() {
        say("Loading…");
        try {
            const got = await load(env.open, state.product);
            state.cards = got.cards;
            draw();
            say(counted(got.cards.length) + unreached(got.failed));
        } catch (error) {
            say(`Could not load the requests: ${error.message}.`);
        }
    }

    async function post(draft) {
        say("Posting…");
        try {
            const sent = await publish(env.open, RELAYS, sign(secret, draft));
            await show();
            say(`Posted.${unreached(sent.failed)}`);
        } catch (error) {
            say(`Could not post: ${error.message}.`);
        }
    }

    function backing(card) {
        return button(doc, "Back this", () => post(back(card.event, now())));
    }

    function hasitform(card) {
        const url = field(doc, "input", "Product that has it",
            { type: "url", required: "", name: "url" });
        const note = field(doc, "input", "Note", { name: "note" });
        return form(doc, "It exists elsewhere", [url, note], (f) => {
            const other = valueof(f, "url");
            if (!commentable(other)) return say("That is not a web address.");
            return post(hasit(state.product, card.event, other,
                valueof(f, "note"), now()));
        });
    }

    function offerform(card) {
        const words = field(doc, "textarea", "What you offer",
            { required: "", name: "text", rows: "3" });
        return form(doc, "I will build it", [words], (f) =>
            post(offer(state.product, card.event, valueof(f, "text"), now())));
    }

    function entry(card) {
        const item = el(doc, "li");
        const article = el(doc, "article");
        article.append(byline(doc, card), text(doc, card.event.content),
            backing(card), answers(doc, card), hasitform(card), offerform(card));
        item.append(article);
        return item;
    }

    function lookalike(card) {
        const item = el(doc, "li", `${card.event.content} `);
        item.append(backing(card));
        return item;
    }

    function match() {
        const draft = byid("text").value;
        const found = draft ? similar(draft, state.cards).slice(0, SHOWN) : [];
        byid("similar").replaceChildren(...found.map(lookalike));
        byid("asked").hidden = found.length === 0;
    }

    function draw() {
        byid("board").replaceChildren(...state.cards.map(entry));
        match();
    }

    function ask(e) {
        e.preventDefault();
        const draft = request(state.product, byid("text").value, now());
        byid("text").value = "";
        return post(draft);
    }

    function open(address) {
        if (!commentable(address)) {
            return say("Name a product by its web address.");
        }
        state.product = pageof(address);
        byid("url").value = state.product;
        byid("ask").hidden = false;
        return show();
    }

    function wire() {
        byid("identity").textContent =
            `You post as ${short(pubkeyof(secret))}.`;
        byid("text").addEventListener("input", match);
        byid("request").addEventListener("submit", ask);
    }

    return { wire: wire, open: open };
}

// The product comes from the address, ?product=<url>, so a link to the
// page names the product and the form needs no script to change it.
function start(env) {
    const p = page(env);
    p.wire();
    const address = new URLSearchParams(env.search).get("product");
    return address === null ? undefined : p.open(address);
}

export { KEY, start };
