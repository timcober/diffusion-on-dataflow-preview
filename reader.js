"use strict";
const main = document.querySelector("main");
const review = document.querySelector("section");
const input = document.querySelector("#key");
const unlock = document.querySelector("#unlock");
const statusLine = document.querySelector("[role=status]");
let snapshot, frame, pageURL;

function closePage() {
  frame?.remove();
  frame = null;
  if (pageURL) URL.revokeObjectURL(pageURL);
  pageURL = null;
}

function show(path) {
  const [name, hash] = path.split("#");
  if (!Object.hasOwn(snapshot.pages, name)) return;
  closePage();
  pageURL = URL.createObjectURL(new Blob([snapshot.pages[name]], {type:"text/html;charset=utf-8"}));
  frame = document.createElement("iframe");
  frame.title = "Research preview";
  frame.sandbox = "allow-scripts allow-popups allow-popups-to-escape-sandbox";
  frame.src = pageURL + (hash ? "#" + hash : "");
  review.append(frame);
}

function lock() {
  closePage();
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
document.querySelector("#home").onclick = () => show(snapshot.start);
document.querySelector("#lock").onclick = lock;
window.addEventListener("pagehide", lock);
window.addEventListener("message", event => {
  if (frame && event.source === frame.contentWindow && typeof event.data?.reviewPage === "string")
    show(event.data.reviewPage);
});
