// The room is framed to fit the window, so browser zoom (Ctrl/Cmd + wheel, +, -, 0, or pinching) is
// turned off in it. The browser's own menu still zooms. Also used on a same-origin app frame's window.
export function blockZoom(target) {
  const stop = event => event.preventDefault();
  target.addEventListener('wheel', event => { if (event.ctrlKey || event.metaKey) stop(event); }, {passive: false, capture: true});
  target.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && (['+', '-', '=', '_', '0'].includes(event.key) || ['NumpadAdd', 'NumpadSubtract', 'Numpad0'].includes(event.code))) stop(event);
  }, {capture: true});
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) target.addEventListener(type, stop, {passive: false});
  target.addEventListener('touchmove', event => { if (event.touches.length > 1) stop(event); }, {passive: false, capture: true});
}
