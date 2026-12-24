import assert from "node:assert/strict";

// Mirror src/lib/keyboard.ts logic for standalone Node verification
function isImeComposing(e) {
  const native = e.nativeEvent;
  return Boolean(native?.isComposing || native?.keyCode === 229);
}

function shouldSubmitOnEnter(e, options) {
  if (e.key !== "Enter") return false;
  if (e.repeat || options?.busy || isImeComposing(e)) return false;
  if (options?.multiline) {
    return Boolean(e.ctrlKey || e.metaKey);
  }
  return !e.shiftKey && !e.altKey;
}

function guardFormKeyDown(e, busy = false) {
  if (e.key !== "Enter") return;
  if (e.repeat || busy || isImeComposing(e)) {
    e.preventDefault();
  }
}

const makeEvent = (overrides = {}) => {
  let prevented = false;
  return {
    key: "Enter",
    repeat: false,
    shiftKey: false,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    nativeEvent: { isComposing: false, keyCode: 13 },
    preventDefault() {
      prevented = true;
    },
    get defaultPrevented() {
      return prevented;
    },
    ...overrides,
  };
};

// 1. Single-line Enter submits
assert.equal(shouldSubmitOnEnter(makeEvent()), true, "Single-line Enter should submit");
// 2. Held-down Enter (repeat) blocked
assert.equal(shouldSubmitOnEnter(makeEvent({ repeat: true })), false, "Held Enter must not submit");
// 3. Busy state blocked
assert.equal(shouldSubmitOnEnter(makeEvent(), { busy: true }), false, "Busy state must block Enter");
// 4. Hindi/Marathi IME composition blocked
assert.equal(
  shouldSubmitOnEnter(makeEvent({ nativeEvent: { isComposing: true, keyCode: 13 } })),
  false,
  "IME isComposing must block Enter"
);
assert.equal(
  shouldSubmitOnEnter(makeEvent({ nativeEvent: { isComposing: false, keyCode: 229 } })),
  false,
  "IME keyCode 229 must block Enter"
);
// 5. Multiline keeps Enter for newline, submits on Ctrl+Enter / Cmd+Enter
assert.equal(shouldSubmitOnEnter(makeEvent(), { multiline: true }), false, "Multiline Enter must insert newline");
assert.equal(
  shouldSubmitOnEnter(makeEvent({ ctrlKey: true }), { multiline: true }),
  true,
  "Multiline Ctrl+Enter should submit"
);
assert.equal(
  shouldSubmitOnEnter(makeEvent({ metaKey: true }), { multiline: true }),
  true,
  "Multiline Cmd+Enter should submit"
);
// 6. guardFormKeyDown prevents default on repeat, busy, and IME
const evIme = makeEvent({ nativeEvent: { isComposing: true, keyCode: 229 } });
guardFormKeyDown(evIme, false);
assert.equal(evIme.defaultPrevented, true, "guardFormKeyDown must preventDefault during IME");

const evBusy = makeEvent();
guardFormKeyDown(evBusy, true);
assert.equal(evBusy.defaultPrevented, true, "guardFormKeyDown must preventDefault when busy");

const evOk = makeEvent();
guardFormKeyDown(evOk, false);
assert.equal(evOk.defaultPrevented, false, "guardFormKeyDown must allow normal Enter");

console.log("PASS: All keyboard submission, repeat, busy, multiline, and Hindi/Marathi IME checks passed");
