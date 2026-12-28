/**
 * Added to previewed HTML pages: tells Phrenum the current path, obeys back, forward and reload, and lets
 * the user click an element to ask for a change. The app's own code shares this page and can forge any
 * of it, so Phrenum treats what arrives as text to show the user, never as a command.
 */
export const bridgeScript = (appOrigin: string) => `(() => {
  if (window.parent === window) return;
  const app = ${JSON.stringify(appOrigin)};
  const tell = () => window.parent.postMessage(
    { plenum: "location", path: location.pathname + location.search + location.hash }, app);
  for (const name of ["pushState", "replaceState"]) {
    const original = history[name];
    history[name] = function (...args) { const result = original.apply(this, args); tell(); return result; };
  }
  addEventListener("popstate", tell);

  let picking = false, box = null;
  const clip = (text, max) => String(text || "").replace(/\\s+/g, " ").trim().slice(0, max);
  const step = (el) => {
    const tag = el.localName;
    if (el.id) return tag + "#" + el.id;
    const classes = [...el.classList].slice(0, 2).map((c) => "." + c).join("");
    const same = el.parentElement ? [...el.parentElement.children].filter((c) => c.localName === tag) : [];
    return tag + classes + (same.length > 1 ? ":nth-of-type(" + (same.indexOf(el) + 1) + ")" : "");
  };
  const describe = (el) => {
    const parts = [];
    for (let node = el; node && node !== document.body && parts.length < 4; node = node.parentElement) {
      parts.unshift(step(node));
      if (node.id) break;
    }
    const hints = ["data-testid", "aria-label", "alt", "placeholder", "title", "name", "href", "src"]
      .filter((name) => el.getAttribute(name)).map((name) => name + "=" + clip(el.getAttribute(name), 80));
    // Never what was typed into a field.
    const text = /^(input|textarea|select)$/.test(el.localName) ? "" : clip(el.innerText || el.textContent, 120);
    return { tag: el.localName, selector: clip(parts.join(" > ") || el.localName, 200), text, hints: clip(hints.join(", "), 200) };
  };
  // For editing on the page: what was picked, and how it was before anything was tried on it.
  let chosen = null, before = null;
  const hex = (color) => {
    const parts = /^rgba?\\((\\d+), (\\d+), (\\d+)(?:, ([\\d.]+))?\\)$/.exec(color);
    if (!parts || parts[4] === "0") return "";
    return "#" + parts.slice(1, 4).map((n) => Number(n).toString(16).padStart(2, "0")).join("");
  };
  // Without the class names that build tools make up, which change from build to build.
  const rule = (el) => {
    const parts = [];
    for (let node = el; node && node !== document.documentElement && parts.length < 5; node = node.parentElement) {
      if (node.id) { parts.unshift("#" + CSS.escape(node.id)); break; }
      const tag = node.localName;
      const classes = [...node.classList].filter((c) => !/^(css-|sc-|svelte-|astro-)|__[\\w-]{5,}$/.test(c))
        .slice(0, 2).map((c) => "." + CSS.escape(c)).join("");
      const same = node.parentElement ? [...node.parentElement.children].filter((c) => c.localName === tag) : [];
      parts.unshift(tag + classes + (same.length > 1 ? ":nth-of-type(" + (same.indexOf(node) + 1) + ")" : ""));
    }
    return parts.join(" > ");
  };
  const onlyText = (el) => el.childNodes.length === 1 && el.firstChild.nodeType === 3;
  const editable = (el) => {
    const selector = rule(el), css = getComputedStyle(el);
    let count = 1;
    try { count = document.querySelectorAll(selector).length; } catch {}
    return { selector, count, text: onlyText(el) && el.localName !== "textarea" ? el.textContent.trim() : "", styles: {
      color: hex(css.color), "background-color": hex(css.backgroundColor), "font-size": css.fontSize,
      padding: css.paddingTop, margin: css.marginTop,
    } };
  };
  const restore = () => {
    if (!chosen || !before) return;
    if (before.style === null) chosen.removeAttribute("style"); else chosen.setAttribute("style", before.style);
    if (before.text !== null) chosen.firstChild.nodeValue = before.text;
    before = null;
  };
  const attempt = (styles, text) => {
    if (!chosen) return;
    restore();
    before = { style: chosen.getAttribute("style"), text: null };
    for (const [name, value] of Object.entries(styles || {})) chosen.style.setProperty(name, String(value), "important");
    if (typeof text === "string" && onlyText(chosen)) {
      before.text = chosen.firstChild.nodeValue;
      chosen.firstChild.nodeValue = before.text.replace(before.text.trim(), () => text);
    }
  };
  const stopPicking = () => { picking = false; if (box) box.remove(); box = null; };
  const outline = (el) => {
    if (!box) {
      box = document.createElement("div");
      box.style.cssText = "position:fixed;z-index:2147483647;pointer-events:none;border:2px solid #6366f1;background:rgba(99,102,241,.15);border-radius:3px";
      document.documentElement.append(box);
    }
    const at = el.getBoundingClientRect();
    Object.assign(box.style, { left: at.left + "px", top: at.top + "px", width: at.width + "px", height: at.height + "px" });
  };
  // Added first, at the start of the head, so that the app does not also act on the click.
  for (const type of ["pointerover", "pointerdown", "mousedown", "pointerup", "mouseup", "click", "submit", "keydown"]) {
    addEventListener(type, (event) => {
      if (!picking) return;
      if (type === "keydown") {
        if (event.key !== "Escape") return;
        stopPicking();
        return window.parent.postMessage({ plenum: "pick-cancelled" }, app);
      }
      const el = event.target instanceof Element ? event.target : null;
      if (type === "pointerover") return el && outline(el);
      event.preventDefault();
      event.stopImmediatePropagation();
      if (type !== "click" || !el) return;
      stopPicking();
      restore();
      chosen = el;
      window.parent.postMessage({ plenum: "picked", element: describe(el), edit: editable(el) }, app);
    }, true);
  }
  addEventListener("hashchange", tell);
  addEventListener("message", (event) => {
    if (event.origin !== app || event.source !== window.parent) return;
    if (event.data?.plenum === "back") history.back();
    if (event.data?.plenum === "forward") history.forward();
    if (event.data?.plenum === "reload") location.reload();
    if (event.data?.plenum === "pick") picking = true;
    if (event.data?.plenum === "pick-cancel") stopPicking();
    if (event.data?.plenum === "try") attempt(event.data.styles, event.data.text);
    if (event.data?.plenum === "untry") restore();
  });
  tell();
})();`;

export const BRIDGE_PATH = "/__plenum/bridge.js";
