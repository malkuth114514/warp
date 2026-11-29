// Chrome 用 chrome.*；Firefox（MV3）两者都有，优先用 browser.* 以兼容 Promise 风格
const ext = (typeof browser !== 'undefined' && browser.tabs) ? browser
  : (typeof chrome !== 'undefined' && chrome.tabs) ? chrome : null;

const $ = (id) => document.getElementById(id);

const st = {
  injected: false,
  active: false,
  visible: false,
  total: 0,
  groups: 0,
  har: 0,
  page: null,
  frames: null,
  version: ''
};

async function activeTab() {
  if (!ext) return null;
  try {
    const tabs = await ext.tabs.query({ active: true, currentWindow: true });
    return tabs && tabs[0];
  } catch (e) { return null; }
}

async function send(type, extra) {
  const tab = await activeTab();
  if (!tab || !tab.id) return null;
  return ext.tabs.sendMessage(tab.id, Object.assign({ type }, extra || {}));
}

function pad(n) { return String(n).padStart(2, '0'); }

function tick() {
  const d = new Date();
  $('time').textContent = pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
  $('date').textContent = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
    ' 周' + '日一二三四五六'[d.getDay()];
}

function render() {
  const btn = $('toggleUI');
  const ghost = $('closeAll');
  const plugDot = $('plugDot');
  const pageDot = $('pageDot');
  const pageText = $('page');
  const plugText = $('plug');

  if (!st.injected) {
    plugText.textContent = '未接入当前页';
    plugDot.className = 'dot err';
    pageText.textContent = '刷新页面后重试';
    pageDot.className = 'dot';
    btn.textContent = '开启 warpX';
    btn.className = '';
    btn.disabled = true;
    ghost.hidden = true;
    return;
  }

  if (st.active && st.visible) {
    plugText.textContent = '运行中 · HAR ' + (st.har || 0) + ' 条';
    plugDot.className = 'dot on';
  } else if (st.active) {
    plugText.textContent = '监听中 · 面板已隐藏';
    plugDot.className = 'dot on';
  } else {
    plugText.textContent = '已关闭';
    plugDot.className = 'dot';
  }

  const host = (st.page && st.page.host) || '';
  // 题目可能整体在 iframe 里：顶层探测不到时，加上内嵌框架统计到的分组数
  const frameGroups = (st.frames && st.frames.groups) || 0;
  const groups = (st.groups || 0) + frameGroups;
  const q = st.total ? ('题库 ' + st.total + ' 题')
    : (groups ? ('题目 ' + groups + ' 个' + (frameGroups ? '（内嵌框架）' : '')) : (st.active ? '未识别到题库' : '—'));
  pageText.textContent = host ? host + ' · ' + q : q;
  pageDot.className = 'dot' + (st.total ? ' on' : '');

  // 主按钮按“面板是否开着”判断：开着=关闭全部；关着=打开面板（含首次开启）
  if (st.visible) {
    btn.textContent = '关闭 warpX';
    btn.className = 'danger';
    btn.disabled = false;
  } else {
    btn.textContent = st.active ? '打开面板' : '开启 warpX';
    btn.className = '';
    btn.disabled = false;
  }
  // 面板已隐藏但还在监听时，额外给一个“彻底关掉”的入口
  ghost.hidden = !(st.active && !st.visible);
}

async function refresh(full) {
  let resp = null;
  try {
    resp = await send('WARPX_STATUS', full ? {} : { light: true });
  } catch (e) { resp = null; }
  if (resp && resp.version) {
    st.injected = true;
    st.active = !!resp.active;
    st.visible = !!resp.uiVisible;
    st.har = resp.har || 0;
    st.total = resp.total || 0;
    st.groups = resp.groups || 0;
    st.frames = resp.frames || null;
    st.page = resp.page || null;
    st.version = resp.version;
    $('ver').textContent = 'v' + resp.version;
  } else if (!resp) {
    // 内容脚本还没应答：可能是没刷新页面，或当前页不在匹配范围
    st.injected = false;
    st.visible = false;
  }
  render();
}

async function act(type) {
  const btn = $('toggleUI');
  const ghost = $('closeAll');
  btn.disabled = true;
  ghost.disabled = true;
  try {
    const resp = await send(type);
    if (resp && resp.ok) {
      st.active = !!resp.active;
      st.visible = !!resp.visible;
      if (!st.active) { st.total = 0; st.har = 0; }
    }
  } catch (e) { /* 交给 refresh 显示 */ }
  await refresh(true);
  ghost.disabled = false;
  btn.disabled = !st.injected;
}

$('toggleUI').onclick = () => act(st.visible ? 'WARPX_UI_CLOSE_ALL' : 'WARPX_UI_OPEN');
$('closeAll').onclick = () => act('WARPX_UI_CLOSE_ALL');

tick();
setInterval(tick, 1000);
refresh(true);
setInterval(() => refresh(false), 1200);
