/* relay.js: the page's one door to a real model or a real API.
 *
 * The page never holds a key. It posts to /api/relay/<route> on its own origin; a serverless function behind that
 * path adds the key on the server, calls the one upstream host that route is pinned to, and hands the reply back.
 * On a static host with no such function (GitHub Pages, for one), every call resolves to relay_unreachable.
 *
 *   const r = await Relay.call("model", {max_tokens: 400, messages: [{role: "user", content: "..."}]});
 *   if (r.ok) show(Relay.text(r)); else showState(Relay.message(r));
 *
 * Relay.call(route, body, opts) never throws. It resolves to
 *   {ok, status, data, error, at}
 *   ok      true when the upstream service answered with a 2xx status
 *   at      the time the answer arrived, so the page can show when a result was made
 *   data    the upstream reply, parsed as JSON when it is JSON, otherwise the text
 *   error   null, or one of: relay_unreachable, timeout, cap_reached, busy, not_configured, refused, too_large,
 *           bad_route, upstream_error
 * opts: {timeout: milliseconds (default 30000), path: "suffix after the route's path", query: {name: value}}.
 * Relay.text(r) returns the reply text of a model route ("" when there is none).
 * Relay.message(r) returns one plain sentence for the state the page must show when r.ok is false.
 */
(function () {
  "use strict";

  var BASE = "/api/relay/";

  var WORDS = {
    relay_unreachable: "The live service is not reachable from here right now.",
    timeout: "The live service took too long to answer.",
    cap_reached: "Today's limit for this demo has been reached. It opens again tomorrow.",
    busy: "The live service is busy. Try again in a moment.",
    not_configured: "The live service is not switched on for this page yet.",
    refused: "This page is not allowed to make that request.",
    too_large: "That request is too large for this demo.",
    bad_route: "This page asked for a service it does not have.",
    upstream_error: "The service answered with an error."
  };

  function result(ok, status, data, error) {
    return { ok: ok, status: status, data: data, error: error, at: new Date().toISOString() };
  }

  function call(route, body, opts) {
    opts = opts || {};
    route = String(route || "");
    if (!/^[a-z0-9_-]{1,40}$/.test(route)) {
      return Promise.resolve(result(false, 0, null, "bad_route"));
    }
    var proto = (window.location && window.location.protocol) || "";
    if (proto !== "https:" && proto !== "http:") {
      // Opened from a file: there is no server behind the page, so there is no relay to call.
      return Promise.resolve(result(false, 0, null, "relay_unreachable"));
    }
    var ms = Math.max(1000, Math.min(60000, Number(opts.timeout) || 30000));
    var ctl = typeof AbortController === "function" ? new AbortController() : null;
    var timedOut = false;
    var timer = setTimeout(function () {
      timedOut = true;
      if (ctl) { ctl.abort(); }
    }, ms);
    var envelope = { body: body === undefined ? null : body };
    if (opts.path) { envelope.path = String(opts.path); }
    if (opts.query && typeof opts.query === "object") { envelope.query = opts.query; }

    return fetch(BASE + route, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(envelope),
      credentials: "omit",
      cache: "no-store",
      signal: ctl ? ctl.signal : undefined
    }).then(function (res) {
      return res.text().then(function (text) {
        clearTimeout(timer);
        var data = text;
        try { data = JSON.parse(text); } catch (e) { /* not JSON: keep the text */ }
        if (res.headers.get("x-relay") !== "1") {
          // The answer did not come from the relay function (a static host answered the path instead).
          return result(false, res.status, null, "relay_unreachable");
        }
        var own = res.headers.get("x-relay-error");
        if (own) {
          return result(false, res.status, data, WORDS[own] ? own : "upstream_error");
        }
        if (!res.ok) {
          return result(false, res.status, data, "upstream_error");
        }
        return result(true, res.status, data, null);
      });
    }).catch(function () {
      clearTimeout(timer);
      return result(false, 0, null, timedOut ? "timeout" : "relay_unreachable");
    });
  }

  /* The reply text of a model route, whichever provider answered. */
  function text(r) {
    var d = r && r.ok ? r.data : null;
    if (!d || typeof d !== "object") { return ""; }
    var out = [];
    var i;
    if (Array.isArray(d.content)) {                       // Claude: a list of content blocks
      for (i = 0; i < d.content.length; i++) {
        if (d.content[i] && d.content[i].type === "text" && d.content[i].text) { out.push(d.content[i].text); }
      }
      return out.join("");
    }
    if (Array.isArray(d.choices) && d.choices[0]) {       // OpenAI chat
      var m = d.choices[0].message;
      return m && typeof m.content === "string" ? m.content : "";
    }
    if (typeof d.output_text === "string") { return d.output_text; }
    if (Array.isArray(d.candidates) && d.candidates[0] && d.candidates[0].content) {   // Gemini
      var parts = d.candidates[0].content.parts || [];
      for (i = 0; i < parts.length; i++) {
        if (parts[i] && parts[i].text) { out.push(parts[i].text); }
      }
      return out.join("");
    }
    return "";
  }

  /* One plain sentence for the state the page shows when a call did not succeed. */
  function message(r) {
    if (r && r.ok) { return ""; }
    return WORDS[(r && r.error) || "relay_unreachable"] || WORDS.upstream_error;
  }

  window.Relay = { call: call, text: text, message: message, base: BASE };
})();
