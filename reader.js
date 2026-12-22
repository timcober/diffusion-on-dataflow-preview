"use strict";
const main = document.querySelector("main");
const review = document.querySelector("section");
const input = document.querySelector("#key");
const unlock = document.querySelector("#unlock");
const statusLine = document.querySelector("[role=status]");
let snapshot, frame, pageURL;
const trail = [];
const preferences = new Map();
const previous = document.querySelector("#previous");

function closePage() {
  frame?.remove();
  frame = null;
  if (pageURL) URL.revokeObjectURL(pageURL);
  pageURL = null;
}

const readKey = location.pathname + ".read-through";
function show(path, back = false) {
  const [route, hash] = path.split("#");
  const [name, query = ""] = route.split("?");
  if (!Object.hasOwn(snapshot.pages, name)) return;
  if (!back && path !== trail.at(-1)) trail.push(path);
  previous.disabled = trail.length < 2;
  closePage();
  if (name === "research.html") {
    try {
      const value = localStorage.getItem(readKey);
      if (/^[1-9][0-9]{0,8}$/.test(value)) preferences.set("read-through", value);
      else preferences.delete("read-through");
    } catch { preferences.delete("read-through"); }
  }
  const html = snapshot.pages[name]
    .replace("__PREVIEW_QUERY__", encodeURIComponent(query))
    .replace("__PREVIEW_PREFS__", encodeURIComponent(JSON.stringify([...preferences])));
  pageURL = URL.createObjectURL(new Blob([html], {type:"text/html;charset=utf-8"}));
  frame = document.createElement("iframe");
  frame.title = "Research preview";
  frame.sandbox = "allow-scripts allow-popups allow-popups-to-escape-sandbox";
  if (name === "results.html") frame.sandbox.add("allow-downloads");
  frame.src = pageURL + (hash ? "#" + hash : "");
  review.append(frame);
}

function lock() {
  closePage();
  trail.length = 0;
  preferences.clear();
  snapshot = null;
  input.value = "";
  review.hidden = true;
  main.hidden = false;
  statusLine.textContent = "Preview locked. Enter the key to reopen it.";
}

async function openReview() {
  const value = input.value.trim();
  input.value = "";
  if (!/^[\w-]{42}[AEIMQUYcgkosw048]$/.test(value)) {
    statusLine.textContent = "Enter the complete 43-character key.";
    return;
  }
  unlock.disabled = true;
  statusLine.textContent = "Opening preview…";
  try {
    const raw = atob(value.replaceAll("-", "+").replaceAll("_", "/") + "=");
    const key = await crypto.subtle.importKey("raw", Uint8Array.from(raw, c => c.charCodeAt(0)),
                                              "AES-GCM", false, ["decrypt"]);
    const res = await fetch("snapshot.bin", {cache:"no-store", credentials:"omit"});
    if (!res.ok) throw new Error();
    const data = new Uint8Array(await res.arrayBuffer());
    const plain = await crypto.subtle.decrypt({name:"AES-GCM", iv:data.slice(0,12)}, key, data.slice(12));
    const stream = new Blob([plain]).stream().pipeThrough(new DecompressionStream("gzip"));
    snapshot = await new Response(stream).json();
    show(snapshot.start);
    main.hidden = true;
    review.hidden = false;
  } catch {
    lock();
    statusLine.textContent = "Could not open the preview. Check the key and connection.";
  } finally {
    unlock.disabled = false;
  }
}

unlock.onclick = openReview;
input.onkeydown = e => { if (e.key === "Enter" && !unlock.disabled) openReview(); };
previous.onclick = () => { trail.pop(); show(trail.at(-1), true); };
document.querySelector("#briefing").onclick = () => show(snapshot.briefing);
document.querySelector("#evidence").onclick = () => show("results.html");
document.querySelector("#home").onclick = () => show(snapshot.start);
document.querySelector("#lock").onclick = lock;
window.addEventListener("pagehide", lock);
window.addEventListener("message", event => {
  if (!frame || event.source !== frame.contentWindow) return;
  const data = event.data;
  if (trail.at(-1)?.split(/[?#]/)[0] === "research.html" &&
      Number.isInteger(data?.readThrough) && data.readThrough >= 0 && data.readThrough < 1e9) {
    let value = data.readThrough;
    try {
      if (value) localStorage.setItem(readKey, String(value));
      else localStorage.removeItem(readKey);
    } catch { value = null; }
    frame.contentWindow.postMessage({readThrough: value}, "*");
  }
  if (typeof data?.reviewPage === "string") show(data.reviewPage);
  if (["diffusion-on-dataflow.saved", "show-methods", "journey-phase"].includes(data?.preference)
      && typeof data.value === "string") preferences.set(data.preference, data.value);
});
