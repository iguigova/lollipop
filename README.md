# lollipop

*All spice, all at once.*

Feature requests on any product. Name a product by its web address, see
what people asked it for, and add your own. There is no lollipop server
and no account: requests live on public Nostr relays, and anyone with a
Nostr client can read and answer them.

Live at [iguigova.github.io/lollipop](https://iguigova.github.io/lollipop/).

## How it works

- **A product** is its web address, normalized and without the
  `#fragment`, as [boca](https://github.com/iguigova/boca) names a page.
  A repo is named by its address too. The page reads it from
  `?product=<url>`, so a link names the product.
- **A request** is a [NIP-22](https://github.com/nostr-protocol/nips/blob/master/22.md)
  comment, kind 1111, rooted on the product's address and labelled with a
  `t` tag of `request`. boca shows it among the comments on that page.
- **Backing** a request is a
  [NIP-25](https://github.com/nostr-protocol/nips/blob/master/25.md)
  like, kind 7. A key backs a request once, however often it likes it.
- **A match** is a reply to the request:
  - `t` = `has-it`: another product already has the feature. Its address
    is in an `r` tag, and the page links it only when it is a web page.
  - `t` = `offer`: a developer offers to build it.
  - A reply with no label is talk, shown beside the matches.
- **Already asked?** While you type a request, the page lists the
  product's requests that share words with it, closest first, so you can
  back one instead of asking again.

People make the matches; the page sorts them, most backed first, and
oldest first among equals.

- **The relays** are boca's (`RELAYS` in boca's `src/relay.js`). The page
  asks all of them and says which did not answer.
- **Your key** is made in the browser the first time the page opens and
  stays in its local storage. It signs what you post, and its first eight
  hex digits are the name others see.

## Use it

Open the live page. To run it yourself: lollipop uses boca's Nostr code as
it is, by relative path, so the two repos sit side by side, as they do on
the site:

```sh
git clone https://github.com/iguigova/boca
git clone https://github.com/iguigova/lollipop
(cd boca && npm ci)
cd lollipop && npm ci
npm test          # the suite, failing below 100% line coverage of src/
```

In the browser, the page's import map loads boca's dependencies from
jsDelivr at the versions boca pins, and a test fails if they differ. To
see it locally, serve the folder that holds both repos and `brand.css`,
then open `/lollipop/`.

## Edges

- A post cannot be edited or deleted once a relay has it.
- The key lives only in this browser. Clearing the site's storage makes
  a new key and a new name. A browser that blocks site storage cannot
  open the page.
- There is no muting: every request and answer on the product shows.
- Similar wording is shared words of three letters or more, not meaning:
  "dark mode" and "night theme" do not match.
- A relay keeps what it chooses. Requests can disappear if every relay
  drops them.

## Licence

MIT. See [LICENSE](LICENSE).
