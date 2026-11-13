// A feature request is a NIP-22 comment on the product's URL, labelled
// with a t tag of "request". The answers to it are replies: one labelled
// "has-it" names, in an r tag, a product that already has the feature, and
// one labelled "offer" is a developer offering to build it. Backing a
// request is a NIP-25 like. People make the matches; this module only
// sorts and groups them.

import { COMMENT, comment, reply, valid } from "../../boca/src/event.js";
import { commentable, pageof } from "../../boca/src/page.js";
import { thread } from "../../boca/src/thread.js";

const REACTION = 7;
const LIKES = new Set(["+", ""]);
const REQUEST = "request";
const HASIT = "has-it";
const OFFER = "offer";
const WORD = /[\p{L}\p{N}]{3,}/gu;

// --- drafts -----------------------------------------------------------------

function labelled(draft, label, more = []) {
    return { ...draft, tags: [...draft.tags, ["t", label], ...more] };
}

function request(product, text, at) {
    return labelled(comment(product, text, at), REQUEST);
}

function hasit(product, parent, other, text, at) {
    const named = [["r", pageof(other)]];
    return labelled(reply(product, parent, text, at), HASIT, named);
}

function offer(product, parent, text, at) {
    return labelled(reply(product, parent, text, at), OFFER);
}

function back(parent, at) {
    const tags = [
        ["e", parent.id],
        ["p", parent.pubkey],
        ["k", String(COMMENT)]
    ];
    return { kind: REACTION, created_at: at, tags: tags, content: "+" };
}

// --- reading tags -----------------------------------------------------------

function tagof(event, name) {
    return event.tags.find(([n]) => n === name)?.[1];
}

function labels(event) {
    return event.tags.filter(([n]) => n === "t").map(([, v]) => v);
}

function is(label) {
    return (node) => labels(node.event).includes(label);
}

// A has-it answer links only to a page a reader can open.
function linkof(event) {
    const url = tagof(event, "r");
    return commentable(url) ? pageof(url) : null;
}

// --- backers ----------------------------------------------------------------

function like(event) {
    return event.kind === REACTION && LIKES.has(event.content)
        && valid(event);
}

function backers(reactions) {
    const byrequest = new Map();
    for (const event of reactions.filter(like)) {
        const id = tagof(event, "e");
        if (!byrequest.has(id)) byrequest.set(id, new Set());
        byrequest.get(id).add(event.pubkey);
    }
    return byrequest;
}

// --- the board --------------------------------------------------------------

function card(byrequest) {
    return (node) => ({
        event: node.event,
        backers: byrequest.get(node.event.id)?.size ?? 0,
        hasit: node.replies.filter(is(HASIT)).map(withlink),
        offers: node.replies.filter(is(OFFER)),
        talk: node.replies.filter((n) => labels(n.event).length === 0)
    });
}

function withlink(node) {
    return { ...node, link: linkof(node.event) };
}

function mostbacked(a, b) {
    return b.backers - a.backers || a.event.created_at - b.event.created_at;
}

// The product's requests, most backed first: each with its backers, the
// products said to have it, the offers to build it and the rest of the talk.
function board(product, comments, reactions) {
    const requests = thread(product, new Set(), comments).filter(is(REQUEST));
    return requests.map(card(backers(reactions))).sort(mostbacked);
}

// --- similar wording --------------------------------------------------------

function words(text) {
    return new Set(text.toLowerCase().match(WORD));
}

function overlap(a, b) {
    const shared = [...a].filter((w) => b.has(w)).length;
    return shared / (a.size + b.size - shared || 1);
}

// The requests whose wording shares words with a draft, closest first, so
// a reader backs one already asked instead of asking again.
function similar(text, cards) {
    const mine = words(text);
    const scored = cards.map((c) => ({
        card: c, score: overlap(mine, words(c.event.content))
    }));
    return scored.filter((s) => s.score > 0)
        .sort((a, b) => b.score - a.score).map((s) => s.card);
}

export {
    REACTION, REQUEST, HASIT, OFFER,
    request, hasit, offer, back, board, similar
};
