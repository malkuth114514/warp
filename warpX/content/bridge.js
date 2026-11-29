(() => {
  'use strict';
  if (typeof window === 'undefined') return;
  if (window.__WX_BRIDGE__) return;
  Object.defineProperty(window, '__WX_BRIDGE__', { value: {}, enumerable: false });

  // Chrome 用 chrome.*，Firefox 主推 browser.*（两者在 MV3 下 API 基本一致）
  // 必须在任何使用 ext 的代码之前声明：存储代理在 IIFE 顶层即引用 ext，
  // 声明滞后会导致 TDZ ReferenceError，使整个 bridge 崩溃、popup 收不到任何应答。
  const ext = (typeof browser !== 'undefined' && browser.runtime) ? browser
    : (typeof chrome !== 'undefined' && chrome.runtime) ? chrome : null;

  let msgId = 0;
  const pending = new Map();
  let mainReady = false;
  const readyWaiters = [];

  window.addEventListener('message', (event) => {
    if (event.source !== window || !event.data) return;
    if (event.data.type === 'WARPX_READY') {
      mainReady = true;
      while (readyWaiters.length) readyWaiters.shift()();
      return;
    }
    if (event.data.type === 'WARPX_NEED_MAIN') { injectMainScript(); return; }
    // 页面环境（MAIN world）没有 chrome.storage，跨域持久化统一经这里代理。
    // chrome.storage.local 是扩展级存储，所有域名注入的脚本共享，可跨 origin 接续同一场答题。
    if (event.data.type === 'WARPX_STORE_REQ') { handleStoreReq(event.data); return; }
    if (event.data.type !== 'WARPX_MSG_TO_ISOLATED') return;
    const { id, data } = event.data;
    const resolve = pending.get(id);
    if (resolve) {
      pending.delete(id);
      resolve(data);
    }
  });

  // chrome.storage 代理：限制键名空间，读写加保护，结果原路回给页面环境
  const extStorage = (ext && ext.storage && ext.storage.local) ? ext.storage.local : null;
  function handleStoreReq(msg) {
    const reply = (data) => {
      try { window.postMessage({ type: 'WARPX_STORE_RESP', id: msg.id, data }, '*'); } catch (e) { /* 忽略 */ }
    };
    const key = String(msg.key || '');
    if (!extStorage || key.indexOf('warpx.') !== 0) { reply({ ok: false, error: 'unavailable' }); return; }
    try {
      if (msg.op === 'get') {
        extStorage.get(key, (res) => {
          const err = (ext && ext.runtime && ext.runtime.lastError) ? ext.runtime.lastError.message : '';
          reply({ ok: !err, error: err || '', value: res ? res[key] : undefined });
        });
        return;
      }
      if (msg.op === 'set') {
        const payload = {};
        payload[key] = msg.value;
        extStorage.set(payload, () => {
          const err = (ext && ext.runtime && ext.runtime.lastError) ? ext.runtime.lastError.message : '';
          reply({ ok: !err, error: err || '' });
        });
        return;
      }
      if (msg.op === 'del') {
        extStorage.remove(key, () => reply({ ok: true }));
        return;
      }
      reply({ ok: false, error: 'bad-op' });
    } catch (e) { reply({ ok: false, error: String((e && e.message) || e) }); }
  }

  function waitReady(timeoutMs = 8000) {
    if (mainReady) return Promise.resolve(true);
    return new Promise((resolve) => {
      const t = setTimeout(() => resolve(false), timeoutMs);
      readyWaiters.push(() => { clearTimeout(t); resolve(true); });
    });
  }

  function sendOnce(action, payload, timeoutMs) {
    return new Promise((resolve) => {
      const id = ++msgId;
      pending.set(id, resolve);
      window.postMessage({ type: 'WARPX_MSG_TO_MAIN', id, action, ...payload }, '*');
      setTimeout(() => {
        if (pending.has(id)) {
          pending.delete(id);
          resolve(null);
        }
      }, timeoutMs);
    });
  }

  async function sendToMain(action, payload = {}, opts = {}) {
    const { retries = 4, baseDelay = 150 } = opts;
    if (!(await waitReady())) return null;
    for (let attempt = 0; attempt < retries; attempt++) {
      const timeoutMs = 800 + attempt * 400;
      const res = await sendOnce(action, payload, timeoutMs);
      if (res !== null) return res;
      await new Promise(r => setTimeout(r, baseDelay * 2 ** attempt));
    }
    return null;
  }

  // 兼容兜底：不是所有浏览器都支持 content_scripts.world = "MAIN"
  // （Safari < 18.4、Firefox < 128），此时页面脚本会退化到隔离环境，读不到页面题库。
  // 这里检测到"隔离环境启动"或无响应时，改用 <script> 把页面脚本注入页面环境。
  function mainInjected() {
    try { return !!(document.documentElement && document.documentElement.hasAttribute('data-warpx-main')); }
    catch (e) { return false; }
  }
  function isolatedMarked() {
    try { return !!(document.documentElement && document.documentElement.getAttribute('data-warpx-isolated') === '1'); }
    catch (e) { return false; }
  }
  let injectTried = false;
  function injectMainScript() {
    if (injectTried || mainInjected() || mainReady) return false;
    if (!ext || !ext.runtime || typeof ext.runtime.getURL !== 'function') return false;
    injectTried = true;
    try {
      const s = document.createElement('script');
      s.src = ext.runtime.getURL('content/warpX.js');
      s.async = false;
      s.onload = () => { try { s.remove(); } catch (e) { /* 忽略 */ } };
      s.onerror = () => {
        try { s.remove(); } catch (e) { /* 忽略 */ }
        try {
          console.warn('[warpX] 页面环境脚本注入失败：可能是页面 CSP 拦截。' +
            '若浏览器不支持 content_scripts.world=MAIN（Safari < 18.4 / Firefox < 128），请升级浏览器。');
        } catch (e) { /* 忽略 */ }
      };
      (document.head || document.documentElement).appendChild(s);
      try { console.info('[warpX] 当前浏览器未启用 world:MAIN，已改为注入页面环境脚本。'); } catch (e) { /* 忽略 */ }
      return true;
    } catch (e) {
      // 页面 CSP 可能拦截扩展脚本注入
      return false;
    }
  }
  if (isolatedMarked()) injectMainScript();
  setTimeout(() => { if (!mainReady) injectMainScript(); }, 1500);

  if (ext && ext.runtime && ext.runtime.onMessage) {
    ext.runtime.onMessage.addListener((msg, sender, sendResponse) => {
      if (!msg) return;
      if (msg.type === 'WARPX_STATUS') {
        sendToMain('status', { light: !!msg.light }).then(res => sendResponse(res || { ready: false }));
        return true;
      }
      if (msg.type === 'WARPX_UI_TOGGLE') {
        sendToMain('ui', { show: msg.show }).then(res => sendResponse(res || { ok: false }));
        return true;
      }
      // 开启：挂监听 + 展开面板；关闭：停监听、拆面板、清缓存
      if (msg.type === 'WARPX_UI_OPEN') {
        sendToMain('activate').then(res => sendResponse(res || { ok: false }));
        return true;
      }
      if (msg.type === 'WARPX_UI_CLOSE_ALL') {
        sendToMain('deactivate').then(res => sendResponse(res || { ok: false }));
        return true;
      }
      return false;
    });
  }
})();