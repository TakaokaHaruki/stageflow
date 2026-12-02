// iPad/タッチ操作でHTML5ドラッグ&ドロップを機能させるポリフィル。
// [draggable="true"] 要素へのタッチ操作をドラッグイベントに変換し、
// 既存の onDragStart/onDragOver/onDrop ハンドラをそのまま動作させる。
// 1本指でのみ動作。タップ（移動なし）は通常のクリックとして扱いドラッグ開始しない。
// 併用する CSS: 配置表スコープ内の [draggable] に touch-action: none を指定し、
// ブラウザのスクロールと干渉しないようにする。

const DRAG_THRESHOLD = 8; // px — これ以上指を動かしたらドラッグ開始

let enabled = false;
let session = null;

function createDataTransfer() {
  return {
    effectAllowed: 'none',
    dropEffect: 'none',
    _data: {},
    setData(t, v) { this._data[t] = String(v); },
    getData(t) { return this._data[t] || ''; },
    clearData(t) { if (t) delete this._data[t]; else this._data = {}; },
    get types() { return Object.keys(this._data); },
  };
}

function dispatchDragEvent(type, target, x, y, dataTransfer) {
  const evt = new DragEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
  try {
    Object.defineProperty(evt, 'dataTransfer', { value: dataTransfer, configurable: true });
  } catch {
    evt.dataTransfer = dataTransfer;
  }
  target.dispatchEvent(evt);
  return evt;
}

function findDraggable(el) {
  return el && el.closest ? el.closest('[draggable="true"]') : null;
}

function createGhost(source, x, y) {
  const rect = source.getBoundingClientRect();
  const ghost = source.cloneNode(true);
  ghost.style.position = 'fixed';
  ghost.style.left = rect.left + 'px';
  ghost.style.top = rect.top + 'px';
  ghost.style.width = rect.width + 'px';
  ghost.style.height = rect.height + 'px';
  ghost.style.margin = '0';
  ghost.style.padding = source.style.padding || '';
  ghost.style.opacity = '0.8';
  ghost.style.pointerEvents = 'none';
  ghost.style.zIndex = '99999';
  ghost.style.transform = 'scale(0.96)';
  ghost.style.transformOrigin = 'center';
  ghost.style.boxShadow = '0 8px 24px rgba(0,0,0,0.25)';
  ghost.setAttribute('aria-hidden', 'true');
  document.body.appendChild(ghost);
  return { ghost, offsetX: x - rect.left, offsetY: y - rect.top };
}

function onTouchStart(e) {
  if (e.touches.length !== 1) { session = null; return; }
  if (session) return;
  const touch = e.touches[0];
  const draggable = findDraggable(e.target);
  if (!draggable) return;
  session = {
    source: draggable,
    startX: touch.clientX,
    startY: touch.clientY,
    started: false,
    dataTransfer: null,
    ghost: null,
    offsetX: 0,
    offsetY: 0,
    currentTarget: null,
    lastEnterTarget: null,
  };
}

function startDrag(touch) {
  if (!session) return;
  session.started = true;
  session.dataTransfer = createDataTransfer();
  session.dataTransfer.effectAllowed = 'move';
  dispatchDragEvent('dragstart', session.source, touch.clientX, touch.clientY, session.dataTransfer);
  const g = createGhost(session.source, touch.clientX, touch.clientY);
  session.ghost = g.ghost;
  session.offsetX = g.offsetX;
  session.offsetY = g.offsetY;
}

function onTouchMove(e) {
  if (!session) return;
  const touch = e.touches[0];
  if (!session.started) {
    const dx = touch.clientX - session.startX;
    const dy = touch.clientY - session.startY;
    if (dx * dx + dy * dy < DRAG_THRESHOLD * DRAG_THRESHOLD) return;
    startDrag(touch);
  }
  if (!session.started) return;
  e.preventDefault();
  if (session.ghost) {
    session.ghost.style.left = (touch.clientX - session.offsetX) + 'px';
    session.ghost.style.top = (touch.clientY - session.offsetY) + 'px';
  }
  const el = document.elementFromPoint(touch.clientX, touch.clientY);
  if (!el) { session.currentTarget = null; return; }
  const evt = dispatchDragEvent('dragover', el, touch.clientX, touch.clientY, session.dataTransfer);
  if (evt.defaultPrevented) {
    session.dataTransfer.dropEffect = 'move';
    session.currentTarget = el;
    if (session.lastEnterTarget !== el) {
      if (session.lastEnterTarget) {
        dispatchDragEvent('dragleave', session.lastEnterTarget, touch.clientX, touch.clientY, session.dataTransfer);
      }
      dispatchDragEvent('dragenter', el, touch.clientX, touch.clientY, session.dataTransfer);
      session.lastEnterTarget = el;
    }
  } else {
    session.currentTarget = null;
  }
}

function onTouchEnd(e) {
  if (!session) return;
  const touch = e.changedTouches[0];
  if (session.started) {
    if (e.cancelable) e.preventDefault();
    const target = session.currentTarget || (touch ? document.elementFromPoint(touch.clientX, touch.clientY) : null);
    if (target) {
      dispatchDragEvent('drop', target, touch.clientX, touch.clientY, session.dataTransfer);
    }
    dispatchDragEvent('dragend', session.source, touch ? touch.clientX : 0, touch ? touch.clientY : 0, session.dataTransfer);
  }
  if (session.ghost && session.ghost.parentNode) {
    session.ghost.parentNode.removeChild(session.ghost);
  }
  session = null;
}

export function enableTouchDnD() {
  if (enabled) return;
  enabled = true;
  document.addEventListener('touchstart', onTouchStart, { passive: false });
  document.addEventListener('touchmove', onTouchMove, { passive: false });
  document.addEventListener('touchend', onTouchEnd, { passive: false });
  document.addEventListener('touchcancel', onTouchEnd, { passive: false });
}