import { start } from "./app.js";

start({
    doc: document,
    storage: localStorage,
    search: location.search,
    now: Date.now,
    open: (url) => new WebSocket(url)
});
