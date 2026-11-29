/* warpX — 自动答题助手（MAIN world 完整版）
 * 组成：配置 / 题库探测 / HAR 录制与分析 / 题库检测 / 自动答题状态机 / 可缩放图形界面 / 消息桥
 *
 * 题库检测（v2.6.0，单一入口「检测题库」）：
 *   1. 先扫 window 上的题库对象（沿用“分析线索”过滤），命中则优先使用；
 *   2. 再只读当前页面 DOM 与内联 <script>，不联网、不注入、不执行页面代码；
 *   3. 内联题库支持宽松 JS 字面量（单引号、无引号 key、数字下标答案），JSON.parse 解不了的也能读；
 *   4. 结果在面板内展示，可导出 .txt；命中含答案题库时直接载入题库表。
 *
 * 焦点保持与光标模拟（v2.6.0）：
 *   1. 记住页面最后用过的输入框，面板操作完把焦点与光标位置还回去；面板按钮/空白处不抢焦点；
 *   2. 点击补齐 pointer/mouse 整条链（先移过去再按下抬起），输入按段触发 keydown → input → keyup；
 *   3. dock 的「光标模拟」可开关，状态记在 localStorage。
 *
 * 焦点覆写（v2.8.0）：
 *   1. 覆写 document.hasFocus / hidden / visibilityState，拦截 window blur 与 visibilitychange，
 *      页面始终认为自己得到焦点；元素级 blur/focusout 不受影响；
 *   2. document_start 注入，先于页面脚本生效；dock 的「焦点保持」可开关，状态记在 localStorage；
 *   3. 关闭时逐项还原原始 API 与事件。
 *
 * 反检测与识别增强（v2.9.0）：
 *   1. Stealth：覆写 Event.isTrusted / navigator.webdriver / Function.prototype.toString，
 *      抹除合成事件与自动化痕迹；dock「反检测」可开关，状态记在 localStorage；
 *   2. 事件拟真：键盘补齐 code/keyCode/which，中文走 IME composition 链，输入带 beforeinput/InputEvent，
 *      鼠标补齐 screen/movement 坐标，click 带真实落点坐标；
 *   3. 识别检索：全角/带圈序号归一，答案支持分隔符/数字串/带圈序号，字段别名扩充（含拼音），
 *      内联脚本新增赋值式题库 / JSON.parse 字符串 / atob base64 扫描，DOM 题目与答案线索选择器扩充。
 *
 * 跨域名会话接续（v2.10.0）：
 *   1. 答题站每翻页换一个域名时，用多特征联合打分（题库指纹/身份/标题/路径/referrer 链）
 *      判定“同一场”，命中即经 chrome.storage.local（bridge 代理，跨 origin 共享）自动恢复
 *      题库、答题进度、提交模板；提交模板的 URL 自动重组为当前域名；
 *   2. 三个安全开关默认皆为“开”，换域后本地标记丢失也会自动回到开启态，故不纳入会话持久化；
 *   3. 面板 dock 第二行显示当前会话与已覆盖域名数；__WARPX__.endSession() 可显式结束本场。
 *
 * 会话手动控件（v2.11.0）：
 *   dock 新增三枚按钮，无需控制台即可操作：
 *     「自动接续」开/关（默认关；开启后换域命中同一场自动恢复，关时只提示待接续）
 *     「接续本场」立即匹配并恢复题库/进度/提交模板
 *     「结束本场」清除当前会话记录并从索引移除
 *
 * 单题渲染页适配（v2.12.0，如优答题 yodati）：
 *   1. 题目分组支持“一次只出一题”的页面：整页一组作答元素也算题，容器向上找齐题干；
 *   2. 填答自动循环：填完当前题点“下一题”，重探再填，直到最后一题（页面不变化即停）；
 *   3. 新增「手动答案（自制卷）」：页面不下发答案时，按题目顺序每行粘贴一个答案，
 *      与题目列表（data-data 属性 / 题库变量 / 当前题干）配对生成题库，走标准填答流程。
 *
 * 请求拦截与 HTTP 分析（v2.13.0）：
 *   1. NetGuard 在页面 JS 层接管 fetch / XHR / 表单提交 / sendBeacon，命中规则的请求
 *      不发出去（端口/网络层扩展无权限，JS 层拦截可读到完整请求体），页面收到假 200 空响应；
 *   2. 拦截范围三档：仅写类请求（默认）/ 全部 / 关键词或正则匹配；默认关闭，dock「请求拦截」开关；
 *   3. 面板「请求拦截」区逐条分析请求体（JSON/表单键值展开、标注答案样字段），
 *      可「放行」真正发送（真实响应记入 HAR）或「丢弃」；warpX 自己的重放请求不受拦截。
 *
 * 默认值与假响应修正（v2.13.1）：
 *   1. 「自动接续」默认改为关：换域只提示待接续，须手动点「接续本场」，避免误带上一场；
 *   2. 拦截假响应体可配置（默认 {}）：站点校验业务码报 Business Error: code=undefined 时，
 *      在「请求拦截」区把假响应体改成站点期望的格式（如 {"code":1}）。
 *
 * 拦截与会话加固（v2.13.2）：
 *   1. 埋点/心跳/日志类请求默认放行（all 模式除外），页面等心跳返回不会卡住；
 *   2. 假 XHR 补齐 progress/abort 事件与 responseType（json/arraybuffer/blob/document）适配；
 *   3. 放行改 credentials:'same-origin'：跨域不再自动携带 cookie 凭证；
 *   4. 会话留存收紧：MAX_KEEP 8→3，超 24h 未更新即过期删除，索引淘汰同步删数据；
 *   5. 每次开启拦截清空上一段 held 条目。
 *
 * 稳定性与性能（v2.13.3）：
 *   1. 填答/提交加并发闸：热键、面板、自动填答同时触发时只跑一个流程，避免互踩；
 *   2. engine.rows 与 store().rows 统一由 setRows() 写，杜绝两处状态分叉；
 *   3. 页面指纹改用 textContent + O(1) 计数：不再为了 innerText 强制同步重排；
 *   4. 「请求拦截」match 模式匹配串为空时不再全拦（原逻辑空串=命中一切）；
 *   5. 身份校验去掉三条永远返回 true 的死分支，行为不变、语义可读；
 *   6. 会话恢复的 Promise 补 catch，避免未处理拒绝污染控制台；
 *   7. 非顶层框架在打完标记后立即返回：iframe 不再构造配置、样式与十几个模块对象；
 *   8. 拦截列表同样按字节封顶（MAX_HOLD_BYTES 8MB），大请求体不会把内存吃满；
 *   9. NetGuard 拦下的假响应不再记入 HAR：此前会混进一批 body 全为 fakeBody 的“提交”，
 *      还可能被当成重放模板；XHR 侧用 __ng_held 永久标记，fetch 侧用 __warpXIntercepted；
 *  10. 题库指纹按数组引用缓存；面板轮询改节点缓存，且收起后不再刷新；
 *  11. 数字型答案按 0-based 越界时用 1-based 兜底（"3" 配 3 个选项 → 第 3 项），
 *      减少单题/小题库里“答案索引非法”的误报；显式配置 numericBase 时不启用兜底。
 *
 * 跨框架（iframe）协作（v2.14.0）：
 *   1. 题目整块渲染在 iframe（含跨域）里时，顶层 document 既看不到题干也点不到选项；
 *      现在子框架启动为「执行端」（FrameWorker），顶层为「指挥端」（FrameAgent），
 *      postMessage 只传打包后的题库行与结果，不读对方 document，跨域同样成立；
 *   2. 顶层探测不到题目时自动委派：fillAll 汇总各框架填答数与未完成题号；
 *      提交按钮在框架内时同理委派 submitAll；
 *   3. 子框架不渲染面板、不装 HAR/NetGuard（NetGuard 只在顶层初始化），
 *      避免接管 iframe 自身请求导致页面数据加载异常；
 *   4. popup 状态栏在内嵌框架有题目时显示“题目 N 个（内嵌框架）”；
 *   5. 直接调用：__WARPX__.frames() 统计框架数/题目数，__WARPX__.frame.fillAll(rows) 手动委派。
 *
 * 图形界面特性（本次补全重点）：
 *   1. 上、下、左、右四条边 + 四个角都能拖拽缩放，面板始终完整落在视口内；
 *   2. 字号、按钮内边距、输入框等全部使用 em，随面板尺寸自动等比缩放；
 *   3. 面板最小尺寸按“标题栏 + 底部按钮区”的实测高度动态计算，任何缩放下按钮都不会被裁切；
 *   4. 底部“重放上次提交 / 发送自定义请求”常驻于独立 dock 区，不随中间列表滚动。
 *      重放只是原样重发上次提交的内容，不保证正确答案，带一次性凭证时会被服务端拒绝。
 */
(() => {
  'use strict';
  if (typeof window === 'undefined') return;

  // 跨浏览器兼容：本文件既可能作为 world:MAIN 的页面脚本运行，也可能在某些浏览器
  // （Safari < 18.4、Firefox < 128 不支持 content_scripts.world）被当作隔离环境脚本注入。
  // 隔离环境下读不到页面题库，初始化没有任何意义：这里只留标记，由 bridge.js
  // 改用 <script> 把本文件注入页面环境后再启动。
  const HAS_EXT_API = (() => {
    try {
      // 只认只有「扩展内容脚本」才有的 getManifest，避免误判页面自带的 chrome.runtime
      const b = (typeof browser !== 'undefined') ? browser : null;
      const c = (typeof chrome !== 'undefined') ? chrome : null;
      if (b && b.runtime && typeof b.runtime.getManifest === 'function') return true;
      if (c && c.runtime && typeof c.runtime.getManifest === 'function') return true;
      return false;
    } catch (e) { return false; }
  })();
  if (HAS_EXT_API) {
    try {
      document.documentElement.setAttribute('data-warpx-isolated', '1');
      window.postMessage({ type: 'WARPX_NEED_MAIN' }, '*');
    } catch (e) { /* 忽略 */ }
    return;
  }

  if (window.__WARPX_MAIN__) return;
  Object.defineProperty(window, '__WARPX_MAIN__', { value: true, enumerable: false });
  try {
    // 供隔离环境的 bridge 识别"页面脚本已在运行"，避免重复注入
    document.documentElement.setAttribute('data-warpx-main', '1');
    document.documentElement.removeAttribute('data-warpx-isolated');
  } catch (e) { /* 忽略 */ }

  // 扩展以 all_frames: true 注入，只在顶层框架启用完整功能，避免每个 iframe 都渲染一份面板
  const IS_TOP = (() => { try { return window.top === window; } catch (e) { return false; } })();
  // 非顶层框架不再直接返回：题目可能整体渲染在 iframe 里（且多半跨域），
  // 顶层拿不到它的 DOM，只能由子框架自己探测与填答——子框架会跑 boot() 里的 FrameWorker 分支。
  // 子框架不渲染面板、不装 NetGuard/HAR，只保留 DomProbe + Cursor + 填答逻辑。

  /* ============ 配置 ============ */
  const DEFAULTS = {
    version: '2.14.0',
    auto: {
      enabled: false,
      loop: true,
      autoSubmit: true,
      confirmSubmit: false,
      delayFill: 300,
      delayNext: 500,
      delayRetry: 1200,
      maxRetry: 10,
      guardInterval: 800
    },
    ui: { panel: false, opacity: 0.7 },
    // 光标模拟：点击/输入前补齐指针与键盘事件链，并把光标还原到页面
    cursor: {
      enabled: true,
      hover: true,            // 点击前先移过去
      stepMs: [6, 16],        // 每次移动间隔
      moveSteps: [4, 9],      // 移动分几步
      typeChunk: [1, 3],      // 一次输入几个字
      typeMs: [10, 30],
      restoreFocus: true      // 面板操作完把焦点还给页面
    },
    // 焦点覆写：通过 API 覆写让页面始终认为自己有焦点（dock「焦点保持」可开关，状态记在 localStorage）
    focusGuard: { enabled: true },
    // 反检测：抹掉合成事件与自动化环境的可识别痕迹（dock「反检测」可开关，状态记在 localStorage）
    stealth: { enabled: true },
    hotkey: {
      fillKey: 'Control',
      nextKey: 'Alt',
      toggleAutoKey: 'F8',
      panicKey: 'F9',
      modifierDelay: 200,
      demoClass: '',
      demoName: '',
      nextKeywords: ['下一页', '下一题', '下页', 'next page', 'next question']
    },
    bank: {
      path: null, stemKey: null, optionsKey: null, answerKey: null,
      typeKey: null, explainKey: null, numericBase: null, typeAliases: {}
    },
    dom: {
      identityPanel: null, className: null, studentName: null,
      startBtn: null, nextBtn: null, submitBtn: null,
      resultPanel: null, wrongList: null,
      questionInput: null, questionInputRoot: null, questionGroup: null,
      countTolerance: 0.2,
      optionSelectors: ['.option', '[data-o]', '[data-option]', '[role=radio]', '[role=checkbox]', '.opt', '[data-opt]', '.answer-item', '[role=option]'],
      inputSelectors: ['input[type=radio]', 'input[type=checkbox]']
    },
    limits: {
      maxQuestions: 2000, maxDepth: 6, maxVisited: 50000,
      strictMinHit: 0.5, looseMinHit: 0.3, loose: false,
      warnLimit: 50, tableLimit: 200
    },
    har: {
      enabled: true,
      maxEntries: 300,
      maxBytes: 16 * 1024 * 1024,   // 录制缓冲总字节上限，超出按 FIFO 淘汰最旧条目
      captureBodyMax: 2 * 1024 * 1024,
      analyzeOnDetect: true,
      logConsole: true,
      autoInjectOnHar: true,
      // 分析线索：由使用者主动提供自己已知的信息，用于在 HAR 中更精确地定位属于自己的记录。
      // 只用于“过滤/排序/核对”，不会凭空生成答案，也不会联网索取额外数据。
      hints: {
        name: '',        // 姓名（本人）
        score: '',       // 已知得分，用于锁定对应的判卷响应
        ref: '',         // 班级/学号/考试名等参考标识
        count: '',       // 预期题目数量
        strict: false    // 严格模式：只保留命中线索的记录
      }
    }
  };

  const merge = (a, b) => {
    const o = { ...a };
    for (const k in b) {
      o[k] = (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) &&
              a[k] && typeof a[k] === 'object' && !Array.isArray(a[k]))
        ? merge(a[k], b[k]) : b[k];
    }
    return o;
  };

  const USER_CONFIG = window.__WARPX_CONFIG__ || {};
  const CONFIG = merge(DEFAULTS, USER_CONFIG);

  /* ============ 通用工具 ============ */
  let engine = null;          // 全局唯一的答题引擎，由 boot() 创建
  const GLOBAL_STORE = new WeakMap();
  const store = () => {
    let s = GLOBAL_STORE.get(window);
    if (!s) { s = { rows: [], engine: null, bank: null, fields: null }; GLOBAL_STORE.set(window, s); }
    return s;
  };
  // engine.rows 与 store().rows 必须始终是同一份引用：以前每个调用点手写两行赋值，
  // 漏一处就会出现“面板显示 N 题、填答按 M 题跑”的分叉。统一从这里改。
  const setRows = (rows) => {
    const list = Array.isArray(rows) ? rows : [];
    store().rows = list;
    if (engine) engine.rows = list;
    return list;
  };

  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const rand = (min, max) => min + Math.random() * (max - min);
  const clamp = (v, min, max) => (max < min ? min : (v < min ? min : (v > max ? max : v)));
  const log = {
    info: (...a) => console.info('%c[warpX]', 'color:#3d7ee8;font-weight:bold', ...a),
    ok:   (...a) => console.log('%c[warpX]', 'color:#1b9b73;font-weight:bold', ...a),
    warn: (...a) => console.warn('%c[warpX]', 'color:#c98a2b;font-weight:bold', ...a),
    err:  (...a) => console.error('%c[warpX]', 'color:#d85c6a;font-weight:bold', ...a)
  };
  const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const getByPath = (root, path) => {
    if (!path) return undefined;
    let cur = root;
    for (const k of String(path).split('.')) { if (cur == null) return undefined; cur = cur[k]; }
    return cur;
  };
  const isVisible = (el) => {
    if (!el) return false;
    if (el.hasAttribute && el.hasAttribute('hidden')) return false;
    if (el.getAttribute && el.getAttribute('aria-hidden') === 'true') return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    if (el.getClientRects().length === 0) return false;
    return true;
  };
  const isClickable = (b) => b && !b.disabled && b.getAttribute('aria-disabled') !== 'true'
    && !(b.classList && b.classList.contains('disabled'));
  const isEditableTarget = (e) => {
    const t = e.target; if (!t) return false;
    const tag = (t.tagName || '').toLowerCase();
    return tag === 'input' || tag === 'textarea' || tag === 'select' || t.isContentEditable;
  };
  const setInputValue = (inp, val) => {
    if (!inp) return;
    const proto = (typeof HTMLInputElement !== 'undefined' && inp instanceof HTMLInputElement) ? HTMLInputElement.prototype
      : (typeof HTMLTextAreaElement !== 'undefined' && inp instanceof HTMLTextAreaElement) ? HTMLTextAreaElement.prototype
      : (typeof HTMLSelectElement !== 'undefined' && inp instanceof HTMLSelectElement) ? HTMLSelectElement.prototype
      : null;
    const desc = proto && Object.getOwnPropertyDescriptor(proto, 'value');
    if (desc && desc.set) desc.set.call(inp, val); else inp.value = val;
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    inp.dispatchEvent(new Event('change', { bubbles: true }));
  };

  /* ============ 题库探测 ============ */
  const STEM_KEYS = ['stem','questionStem','questionTitle','question','q','title','content','subject','problem','topic','text','desc','description','name','questionContent','questionText','stemText','questionDesc','timu','tm','biaoti','wenti'];
  const OPT_KEYS = ['options','optionList','optionsList','choices','choiceList','selectItems','selectList','optionArr','items','candidates','opts','option','answerOptions','questionOptions','optionVOList','choiceItems','xuanxiang','xx'];
  const ANS_KEYS = ['answer','correctAnswer','rightAnswer','correct','correctOption','correctIndex','trueAnswer','standardAnswer','answerIndex','right','answerKey','correctKeys','keys','answers','correctAnswers','rightAnswers','answerList','answerText','ans','daan','da','zqda','rightKey','standardKey','correctKey'];
  const TYPE_KEYS = ['type','questionType','qtype','kind','category','mode','tixing','tx','questionTypeName'];
  const EXPLAIN_KEYS = ['explain','explanation','analysis','analyze','resolve','answerAnalysis','answerExplain','analysisText','remark','comment','solution','jiexi','parse'];
  const OPT_TEXT_KEYS = ['text','content','title','option','value','desc','optionText','optionContent','name','html','body','label','optionValue','optionName','choiceText','itemText'];
  const OPT_LABEL_KEYS = ['key','label','letter','optionLabel','optionKey','index','id','prefix','code','optionCode','choiceKey','no','num','sort'];
  const OPT_CORRECT_KEYS = ['isCorrect','correct','isRight','right','selected','isSelected','correctFlag','isAnswer','answerFlag','isTrue','rightFlag'];
  // 明显不是答案的字段：通用兜底绝不能把 id/序号/分值/时间等当成“答案”挖出来
  const NON_ANSWER_KEYS = new Set([
    'id','qid','questionid','paperid','examid','uuid','guid','sort','sortnum','order','ordernum',
    'num','no','number','seq','index','score','point','points','difficulty','level','chapter','section',
    'status','state','flag','createtime','updatetime','timestamp','ts','time','date','year','version',
    'weight','count','total','page','pagesize','size','length','duration','limit','offset','uid','userid',
    'studentid','classid','courseid','subjectid','knowledgeid','parentid','pid','cid','sid','tid','gid',
    'typeid','categoryid','code','price','percent','rate','ratio','progress','starttime','endtime',
    'submittime','answertime','usetime','elapsed'
  ]);
  const isNonAnswerKey = (k) => {
    const s = String(k).toLowerCase();
    return NON_ANSWER_KEYS.has(s) || /(^|[_-])id$/.test(s);
  };
  const ANSWERISH_KEY_RE = /answer|correct|right|daan|zqda|^(ans|da|key)$/i;

  const isLikelyStem = (v) => typeof v === 'string' && v.trim().length >= 1;
  const isLikelyOptions = (v) => {
    if (Array.isArray(v)) {
      if (v.length < 2 || v.length > 30) return false;
      return v.every(x => typeof x === 'string' || (x && typeof x === 'object' && !Array.isArray(x)));
    }
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      const ks = Object.keys(v);
      return ks.length >= 2 && ks.length <= 30 && ks.every(k => /^[A-Za-z]$/.test(toHalfWidth(k)));
    }
    return false;
  };
  const isLikelyAnswer = (v) => {
    if (Number.isInteger(v)) return true;
    if (typeof v === 'string' && v.length >= 1 && v.length <= 100) return true;
    if (Array.isArray(v)) return v.length > 0 && v.length <= 30 && v.every(x => Number.isInteger(x) || (typeof x === 'string' && x.length <= 100));
    return false;
  };
  const getOptionsArray = (optVal) => {
    if (Array.isArray(optVal)) return optVal;
    if (optVal && typeof optVal === 'object') {
      const ks = Object.keys(optVal);
      if (ks.length > 0 && ks.every(k => /^[A-Za-z]$/.test(toHalfWidth(k)))) return ks.sort().map(k => optVal[k]);
    }
    return null;
  };

  function analyzeQuestion(obj) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
    const keys = Object.keys(obj);
    if (keys.length < 2) return null;
    const fields = {};
    const bk = CONFIG.bank || {};
    if (bk.stemKey && bk.stemKey in obj && isLikelyStem(obj[bk.stemKey])) fields.stem = bk.stemKey;
    if (!fields.stem) {
      for (const k of STEM_KEYS) if (k in obj && isLikelyStem(obj[k])) { fields.stem = k; break; }
      if (!fields.stem) for (const k of keys) if (isLikelyStem(obj[k])) { fields.stem = k; break; }
    }
    if (bk.optionsKey && bk.optionsKey in obj && isLikelyOptions(obj[bk.optionsKey])) fields.options = bk.optionsKey;
    if (!fields.options) {
      // 名字本身就是答案字段的（answer/answers…），即使“看起来像选项列表”也不能当选项
      for (const k of OPT_KEYS) {
        if (!(k in obj) || ANS_KEYS.includes(k)) continue;
        if (isLikelyOptions(obj[k])) { fields.options = k; break; }
      }
      if (!fields.options) for (const k of keys) {
        if (k === fields.stem || ANS_KEYS.includes(k)) continue;
        if (isLikelyOptions(obj[k])) { fields.options = k; break; }
      }
    }
    // 填空/简答：没有 options 也算合法题目
    if (!fields.stem) return null;
    if (bk.answerKey && bk.answerKey in obj && isLikelyAnswer(obj[bk.answerKey])) fields.answer = bk.answerKey;
    if (!fields.answer) {
      for (const k of ANS_KEYS) {
        if (k in obj && k !== fields.stem && k !== fields.options && isLikelyAnswer(obj[k])) { fields.answer = k; break; }
      }
      if (!fields.answer) {
        // 兜底只接受“名字像答案”的字段（answer/correct/…）。
        // 服务端判卷站的题目接口只有题干+选项，没有答案字段——
        // 绝不能把 id/序号/分值/时间等“看起来像答案的值”硬挖成答案。
        for (const k of keys) {
          if (k === fields.stem || k === fields.options) continue;
          if (isNonAnswerKey(k) || !ANSWERISH_KEY_RE.test(k)) continue;
          if (isLikelyOptions(obj[k])) continue;
          if (isLikelyAnswer(obj[k])) { fields.answer = k; break; }
        }
      }
    }
    // 注：已移除“把 options 字段本身当答案”的兜底——选项列表不是答案
    if (!fields.answer && fields.options) {
      const arr = getOptionsArray(obj[fields.options]);
      if (arr && arr.every(o => o && typeof o === 'object')) {
        if (arr.some(o => OPT_CORRECT_KEYS.some(k => typeof o[k] === 'boolean'))) fields.answerFromOptionFlag = true;
      }
    }
    if (bk.typeKey && bk.typeKey in obj) fields.type = bk.typeKey;
    else for (const k of TYPE_KEYS) if (k in obj && k !== fields.stem && k !== fields.options && k !== fields.answer) { fields.type = k; break; }
    if (bk.explainKey && bk.explainKey in obj) fields.explain = bk.explainKey;
    else for (const k of EXPLAIN_KEYS) if (k in obj && k !== fields.stem && k !== fields.options && k !== fields.answer) { fields.explain = k; break; }
    return fields;
  }

  const SKIP_KEYS = new Set([
    'window','self','top','parent','frames','document','location','navigator','history','screen',
    'localStorage','sessionStorage','indexedDB','caches','console','performance','crypto','speechSynthesis',
    'chrome','webkitStorageInfo','external','customElements','visualViewport',
    'jQuery','$','Vue','React','ReactDOM','angular','__VUE__','__VUE_DEVTOOLS_GLOBAL_HOOK__',
    '__REACT_DEVTOOLS_GLOBAL_HOOK__','require','define','module','exports','__webpack_require__',
    'gtag','ga','dataLayer','_gaq','FB','twttr','gapi','adsbygoogle','googletag','__proto__','constructor',
    '__WARPX_MAIN__','__WARPX__','__WARPX_CONFIG__','__WARPX_HOTKEY_KD__','__WX_BRIDGE__'
  ]);

  function isLibraryLike(obj) {
    try {
      const keys = Object.keys(obj);
      if (keys.length > 60) return true;
      let fnCount = 0;
      for (const k of keys) { try { if (typeof obj[k] === 'function') fnCount++; } catch (e) { fnCount++; } }
      return fnCount > keys.length * 0.5 && keys.length > 10;
    } catch (e) { return true; }
  }

  function scoreArray(arr) {
    if (!Array.isArray(arr) || arr.length < 1 || arr.length > CONFIG.limits.maxQuestions) return null;
    const sampleSize = Math.min(8, arr.length);
    let hit = 0, withAnswer = 0, sampleFields = null;
    for (let i = 0; i < sampleSize; i++) {
      const f = analyzeQuestion(arr[i]);
      if (f) {
        hit++;
        if (f.answer || f.answerFromOptionFlag) withAnswer++;
        if (!sampleFields) sampleFields = f;
      }
    }
    if (hit === 0) return null;
    const hitRate = hit / sampleSize;
    const answerRate = withAnswer / sampleSize;
    if (hitRate < CONFIG.limits.looseMinHit) return null;
    const isStrict = hitRate >= CONFIG.limits.strictMinHit && answerRate >= 0.8;
    return { fields: sampleFields, hitRate, answerRate, isStrict, sampleSize };
  }

  function detectBanks() {
    const candidates = [];
    const seen = new WeakSet();
    let visited = 0;
    function walk(node, path, depth) {
      if (visited >= CONFIG.limits.maxVisited || !node || typeof node !== 'object' || depth > CONFIG.limits.maxDepth) return;
      if (seen.has(node)) return;
      seen.add(node);
      visited++;
      if (Array.isArray(node)) {
        const s = scoreArray(node);
        if (s) candidates.push({ path, data: node, ...s });
        for (let i = 0; i < Math.min(node.length, 5); i++) walk(node[i], path + '[' + i + ']', depth + 1);
        return;
      }
      if (path !== '(root)' && isLibraryLike(node)) return;
      let keys;
      try { keys = Object.keys(node); } catch (e) { return; }
      for (const k of keys) {
        if (SKIP_KEYS.has(k) || k.startsWith('__') || k.startsWith('webkit')) continue;
        let v;
        try { v = node[k]; } catch (e) { continue; }
        if (v === null || v === undefined || typeof v === 'function') continue;
        walk(v, path + '.' + k, depth + 1);
      }
    }
    walk(window, '(root)', 0);
    candidates.sort((a, b) => {
      if (a.isStrict !== b.isStrict) return b.isStrict - a.isStrict;
      if (a.answerRate !== b.answerRate) return b.answerRate - a.answerRate;
      if (a.hitRate !== b.hitRate) return b.hitRate - a.hitRate;
      return b.data.length - a.data.length;
    });
    const uniq = [];
    const dataSet = new WeakSet();
    for (const c of candidates) {
      if (dataSet.has(c.data)) continue;
      dataSet.add(c.data);
      uniq.push(c);
    }
    return uniq;
  }

  const LABEL_RE = /^\s*[（(]?([A-Za-z])[)）.、,，:：\s]\s*/;
  // 全角 → 半角、带圈序号：题库与页面文本里的常见变体，统一后再比对
  const toHalfWidth = (s) => String(s == null ? '' : s)
    .replace(/[\uFF01-\uFF5E]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .replace(/\u3000/g, ' ');
  const CIRCLED_NUMS = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳';
  const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  // 拆选项前缀：支持半角/全角字母、带圈序号①、与位置一致的数字序号"1."
  function splitOptionLabel(raw, i) {
    const t = toHalfWidth(raw).trim();
    const ci = CIRCLED_NUMS.indexOf(t.charAt(0));
    if (ci >= 0) return { label: LETTERS[ci] || null, text: t.slice(1).trim() };
    const m = t.match(LABEL_RE);
    if (m) return { label: m[1].toUpperCase(), text: t.slice(m[0].length).trim() };
    const nm = t.match(/^\s*(\d{1,2})\s*[.)、,，:：]\s*/);
    if (nm && Number(nm[1]) === i + 1) return { label: LETTERS[i] || null, text: t.slice(nm[0].length).trim() };
    return { label: null, text: t };
  }

  function normalizeQuestion(q, fields) {
    const rawOptions = getOptionsArray(q[fields.options]);
    const out = {
      stem: q[fields.stem],
      rawOptions,
      answer: undefined,
      type: fields.type ? q[fields.type] : undefined,
      explain: fields.explain ? q[fields.explain] : undefined,
      __fromOptionFlag: false
    };
    if (fields.answer) out.answer = q[fields.answer];
    else if (fields.answerFromOptionFlag && Array.isArray(rawOptions)) {
      out.__fromOptionFlag = true;
      out.answer = [];
      rawOptions.forEach((o, i) => {
        if (o && typeof o === 'object') {
          for (const k of OPT_CORRECT_KEYS) if (o[k] === true) { out.answer.push(i); break; }
        }
      });
    }
    return out;
  }

  function parseOptions(rawOptions) {
    if (!rawOptions || rawOptions.length < 2) return null;
    if (rawOptions.every(o => typeof o === 'string')) {
      return rawOptions.map((o, i) => {
        const s = splitOptionLabel(o, i);
        return { label: s.label || LETTERS[i], text: s.text };
      });
    }
    if (rawOptions.every(o => o && typeof o === 'object')) {
      return rawOptions.map((o, i) => {
        let label = null;
        for (const k of OPT_LABEL_KEYS) if (typeof o[k] === 'string' && /^[A-Za-z]$/.test(toHalfWidth(o[k]).trim())) { label = toHalfWidth(o[k]).trim().toUpperCase(); break; }
        let text = '';
        for (const k of OPT_TEXT_KEYS) {
          if (typeof o[k] === 'string' && o[k].trim() && o[k].trim().toUpperCase() !== label) { text = o[k].trim(); break; }
        }
        if (!text) text = String(o);
        const sp = splitOptionLabel(text, i);
        if (!label && sp.label) label = sp.label;
        text = sp.text;
        if (!label) label = LETTERS[i];
        return { label, text };
      });
    }
    return null;
  }

  function detectNumericBase(normalized, parsedOpts) {
    const nb = CONFIG.bank.numericBase;
    const isSampleable = (n) => n && !n.__fromOptionFlag && n.answer !== undefined;
    if (typeof nb === 'function') {
      let anyNumber = false;
      normalized.forEach(n => {
        if (!isSampleable(n)) return;
        const arr = Array.isArray(n.answer) ? n.answer : [n.answer];
        if (arr.some(Number.isInteger)) anyNumber = true;
      });
      return { base: null, mapper: nb, custom: true, forced: true, ambiguous: false, anyNumber, hasZero: false, hasOverflow: false, answerRange: null, optsRange: null };
    }
    if (nb === 0 || nb === 1) {
      let anyNumber = false;
      normalized.forEach(n => {
        if (!isSampleable(n)) return;
        const arr = Array.isArray(n.answer) ? n.answer : [n.answer];
        if (arr.some(Number.isInteger)) anyNumber = true;
      });
      return { base: nb, mapper: nb === 1 ? (a => a - 1) : (a => a), forced: true, custom: false, ambiguous: false, anyNumber, hasZero: false, hasOverflow: false, answerRange: null, optsRange: null };
    }
    let hasZero = false, hasOverflow = false, anyNumber = false;
    let minAns = Infinity, maxAns = -Infinity;
    let minOpts = Infinity, maxOpts = -Infinity;
    normalized.forEach((n, i) => {
      const opts = parsedOpts[i];
      if (!isSampleable(n) || !opts) return;
      minOpts = Math.min(minOpts, opts.length);
      maxOpts = Math.max(maxOpts, opts.length);
      const arr = Array.isArray(n.answer) ? n.answer : [n.answer];
      for (const a of arr) {
        if (Number.isInteger(a)) {
          anyNumber = true;
          if (a === 0) hasZero = true;
          if (a >= opts.length) hasOverflow = true;
          minAns = Math.min(minAns, a);
          maxAns = Math.max(maxAns, a);
        }
      }
    });
    const result = {
      base: 0, mapper: a => a, forced: false, custom: false, ambiguous: false, anyNumber,
      hasZero, hasOverflow,
      answerRange: anyNumber ? [minAns, maxAns] : null,
      optsRange: (minOpts !== Infinity) ? [minOpts, maxOpts] : null
    };
    if (!anyNumber) return result;
    if (hasZero && !hasOverflow) return result;
    if (!hasZero && hasOverflow) {
      result.base = 1;
      result.mapper = a => a - 1;
      return result;
    }
    result.ambiguous = true;
    return result;
  }

  function resolveAnswer(ans, opts, baseInfo, fromOptionFlag) {
    const res = { idx: [], err: null, warn: [] };
    if (!opts) { res.err = 'options 无法解析或不足 2 项'; return res; }
    if (ans === undefined || ans === null) { res.err = 'answer 缺失'; return res; }
    const arr = Array.isArray(ans) ? ans.slice() : [ans];
    if (arr.length === 0) { res.err = 'answer 为空'; return res; }
    const push = (i) => { if (!res.idx.includes(i)) res.idx.push(i); };
    const mapper = fromOptionFlag ? (a => a) : (baseInfo.mapper || (a => a));
    const L = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const baseDesc = () => fromOptionFlag ? '（来自选项标记）' : (baseInfo.custom ? '（自定义映射）' : (baseInfo.base === 1 ? '，1-based' : ''));
    for (const a of arr) {
      if (Number.isInteger(a)) {
        const i = mapper(a);
        if (!Number.isInteger(i) || i < 0 || i >= opts.length) {
          res.err = `答案索引非法（原始 ${a}，映射后 ${String(i)}${baseDesc()}，选项数 ${opts.length}）`;
          return res;
        }
        push(i);
        continue;
      }
      if (typeof a === 'string') {
        const t = toHalfWidth(a).trim();
        if (!t) { res.err = '答案字符串为空'; return res; }
        let li = opts.findIndex(o => o.label === t || o.label === t.toUpperCase());
        if (li >= 0) { push(li); continue; }
        // 分隔式多选答案："A,B" / "A、C" / "1,3"（数字按题库基准映射）
        const parts = t.split(/[\s,，、;；.。\/|]+/).filter(Boolean);
        if (parts.length > 1 && parts.every(p => /^[A-Za-z]$/.test(p) || /^\d{1,2}$/.test(p))) {
          let allOk = true;
          const idxs = [];
          for (const p of parts) {
            let ci = -1;
            if (/^[A-Za-z]$/.test(p)) {
              const up = p.toUpperCase();
              ci = opts.findIndex(o => o.label === up);
              if (ci < 0) { const pi = L.indexOf(up); ci = (pi >= 0 && pi < opts.length) ? pi : -1; }
            } else {
              const ni = mapper(parseInt(p, 10));
              ci = (Number.isInteger(ni) && ni >= 0 && ni < opts.length) ? ni : -1;
            }
            if (ci < 0) { allOk = false; break; }
            if (!idxs.includes(ci)) idxs.push(ci);
          }
          if (allOk && idxs.length) {
            idxs.forEach(push);
            res.warn.push(`答案 "${t}" 按分隔符拆分为 ${idxs.length} 个选项`);
            continue;
          }
        }
        if (/^[A-Za-z]{2,}$/.test(t)) {
          const letters = t.split('').map(ch => ch.toUpperCase());
          const labelIndices = [];
          let allLabelHit = true;
          for (const up of letters) {
            const ci = opts.findIndex(o => o.label === up);
            if (ci < 0) { allLabelHit = false; break; }
            if (!labelIndices.includes(ci)) labelIndices.push(ci);
          }
          if (allLabelHit) { labelIndices.forEach(push); continue; }
          const posIndices = [];
          let posValid = true;
          for (const up of letters) {
            const ci = L.indexOf(up);
            if (ci < 0 || ci >= opts.length) { posValid = false; break; }
            if (!posIndices.includes(ci)) posIndices.push(ci);
          }
          if (posValid) {
            posIndices.forEach(push);
            res.warn.push(`答案多字母 "${t}" 无法匹配选项标签，已按字母位置映射`);
            continue;
          }
          res.err = `答案多字母 "${t}" 中字母无法映射到选项`;
          return res;
        }
        if (/^[A-Za-z]$/.test(t)) {
          const up = t.toUpperCase();
          const idx = L.indexOf(up);
          if (idx >= 0 && idx < opts.length) {
            push(idx);
            res.warn.push(`答案单字母 "${t}" 未命中选项标签，已按 A=0 位置映射到选项 ${opts[idx].label}`);
            continue;
          }
        }
        const ti = opts.findIndex(o => o.text === t);
        if (ti >= 0) { push(ti); continue; }
        // 归一化后再精确比对一次（全角/半角、首尾空白差异）
        const tni = opts.findIndex(o => toHalfWidth(o.text).trim() === t);
        if (tni >= 0) { push(tni); continue; }
        // 带圈序号答案："①" → 第 1 个选项
        if (t.length === 1) {
          const cci = CIRCLED_NUMS.indexOf(t);
          if (cci >= 0 && cci < opts.length) {
            push(cci);
            res.warn.push(`答案 "${t}" 按带圈序号映射到选项 ${opts[cci].label}`);
            continue;
          }
        }
        // 纯数字字符串答案："1"（先按选项文本精确匹配失败后，才按索引映射）
        if (/^\d{1,2}$/.test(t)) {
          let ni = mapper(parseInt(t, 10));
          let byFallback = false;
          // 0-based 越界时按 1-based 再试一次：单题题库推不出数字基准（anyNumber=false 时 base 固定 0），
          // 而人写答案常用 1 起编号——"3" 配 3 个选项应落到第 3 项，而不是判成“索引非法”。
          // 只在没有显式指定基准（numericBase 未配置、未强制）时兜底，避免覆盖用户意图。
          if (!(Number.isInteger(ni) && ni >= 0 && ni < opts.length)
              && !baseInfo.custom && !baseInfo.forced) {
            const alt = parseInt(t, 10) - 1;
            if (Number.isInteger(alt) && alt >= 0 && alt < opts.length) { ni = alt; byFallback = true; }
          }
          if (Number.isInteger(ni) && ni >= 0 && ni < opts.length) {
            push(ni);
            res.warn.push(byFallback
              ? `数字答案 "${t}" 按 1-based 兜底映射到选项 ${opts[ni].label}`
              : `数字答案 "${t}" 按索引映射到选项 ${opts[ni].label}${baseDesc()}`);
            continue;
          }
        }
        const hits = opts.map((o, i) => ({ i, hit: (t.length >= 1 && o.text.includes(t)) || (t.length >= 2 && t.includes(o.text)) })).filter(x => x.hit);
        if (hits.length === 1) { push(hits[0].i); res.warn.push(`答案 "${t}" 使用包含匹配到选项 ${opts[hits[0].i].label}`); continue; }
        res.err = `答案 "${t}" 无法映射到任何选项` + (hits.length > 1 ? '（包含匹配命中多个）' : '');
        return res;
      }
      res.err = `答案类型不支持（${typeof a}）`;
      return res;
    }
    return res;
  }

  /* ============ 题型归一化 ============ */
  const VALID_TYPES = ['single', 'multiple', 'judge', 'fill', 'select', 'open'];
  const TYPE_WORDS = [
    'single','single_choice','单选','单选题','radio','singlechoice','choose','选择题',
    'multiple','multi','multi_choice','多选','多选题','checkbox','multiplechoice','muti',
    'judge','judgment','boolean','bool','torf','true_false','判断','判断题','对错',
    'fill','fill_blank','fillblank','blank','填空','填空题','multifill','multi_fill','多空','多空填空',
    'select','dropdown','下拉','下拉选择','选择框',
    'open','essay','short','short_answer','简答','简答题','问答','问答题','开放','开放问答','subjective','text'
  ];
  const isTypeish = (v) => {
    if (typeof v !== 'string') return false;
    const s = v.trim().toLowerCase();
    if (!s || s.length > 12) return false;
    const aliases = CONFIG.bank.typeAliases || {};
    if (VALID_TYPES.includes(aliases[s]) || VALID_TYPES.includes(aliases[v.trim()])) return true;
    return TYPE_WORDS.includes(s);
  };

  function normalizeType(t) {
    if (t === undefined || t === null) return { type: undefined };
    const raw = String(t).trim();
    const s = raw.toLowerCase();
    const aliases = CONFIG.bank.typeAliases || {};
    const pick = (v) => (VALID_TYPES.includes(v) ? v : undefined);
    const a1 = pick(aliases[raw]) || pick(aliases[s]);
    if (a1) return { type: a1 };
    if (['single','single_choice','单选','单选题','radio','1','singlechoice','choose'].includes(s)) return { type: 'single' };
    if (['multiple','multi','multi_choice','多选','多选题','checkbox','2','multiplechoice'].includes(s)) return { type: 'multiple' };
    if (['judge','judgment','boolean','bool','torf','true_false','判断','判断题','对错','3'].includes(s)) return { type: 'judge' };
    if (['fill','fill_blank','fillblank','blank','填空','填空题','4'].includes(s)) return { type: 'fill' };
    if (['multifill','multi_fill','多空填空','5'].includes(s)) return { type: 'fill' };
    if (['select','dropdown','下拉','下拉选择','选择框','6'].includes(s)) return { type: 'select' };
    if (['open','essay','short','short_answer','简答','简答题','问答','问答题','开放','开放问答','subjective','7'].includes(s)) return { type: 'open' };
    return { type: undefined, invalid: t };
  }

  /* ============ 判断题：选项文案 / 答案值 → 布尔 ============ */
  const TRUE_WORDS = ['正确', '对', '是', '真', '√', '✓', 'true', 't', 'yes', 'y', 'right'];
  const FALSE_WORDS = ['错误', '错', '否', '假', '×', '✗', 'false', 'f', 'no', 'n', 'wrong'];
  const judgeWord = (v) => {
    const t = String(v == null ? '' : v).trim().toLowerCase();
    if (!t) return null;
    if (TRUE_WORDS.includes(t)) return true;
    if (FALSE_WORDS.includes(t)) return false;
    return null;
  };
  // 判断题答案 → true/false（支持 true/"正确"/"对"/1/0/选项字母）
  function resolveJudge(ans, opts, baseInfo) {
    if (ans === undefined || ans === null || ans === '') return null;
    const a = Array.isArray(ans) ? ans[0] : ans;
    if (typeof a === 'boolean') return a;
    const w = judgeWord(a);
    if (w !== null) return w;
    if (typeof a === 'number' || /^\d+$/.test(String(a).trim())) {
      const n = Number(a);
      if (n === 1) return true;
      if (n === 0) return false;
    }
    // 落到选项上判断："A"/"B" 这类先解析成下标，再看该选项文案
    if (opts && opts.length) {
      const r = resolveAnswer([a], opts, baseInfo, false);
      if (!r.err && r.idx.length === 1) {
        const wt = judgeWord(opts[r.idx[0]].text);
        if (wt !== null) return wt;
      }
    }
    return null;
  }

  /* ============ 填空/简答：答案 → 文本数组（逐空） ============ */
  function answerToTexts(ans, splitByArray) {
    if (ans === undefined || ans === null) return [];
    if (Array.isArray(ans)) return ans.map(x => String(x == null ? '' : x).trim()).filter(Boolean);
    let s = String(ans).replace(/\\n/g, '\n').replace(/\r\n?/g, '\n').trim();
    if (!s) return [];
    if (splitByArray === false) return [s];
    // 只有一空时保持整段文本；明显是分号/换行分隔的多空才拆
    if (/[；;|\n]/.test(s)) {
      const parts = s.split(/[；;|\n]+/).map(x => x.trim()).filter(Boolean);
      if (parts.length > 1) return parts;
    }
    return [s];
  }

  function runOnBank(bank, fields, looseMode) {
    const normalized = bank.map(q => (q && typeof q === 'object') ? normalizeQuestion(q, fields) : null);
    const parsedOpts = normalized.map(n => n ? parseOptions(n.rawOptions) : null);
    const baseInfo = detectNumericBase(normalized, parsedOpts);
    const errors = [], warnings = [], rows = [];
    let missingType = 0, missingExplain = 0, skipped = 0, disorderCount = 0;
    const L = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    if (baseInfo.anyNumber && baseInfo.ambiguous) {
      warnings.push(`答案数字基准存在歧义，已默认按 ${baseInfo.base === 1 ? '1-based' : '0-based'} 处理`);
    }
    normalized.forEach((n, i) => {
      const no = i + 1;
      const before = errors.length;
      const err = (m) => errors.push(`第${no}题：${m}`);
      const warn = (m) => warnings.push(`第${no}题：${m}`);
      if (!n) { if (looseMode) { skipped++; warn('不是对象，已跳过'); } else err('不是对象'); return; }
      if (typeof n.stem !== 'string' || !n.stem.trim()) { if (looseMode) { skipped++; warn('缺少题干，已跳过'); } else err('缺少题干'); return; }
      const opts = parsedOpts[i];
      let tRes = normalizeType(n.type);
      if (tRes.invalid !== undefined) { err(`type 非法（${JSON.stringify(n.type)}）`); return; }
      // 没写题型时按形态推断
      let finalType = tRes.type;
      if (!finalType) finalType = opts ? 'choice' : (typeof n.answer === 'string' ? 'fill' : 'open');

      // ---- 判断题：选项就是“正确/错误”，答案可是 true/"正确"/"对"/1/字母 ----
      const judgeLike = opts && opts.length === 2 && opts.every(o => judgeWord(o.text) !== null);
      if (finalType === 'judge' || judgeLike) {
        const bool = resolveJudge(n.answer, opts, baseInfo);
        if (bool === null) { if (looseMode) { skipped++; warn('判断题答案无法解析，已跳过'); } else err('判断题答案无法解析'); return; }
        let pick = -1;
        for (let k = 0; k < (opts ? opts.length : 0); k++) if (judgeWord(opts[k].text) === bool) { pick = k; break; }
        if (pick < 0) pick = bool ? 0 : 1;
        if (!opts || pick >= opts.length) { err('判断题选项与答案不匹配'); return; }
        if (!tRes.type) missingType++;
        const jrow = {
          题号: no, 类型: '判断', 题干: String(n.stem).trim(),
          正确答案: bool ? '正确' : '错误',
          答案内容: opts[pick] ? opts[pick].text : (bool ? '正确' : '错误'),
          解析: typeof n.explain === 'string' ? n.explain : ''
        };
        Object.defineProperty(jrow, '__idx', { value: [pick], enumerable: true });
        Object.defineProperty(jrow, '__kind', { value: 'judge', enumerable: false });
        Object.defineProperty(jrow, '__answer', { value: bool, enumerable: false });
        rows.push(jrow);
        return;
      }

      // ---- 填空 / 简答 / 下拉 ----
      if (finalType === 'fill' || finalType === 'open' || finalType === 'select') {
        let texts = answerToTexts(n.answer, true);
        // 下拉题答案若写成字母/索引，映射成选项原文（页面 select 用文本匹配）
        if (finalType === 'select' && opts && texts.length === 1 && /^[A-Za-z]$|^\d+$/.test(texts[0])) {
          const r = resolveAnswer([texts[0]], opts, baseInfo, false);
          if (!r.err && r.idx.length === 1) texts = [opts[r.idx[0]].text];
        }
        // 开放题（以及没有答案的简答）允许无参考答案：保留题目占位，填答时正常跳过，不报错
        const noAnswer = !texts.length;
        const allowEmpty = finalType === 'open';
        if (noAnswer && !allowEmpty) {
          if (looseMode) { skipped++; warn('答案为空，已跳过'); } else err('答案为空'); return;
        }
        if (noAnswer && allowEmpty) warn('开放题无参考答案，已保留占位（填答时跳过）');
        if (!tRes.type) missingType++;
        const label = finalType === 'open' ? '简答' : (finalType === 'select' ? '下拉' : '填空');
        const frow = {
          题号: no, 类型: label, 题干: String(n.stem).trim(),
          正确答案: noAnswer ? '（无参考答案）' : texts.join(' | '),
          答案内容: noAnswer ? '' : texts.join(' | '),
          解析: typeof n.explain === 'string' ? n.explain : ''
        };
        Object.defineProperty(frow, '__idx', { value: [], enumerable: true });
        Object.defineProperty(frow, '__kind', { value: finalType, enumerable: false });
        Object.defineProperty(frow, '__answer', { value: texts, enumerable: false });
        Object.defineProperty(frow, '__noAnswer', { value: noAnswer, enumerable: false });
        rows.push(frow);
        return;
      }

      // ---- 单选 / 多选 ----
      if (!opts) { if (looseMode) { skipped++; warn('options 无法解析或不足 2 项，已跳过'); } else err('options 无法解析或不足 2 项'); return; }
      const res = resolveAnswer(n.answer, opts, baseInfo, n.__fromOptionFlag);
      res.warn.forEach(w => warn(w));
      if (res.err) { if (looseMode) { skipped++; warn(res.err + '，已跳过'); } else err(res.err); return; }
      if (res.idx.length === 0) { err('answer 为空'); return; }
      if (errors.length > before) return;
      const beforeDedup = res.idx.length;
      const uniq = Array.from(new Set(res.idx)).sort((a, b) => a - b);
      if (uniq.length !== beforeDedup) warn('答案存在重复，已去重后输出');
      let choiceType = tRes.type;
      if (!choiceType) choiceType = uniq.length === 1 ? 'single' : 'multiple';
      if (choiceType === 'single' && uniq.length !== 1) err('单选题 answer 数量不为 1');
      else if (choiceType === 'multiple' && uniq.length === 1) warn('多选题只有 1 个答案，请确认是否漏选');
      if (errors.length > before) return;
      if (!tRes.type) missingType++;
      if (typeof n.explain !== 'string' || !n.explain.trim()) missingExplain++;
      const labels = uniq.map(x => opts[x].label);
      const positions = uniq.map(x => L[x]);
      if (labels.join('') !== positions.join('')) disorderCount++;
      const row = {
        题号: no,
        // 类型列用推导出的 choiceType：题库没写 type 时 finalType 是 'choice'，
        // 用它判断会把“两个答案的多选题”标成单选（__kind 却是 multiple），面板与实际不符。
        类型: choiceType === 'multiple' ? '多选' : '单选',
        题干: String(n.stem).trim(),
        正确答案: labels.join(''),
        答案内容: uniq.map(x => opts[x].text).join(' / '),
        解析: typeof n.explain === 'string' ? n.explain : ''
      };
      Object.defineProperty(row, '__idx', { value: uniq, enumerable: false });
      Object.defineProperty(row, '__kind', { value: choiceType, enumerable: false });
      rows.push(row);
    });
    if (rows.length > CONFIG.limits.maxQuestions) {
      errors.push(`提取结果共 ${rows.length} 题，超过上限 ${CONFIG.limits.maxQuestions} 题，已拒绝输出`);
    }
    if (looseMode && normalized.length > 0 && skipped / normalized.length > 0.5) {
      errors.push(`宽松模式下跳过 ${skipped} / ${normalized.length} 题（> 50%），判定题库结构不匹配，拒绝输出`);
    }
    return { errors, warnings, rows, missingType, missingExplain, skipped, baseInfo, fields, disorderCount };
  }

  const KNOWN_GETTERS = [
    ['__WARP_MANUAL_BANK__', () => (typeof window !== 'undefined' ? window.__WARP_MANUAL_BANK__ : undefined)],
    ['QUESTIONS', () => (typeof QUESTIONS !== 'undefined' ? QUESTIONS : undefined)],
    ['questions', () => (typeof questions !== 'undefined' ? questions : undefined)],
    ['QuestionList', () => (typeof QuestionList !== 'undefined' ? QuestionList : undefined)],
    ['questionList', () => (typeof questionList !== 'undefined' ? questionList : undefined)],
    ['QuestionData', () => (typeof QuestionData !== 'undefined' ? QuestionData : undefined)],
    ['questionData', () => (typeof questionData !== 'undefined' ? questionData : undefined)],
    ['ExamData', () => (typeof ExamData !== 'undefined' ? ExamData : undefined)],
    ['examData', () => (typeof examData !== 'undefined' ? examData : undefined)],
    ['QuestionBank', () => (typeof QuestionBank !== 'undefined' ? QuestionBank : undefined)],
    ['questionBank', () => (typeof questionBank !== 'undefined' ? questionBank : undefined)],
    ['QuizData', () => (typeof QuizData !== 'undefined' ? QuizData : undefined)],
    ['quizData', () => (typeof quizData !== 'undefined' ? quizData : undefined)],
    ['QuizList', () => (typeof QuizList !== 'undefined' ? QuizList : undefined)],
    ['quizList', () => (typeof quizList !== 'undefined' ? quizList : undefined)]
  ];

  /* ============ HAR 录制 ============ */
  const HARRecorder = {
    entries: [],
    enabled: false,
    _origFetch: null,
    _origXHROpen: null,
    _origXHRSend: null,
    _cachedSubmit: undefined,
    _selfDepth: 0,
    _harMeta: {
      version: '1.2',
      creator: { name: 'warpX', version: CONFIG.version },
      pages: [],
      entries: []
    },
    start() {
      if (this.enabled) return;
      this.enabled = true;
      this.entries = [];
      this._bytes = 0;
      this._cachedSubmit = undefined;
      this._harMeta.pages = [{
        startedDateTime: new Date().toISOString(),
        id: 'page_1',
        title: location.href,
        pageTimings: { onContentLoad: -1, onLoad: -1 }
      }];
      this._harMeta.entries = this.entries;
      this._installFetch();
      this._installXHR();
      log.ok('HAR 监听已启动');
    },
    stop() {
      this.enabled = false;
      this._cachedSubmit = undefined;
      if (this._origFetch) { window.fetch = this._origFetch; this._origFetch = null; }
      if (this._origXHRSend) {
        XMLHttpRequest.prototype.send = this._origXHRSend;
        XMLHttpRequest.prototype.open = this._origXHROpen;
        this._origXHRSend = null; this._origXHROpen = null;
      }
      log.warn('HAR 监听已停止');
    },
    // 清空捕获缓冲（关闭 warpX 时用，不在页面里留请求记录）
    clear() {
      this.entries = [];
      this._bytes = 0;
      this._cachedSubmit = undefined;
      this._harMeta.entries = this.entries;
      this._harMeta.pages = [];
    },
    _recordEntry(entry) {
      if (!this.enabled) return;
      const reqText = entry.request && entry.request.postData && entry.request.postData.text;
      if (reqText) this._cachedSubmit = undefined;
      // 新提交请求：落盘提交模板，供跨域名页面自动重组重放
      if (reqText) { try { Session.save(); } catch (e) { /* 忽略 */ } }
      this.entries.push(entry);
      // 双上限：条数（maxEntries）与总字节（maxBytes）。
      // 只按条数限制时，300 条 × 2MB 响应体最坏可占 600MB 内存，页面直接卡死。
      const sizeOf = (e) => {
        try {
          return ((e.request && e.request.postData && e.request.postData.text || '').length)
            + ((e.response && e.response.content && e.response.content.text || '').length);
        } catch (err) { return 0; }
      };
      entry.__bytes = sizeOf(entry);
      try { Object.defineProperty(entry, '__bytes', { value: entry.__bytes, enumerable: false, configurable: true, writable: true }); } catch (e) { /* 忽略 */ }
      this._bytes = (this._bytes || 0) + entry.__bytes;
      const maxBytes = CONFIG.har.maxBytes || 16 * 1024 * 1024;
      while (this.entries.length > 1 &&
             (this.entries.length > CONFIG.har.maxEntries || this._bytes > maxBytes)) {
        const dropped = this.entries.shift();
        this._bytes -= (dropped && dropped.__bytes) || 0;
      }
      if (this._bytes < 0) this._bytes = 0;
      this._harMeta.entries = this.entries;
      if (CONFIG.har.autoInjectOnHar) {
        try {
          const injected = this._tryAutoInject(entry);
          if (injected) log.ok('已从判卷响应中回收正确答案');
        } catch (e) { /* 静默 */ }
      }
    },
    // 只从“响应体”里回收明确标注的正确答案。
    // 请求体里的整数数组是用户自己提交的作答——可能是错的，绝不能当正确答案注入。
    _tryAutoInject(entry) {
      const respText = entry.response && entry.response.content && entry.response.content.text;
      if (!respText) return false;
      let data;
      try { data = JSON.parse(respText); } catch (e) { return false; }
      const found = this._findResponseAnswers(data);
      if (!found || !found.list.length) return false;
      return !!HarAPI._injectAnswers(found.list, true, found.label);
    },
    // 在响应 JSON 中寻找“名字明确是答案”的字段（answer/correctAnswer/…）。
    // 只回得分的判卷响应里没有这类字段，自然找不到——这是预期行为，不做任何猜测。
    _findResponseAnswers(obj, depth = 0) {
      if (depth > 6 || !obj || typeof obj !== 'object') return null;
      if (Array.isArray(obj)) {
        for (const v of obj) {
          const r = this._findResponseAnswers(v, depth + 1);
          if (r) return r;
        }
        return null;
      }
      for (const k of Object.keys(obj)) {
        const v = obj[k];
        if (ANSWERISH_KEY_RE.test(k) && !isNonAnswerKey(k) && isLikelyAnswer(v)) {
          const list = Array.isArray(v) ? v.slice() : [v];
          if (list.length) return { list, label: k };
        }
      }
      for (const k of Object.keys(obj)) {
        const r = this._findResponseAnswers(obj[k], depth + 1);
        if (r) return r;
      }
      return null;
    },
    _findPureIndexArray(obj, depth = 0) {
      if (depth > 6 || !obj || typeof obj !== 'object') return null;
      if (Array.isArray(obj)) {
        if (obj.length > 0 && obj.every(x => Number.isInteger(x) || (Array.isArray(x) && x.every(Number.isInteger)))) {
          return obj;
        }
        for (const v of obj) {
          const r = this._findPureIndexArray(v, depth + 1);
          if (r) return r;
        }
        return null;
      }
      for (const k of Object.keys(obj)) {
        const r = this._findPureIndexArray(obj[k], depth + 1);
        if (r) return r;
      }
      return null;
    },
    _buildEntry({ method, url, headers, body, status, statusText, mimeType, responseText, duration }) {
      const now = new Date().toISOString();
      return {
        startedDateTime: now,
        time: duration || 0,
        request: {
          method: method || 'GET',
          url,
          httpVersion: 'HTTP/1.1',
          headers: headers || [],
          queryString: this._parseQuery(url),
          cookies: [],
          headersSize: -1,
          bodySize: body ? body.length : 0,
          postData: body ? { mimeType: (headers && headers.find && headers.find(h => h.name && h.name.toLowerCase() === 'content-type') || {}).value || 'application/x-www-form-urlencoded', text: body } : undefined
        },
        response: {
          status: status || 0,
          statusText: statusText || '',
          httpVersion: 'HTTP/1.1',
          headers: [],
          cookies: [],
          content: {
            size: responseText ? responseText.length : 0,
            mimeType: mimeType || 'text/plain',
            text: responseText ? responseText.slice(0, CONFIG.har.captureBodyMax) : ''
          },
          redirectURL: '',
          headersSize: -1,
          bodySize: responseText ? responseText.length : 0
        },
        cache: {},
        timings: { send: 0, wait: duration || 0, receive: 0 },
        _resourceType: 'xhr'
      };
    },
    _parseQuery(url) {
      try {
        const u = new URL(url, location.href);
        return [...u.searchParams.entries()].map(([name, value]) => ({ name, value }));
      } catch (e) { return []; }
    },
    _installFetch() {
      if (this._origFetch) return;
      this._origFetch = window.fetch;
      const self = this;
      window.fetch = function (input, init) {
        // 记录本次调用是否由 warpX 自己发起（重放/自定义发送），自己的请求不参与“最后一次提交”判定
        const selfCall = (self._selfDepth || 0) > 0;
        let req;
        try { req = input instanceof Request ? input : new Request(input, init); } catch (e) { return self._origFetch.apply(this, arguments); }
        const start = performance.now();
        const method = req.method || 'GET';
        const url = req.url;
        const body = init && init.body ? String(init.body).slice(0, CONFIG.har.captureBodyMax) : '';
        const headers = [];
        req.headers.forEach((v, k) => headers.push({ name: k, value: v }));
        return self._origFetch.apply(this, arguments).then(async (res) => {
          // NetGuard 拦下的请求返回的是假 200：不要把假响应当成真实流量记进 HAR，
          // 否则 HAR 里会混进一批 body 全是 fakeBody 的“提交”，还可能被当成重放模板。
          if (res && res.__warpXIntercepted) return res;
          try {
            const clone = res.clone();
            const ct = clone.headers.get('content-type') || '';
            let text = '';
            if (/json|text|javascript|xml|x-www-form-urlencoded/i.test(ct)) {
              text = await clone.text();
            }
            const entry = self._buildEntry({
              method, url, headers, body,
              status: res.status, statusText: res.statusText,
              mimeType: ct, responseText: text.slice(0, CONFIG.har.captureBodyMax),
              duration: performance.now() - start
            });
            if (selfCall) entry._warpXSelf = true;
            self._recordEntry(entry);
          } catch (e) { /* 静默 */ }
          return res;
        }).catch((err) => {
          const entry = self._buildEntry({
            method, url, headers, body, status: 0, statusText: 'NETWORK_ERROR',
            mimeType: '', responseText: String(err), duration: performance.now() - start
          });
          if (selfCall) entry._warpXSelf = true;
          self._recordEntry(entry);
          throw err;
        });
      };
    },
    _installXHR() {
      if (this._origXHRSend) return;
      this._origXHROpen = XMLHttpRequest.prototype.open;
      this._origXHRSend = XMLHttpRequest.prototype.send;
      const self = this;
      XMLHttpRequest.prototype.open = function (method, url) {
        this.__warpX_meta = { method, url: String(url), headers: [] };
        return self._origXHROpen.apply(this, arguments);
      };
      XMLHttpRequest.prototype.send = function (body) {
        const meta = this.__warpX_meta || {};
        const start = performance.now();
        if (body) meta.body = String(body).slice(0, CONFIG.har.captureBodyMax);
        this.addEventListener('loadend', () => {
          // 被 NetGuard 拦住后补发的假 loadend 不记 HAR（同 fetch 的处理）
          if (this.__ng_held || this.__ng_pending) return;
          try {
            const text = this.responseType === '' || this.responseType === 'text'
              ? (this.responseText || '') : '';
            self._recordEntry(self._buildEntry({
              method: meta.method, url: meta.url, headers: meta.headers, body: meta.body,
              status: this.status, statusText: this.statusText,
              mimeType: this.getResponseHeader('content-type') || '',
              responseText: text.slice(0, CONFIG.har.captureBodyMax),
              duration: performance.now() - start
            }));
          } catch (e) { /* 静默 */ }
        });
        return self._origXHRSend.apply(this, arguments);
      };
      const origSetHeader = XMLHttpRequest.prototype.setRequestHeader;
      XMLHttpRequest.prototype.setRequestHeader = function (k, v) {
        if (this.__warpX_meta) this.__warpX_meta.headers.push({ name: k, value: v });
        return origSetHeader.apply(this, arguments);
      };
    },
    exportHAR() {
      try { return JSON.parse(JSON.stringify(this._harMeta)); } catch (e) { return { version: '1.2', entries: [] }; }
    },
    lastSubmitEntry() {
      if (this._cachedSubmit !== undefined) return this._cachedSubmit;
      let found = null;
      for (let i = this.entries.length - 1; i >= 0; i--) {
        const e = this.entries[i];
        if (e._warpXSelf) continue; // 跳过 warpX 自己重放/发送的请求，避免覆盖页面原始提交
        const req = e.request || {};
        if (req.method === 'POST' && req.postData && req.postData.text) {
          try {
            const data = JSON.parse(req.postData.text);
            if (this._findPureIndexArray(data)) { found = e; break; }
          } catch (err) { /* 非 JSON，跳过 */ }
        }
      }
      this._cachedSubmit = found;
      return found;
    }
  };

  /* ============ 请求拦截（NetGuard） ============ */
  // 在页面 JS 层接管 fetch / XHR / 表单提交 / sendBeacon：命中规则的请求不发出去，
  // 留在拦截列表里供分析；页面拿到假 200 空响应，不会卡死。
  // 挂在 HAR 钩子外层：被拦的请求不进 HAR；点“放行”才真正发出并由 HAR 记录真实响应。
  // 默认关闭；默认只拦写类请求（POST/PUT/DELETE/PATCH），不影响页面正常加载。
  const NetGuard = {
    enabled: false,
    installed: false,
    mode: 'post',          // post | all | match
    match: '',
    fakeBody: '{}',        // 被拦请求返回给页面的假响应体；站点校验业务码时可改成如 {"code":1}
    // 埋点/心跳/日志类请求默认放行（all 模式除外），避免页面等心跳返回而卡住
    TELEMETRY_HOST_RE: /(?:^|\.)(?:hm\.baidu\.com|tongji\.baidu\.com|google-analytics\.com|analytics\.google\.com|googletagmanager\.com|doubleclick\.net|cnzz\.com|umeng\.com|mmstat\.com|sentry\.io|bugsnag\.com|arms-retcode\.aliyuncs\.com)$/i,
    TELEMETRY_PATH_RE: /\/(heartbeat|heartbeats|ping|pong|track|tracking|beacon|collect|analytics|stat|stats|monitor|report|reports|log|logs|logging|telemetry|metrics|event|events|alive|keepalive)(?:[\/?#]|$)/i,
    held: [],
    MAX_HOLD: 50,
    MAX_HOLD_BYTES: 8 * 1024 * 1024,   // 拦截条目同样按字节封顶，避免大请求体把内存吃光
    _heldBytes: 0,
    _releasing: false,
    _origFetch: null,
    _origXHROpen: null,
    _origXHRSend: null,
    _origFormSubmit: null,
    _origRequestSubmit: null,
    _origBeacon: null,
    _submitHandler: null,
    _lastHoldKey: '',
    _lastHoldTs: 0,
    _seq: 0,
    init() {
      try {
        if (localStorage.getItem('warpx.netguard') === '1') this.enabled = true;
        const m = localStorage.getItem('warpx.netguard.mode');
        if (m === 'post' || m === 'all' || m === 'match') this.mode = m;
        this.match = localStorage.getItem('warpx.netguard.match') || '';
        const fb = localStorage.getItem('warpx.netguard.fake');
        if (fb !== null && fb !== '') this.fakeBody = fb;
      } catch (e) { /* 忽略 */ }
      if (this.enabled) this.install();
    },
    setEnabled(on) {
      this.enabled = !!on;
      try { localStorage.setItem('warpx.netguard', this.enabled ? '1' : '0'); } catch (e) { /* 忽略 */ }
      if (this.enabled) this.install(); else this.uninstall();
      this.syncChip();
      return this.enabled;
    },
    setMode(m) {
      if (m !== 'post' && m !== 'all' && m !== 'match') return this.mode;
      this.mode = m;
      try { localStorage.setItem('warpx.netguard.mode', m); } catch (e) { /* 忽略 */ }
      return this.mode;
    },
    setMatch(s) {
      this.match = String(s || '');
      try { localStorage.setItem('warpx.netguard.match', this.match); } catch (e) { /* 忽略 */ }
      return this.match;
    },
    setFakeBody(s) {
      this.fakeBody = String(s == null ? '' : s) || '{}';
      try { localStorage.setItem('warpx.netguard.fake', this.fakeBody); } catch (e) { /* 忽略 */ }
      return this.fakeBody;
    },
    _matchHit(url, body) {
      const q = this.match.trim();
      // 匹配串为空时“不命中”：否则 match 模式等于全拦，会把页面所有请求都打进拦截列表
      if (!q) return false;
      const hay = String(url || '') + '\n' + String(body || '');
      if (q.length > 2 && q.charAt(0) === '/' && q.charAt(q.length - 1) === '/') {
        try { return new RegExp(q.slice(1, -1), 'i').test(hay); } catch (e) { return false; }
      }
      return hay.toLowerCase().indexOf(q.toLowerCase()) >= 0;
    },
    _isTelemetry(url) {
      try {
        const u = new URL(url, location.href);
        if (this.TELEMETRY_HOST_RE.test(u.hostname)) return true;
        if (this.TELEMETRY_PATH_RE.test(u.pathname)) return true;
      } catch (e) { /* 忽略 */ }
      return false;
    },
    shouldBlock(method, url, body) {
      if (!this.enabled || this._releasing) return false;
      // warpX 自己的重放/自定义发送不拦
      try { if (typeof HARRecorder !== 'undefined' && (HARRecorder._selfDepth || 0) > 0) return false; } catch (e) { /* 忽略 */ }
      const m = String(method || 'GET').toUpperCase();
      if (this.mode === 'post' && ['POST', 'PUT', 'DELETE', 'PATCH'].indexOf(m) < 0) return false;
      // 埋点/心跳/日志默认放行（all 模式是用户显式选择，全拦）
      if (this.mode !== 'all' && this._isTelemetry(url)) return false;
      if (this.mode === 'match' && !this._matchHit(url, body)) return false;
      return true;
    },
    _hold(kind, method, url, headers, body) {
      const key = String(method || '') + '|' + String(url || '') + '|' + String(body || '');
      const now = Date.now();
      // 表单的 submit 事件与原生 submit() 可能先后触发同一请求，400ms 内去重
      if (key === this._lastHoldKey && now - this._lastHoldTs < 400) return null;
      this._lastHoldKey = key; this._lastHoldTs = now;
      const bodyStr = String(body || '').slice(0, CONFIG.har.captureBodyMax);
      const entry = {
        id: 'ng' + (++this._seq), ts: now, kind,
        method: String(method || 'GET').toUpperCase(),
        url: String(url || ''), headers: headers || [],
        body: bodyStr,
        status: 'held', resp: ''
      };
      this.held.push(entry);
      this._heldBytes = (this._heldBytes || 0) + bodyStr.length;
      while (this.held.length > 1 &&
             (this.held.length > this.MAX_HOLD || this._heldBytes > this.MAX_HOLD_BYTES)) {
        const dropped = this.held.shift();
        this._heldBytes -= (dropped && dropped.body ? dropped.body.length : 0);
      }
      if (this._heldBytes < 0) this._heldBytes = 0;
      log.warn('已拦截请求（未发出）：' + entry.method + ' ' + entry.url);
      try {
        if (typeof UI !== 'undefined' && UI.panel) {
          if (UI.showBanner) UI.showBanner('已拦截 ' + entry.method + ' 请求（未发出），在「请求拦截」区分析或放行');
          if (UI.renderNetList) UI.renderNetList();
          this.syncChip();
        }
      } catch (e) { /* 忽略 */ }
      return entry;
    },
    _mask(fn, name) {
      try { if (typeof Stealth !== 'undefined' && Stealth.installed && Stealth.mask) return Stealth.mask(fn, name); } catch (e) { /* 忽略 */ }
      return fn;
    },
    install() {
      if (this.installed) return;
      this.installed = true;
      // 每次开启都是新一段拦截：清掉上一段遗留条目，避免旧记录混进来
      this.held = [];
      this._heldBytes = 0;
      this._lastHoldKey = ''; this._lastHoldTs = 0;
      const self = this;
      // fetch
      this._origFetch = window.fetch;
      window.fetch = this._mask(function (input, init) {
        let method = 'GET', url = '', body = '', headers = [];
        try {
          const req = input instanceof Request ? input : new Request(input, init);
          method = req.method; url = req.url;
          body = init && init.body ? String(init.body) : '';
          req.headers.forEach((v, k) => headers.push({ name: k, value: v }));
        } catch (e) { return self._origFetch.apply(this, arguments); }
        if (self.shouldBlock(method, url, body)) {
          self._hold('fetch', method, url, headers, body);
          const res = new Response(self.fakeBody, { status: 200, statusText: 'OK', headers: { 'Content-Type': 'application/json' } });
          try { Object.defineProperty(res, '__warpXIntercepted', { value: true }); } catch (e) { /* 忽略 */ }
          return Promise.resolve(res);
        }
        return self._origFetch.apply(this, arguments);
      }, 'fetch');
      // XHR
      this._origXHROpen = XMLHttpRequest.prototype.open;
      this._origXHRSend = XMLHttpRequest.prototype.send;
      XMLHttpRequest.prototype.open = this._mask(function (method, url) {
        this.__ng_meta = { method, url: String(url), headers: [] };
        return self._origXHROpen.apply(this, arguments);
      }, 'open');
      XMLHttpRequest.prototype.send = this._mask(function (body) {
        const meta = this.__ng_meta || {};
        const b = body ? String(body) : '';
        if (self.shouldBlock(meta.method, meta.url, b)) {
          self._hold('xhr', meta.method, meta.url, meta.headers, b);
          const xhr = this;
          const url = meta.url || '';
          xhr.__ng_pending = true;
          xhr.__ng_held = true;      // 永久标记：HAR 侧据此跳过这条假响应
          setTimeout(() => {
            if (xhr.__ng_aborted) return;   // 页面已 abort：不再补成功事件
            xhr.__ng_pending = false;
            try {
              // 按 responseType 给出对应类型的 response（json/arraybuffer/blob/document/text）
              const rt = xhr.responseType || '';
              let respVal = self.fakeBody;
              if (rt === 'json') { try { respVal = JSON.parse(self.fakeBody); } catch (e2) { respVal = null; } }
              else if (rt === 'arraybuffer') { try { respVal = new TextEncoder().encode(self.fakeBody).buffer; } catch (e2) { respVal = new ArrayBuffer(0); } }
              else if (rt === 'blob') { try { respVal = new Blob([self.fakeBody], { type: 'application/json' }); } catch (e2) { respVal = null; } }
              else if (rt === 'document') { try { respVal = new DOMParser().parseFromString(self.fakeBody, 'text/html'); } catch (e2) { respVal = null; } }
              const defs = {
                readyState: { value: 4, configurable: true },
                status: { value: 200, configurable: true },
                statusText: { value: 'OK', configurable: true },
                responseURL: { value: url, configurable: true },
                response: { value: respVal, configurable: true }
              };
              // responseText 仅在 ''/text 下可读（与原生一致，其余类型访问会抛错）
              if (rt === '' || rt === 'text') defs.responseText = { value: self.fakeBody, configurable: true };
              Object.defineProperties(xhr, defs);
              xhr.getResponseHeader = (k) => String(k).toLowerCase() === 'content-type' ? 'application/json' : null;
              xhr.getAllResponseHeaders = () => 'content-type: application/json';
            } catch (e) { /* 忽略 */ }
            const fire = (type, target) => {
              try {
                const ev = typeof ProgressEvent !== 'undefined' && type !== 'readystatechange'
                  ? new ProgressEvent(type, { loaded: self.fakeBody.length, total: self.fakeBody.length })
                  : new Event(type);
                (target || xhr).dispatchEvent(ev);
              } catch (e) { /* 忽略 */ }
            };
            fire('readystatechange');
            if (xhr.upload) fire('progress', xhr.upload);
            fire('progress');
            fire('load');
            fire('loadend');
          }, 0);
          return;
        }
        return self._origXHRSend.apply(this, arguments);
      }, 'send');
      const origSetHeader = XMLHttpRequest.prototype.setRequestHeader;
      this._origSetHeader = origSetHeader;
      XMLHttpRequest.prototype.setRequestHeader = this._mask(function (k, v) {
        if (this.__ng_meta) this.__ng_meta.headers.push({ name: k, value: v });
        return origSetHeader.apply(this, arguments);
      }, 'setRequestHeader');
      // abort：被拦请求还没发出，取消时补 abort/loadend，而不是让页面干等
      this._origXHRAbort = XMLHttpRequest.prototype.abort;
      XMLHttpRequest.prototype.abort = this._mask(function () {
        if (this.__ng_pending) {
          this.__ng_pending = false;
          this.__ng_aborted = true;
          const x = this;
          setTimeout(() => {
            try { Object.defineProperty(x, 'readyState', { value: 0, configurable: true }); } catch (e) { /* 忽略 */ }
            const fire = (t) => {
              try { x.dispatchEvent(typeof ProgressEvent !== 'undefined' ? new ProgressEvent(t) : new Event(t)); } catch (e) { /* 忽略 */ }
            };
            fire('abort'); fire('loadend');
          }, 0);
          return;
        }
        return self._origXHRAbort.apply(this, arguments);
      }, 'abort');
      // 表单：原生 submit() / requestSubmit()
      const serialize = (form) => {
        try {
          const fd = new FormData(form);
          const pairs = [];
          fd.forEach((v, k) => pairs.push(encodeURIComponent(k) + '=' + encodeURIComponent(typeof v === 'string' ? v : ((v && v.name) || ''))));
          return pairs.join('&');
        } catch (e) { return ''; }
      };
      this._formInfo = (form) => ({
        method: String(form.method || 'GET').toUpperCase(),
        url: form.action || location.href,
        body: serialize(form)
      });
      this._origFormSubmit = HTMLFormElement.prototype.submit;
      HTMLFormElement.prototype.submit = this._mask(function () {
        const info = self._formInfo(this);
        if (self.shouldBlock(info.method, info.url, info.body)) { self._hold('form', info.method, info.url, [], info.body); return; }
        return self._origFormSubmit.apply(this, arguments);
      }, 'submit');
      if (HTMLFormElement.prototype.requestSubmit) {
        this._origRequestSubmit = HTMLFormElement.prototype.requestSubmit;
        HTMLFormElement.prototype.requestSubmit = this._mask(function () {
          const info = self._formInfo(this);
          if (self.shouldBlock(info.method, info.url, info.body)) { self._hold('form', info.method, info.url, [], info.body); return; }
          return self._origRequestSubmit.apply(this, arguments);
        }, 'requestSubmit');
      }
      // submit 事件（捕获阶段）：覆盖按钮点击 / jQuery 触发的提交
      this._submitHandler = (e) => {
        const form = e.target;
        if (!form || form.tagName !== 'FORM') return;
        const info = self._formInfo(form);
        if (self.shouldBlock(info.method, info.url, info.body)) {
          self._hold('form', info.method, info.url, [], info.body);
          e.preventDefault();
          e.stopImmediatePropagation();
        }
      };
      document.addEventListener('submit', this._submitHandler, true);
      // sendBeacon
      if (navigator.sendBeacon) {
        this._origBeacon = navigator.sendBeacon.bind(navigator);
        navigator.sendBeacon = this._mask(function (url, data) {
          const b = data ? String(data) : '';
          if (self.shouldBlock('POST', url, b)) { self._hold('beacon', 'POST', url, [], b); return true; }
          return self._origBeacon(url, data);
        }, 'sendBeacon');
      }
      log.ok('请求拦截已开启（' + (this.mode === 'post' ? '仅写类请求' : this.mode === 'all' ? '全部请求' : '关键词匹配') + '）');
    },
    uninstall() {
      if (!this.installed) return;
      this.installed = false;
      if (this._origFetch) { window.fetch = this._origFetch; this._origFetch = null; }
      if (this._origXHRSend) {
        XMLHttpRequest.prototype.send = this._origXHRSend;
        XMLHttpRequest.prototype.open = this._origXHROpen;
        if (this._origSetHeader) XMLHttpRequest.prototype.setRequestHeader = this._origSetHeader;
        if (this._origXHRAbort) XMLHttpRequest.prototype.abort = this._origXHRAbort;
        this._origXHRSend = null; this._origXHROpen = null; this._origSetHeader = null; this._origXHRAbort = null;
      }
      if (this._origFormSubmit) { HTMLFormElement.prototype.submit = this._origFormSubmit; this._origFormSubmit = null; }
      if (this._origRequestSubmit) { HTMLFormElement.prototype.requestSubmit = this._origRequestSubmit; this._origRequestSubmit = null; }
      if (this._submitHandler) { document.removeEventListener('submit', this._submitHandler, true); this._submitHandler = null; }
      if (this._origBeacon) { navigator.sendBeacon = this._origBeacon; this._origBeacon = null; }
      log.warn('请求拦截已关闭');
    },
    find(id) { return this.held.find(h => h.id === id) || null; },
    // 放行：真正发出（经过 HAR 钩子，真实响应会被记录），结果写回条目
    async release(id) {
      const e = this.find(id);
      if (!e || e.status !== 'held') return { ok: false, reason: '条目不存在或已处理' };
      this._releasing = true;
      try {
        const headers = {};
        (e.headers || []).forEach(h => { if (h && h.name) headers[h.name] = h.value; });
        const hasBody = ['GET', 'HEAD'].indexOf(e.method) < 0;
        // same-origin：同源才带 cookie；跨域放行不再自动携带凭证，避免把拦到的会话凭据再发往第三方
        const res = await window.fetch(e.url, { method: e.method, headers, body: hasBody ? e.body : undefined, credentials: 'same-origin' });
        const text = await res.text();
        e.status = 'released';
        e.resp = String(text || '').slice(0, CONFIG.har.captureBodyMax);
        e.respStatus = res.status;
        log.ok('已放行：' + e.method + ' ' + e.url + ' → HTTP ' + res.status);
        return { ok: true, status: res.status, text: e.resp };
      } catch (err) {
        e.status = 'released';
        e.resp = '放行失败：' + String(err && err.message || err);
        return { ok: false, reason: String(err && err.message || err) };
      } finally {
        this._releasing = false;
        try { if (typeof UI !== 'undefined' && UI.renderNetList) UI.renderNetList(); } catch (e2) { /* 忽略 */ }
      }
    },
    drop(id) {
      const e = this.find(id);
      if (!e || e.status !== 'held') return false;
      e.status = 'dropped';
      return true;
    },
    clearHeld() { this.held = []; this._heldBytes = 0; },
    // 分析：请求体按 JSON / 表单键值展开，标注名字像答案的字段
    analyze(id) {
      const e = this.find(id);
      if (!e) return '条目不存在';
      const L = [];
      L.push(e.method + ' ' + e.url);
      L.push('来源：' + e.kind + ' · 状态：' + (e.status === 'held' ? '已拦截（未发出）' : e.status === 'released' ? '已放行' : '已丢弃') +
        ' · ' + new Date(e.ts).toLocaleTimeString());
      let query = [];
      try { query = [...new URL(e.url, location.href).searchParams.entries()]; } catch (err) { /* 忽略 */ }
      if (query.length) {
        L.push('', '查询参数：');
        query.forEach(([k, v]) => L.push('  ' + k + ' = ' + v));
      }
      if (e.headers && e.headers.length) {
        L.push('', '请求头：');
        e.headers.forEach(h => L.push('  ' + h.name + ': ' + h.value));
      }
      const answerish = [];
      const showKV = (k, v) => {
        const vs = typeof v === 'object' ? JSON.stringify(v) : String(v);
        L.push('  ' + k + ' = ' + (vs.length > 300 ? vs.slice(0, 300) + '…' : vs));
        if (ANSWERISH_KEY_RE.test(k) && !isNonAnswerKey(k)) answerish.push(k);
      };
      if (e.body) {
        L.push('', '请求体：');
        let parsed = null;
        try { parsed = JSON.parse(e.body); } catch (err) { parsed = null; }
        if (parsed && typeof parsed === 'object') {
          L.push('  [JSON]');
          const walk = (obj, prefix) => {
            Object.keys(obj).forEach(k => {
              const v = obj[k];
              if (v && typeof v === 'object' && !Array.isArray(v)) walk(v, prefix + k + '.');
              else showKV(prefix + k, v);
            });
          };
          walk(parsed, '');
        } else if (/^[^=&\s]+=[\s\S]*$/.test(e.body) || e.body.indexOf('&') >= 0) {
          L.push('  [表单]');
          try {
            [...new URLSearchParams(e.body).entries()].forEach(([k, v]) => showKV(k, v));
          } catch (err) { L.push('  ' + e.body.slice(0, 500)); }
        } else {
          L.push('  ' + e.body.slice(0, 500));
        }
      } else L.push('', '（无请求体）');
      if (answerish.length) L.push('', '名字像答案的字段：' + answerish.join('、') + '（仅是提交内容，不代表正确答案）');
      if (e.status === 'released') {
        L.push('', '放行响应' + (e.respStatus ? '（HTTP ' + e.respStatus + '）' : '') + '：');
        L.push(e.resp ? e.resp.slice(0, 1500) : '（空）');
      }
      return L.join('\n');
    },
    syncChip(root) {
      const p = root || (typeof UI !== 'undefined' && UI.panel);
      if (!p) return;
      const b = p.querySelector('[data-act="netGuardToggle"]');
      if (b) {
        b.textContent = '请求拦截 ' + (this.enabled ? '开' : '关');
        b.classList.toggle('wx-off', !this.enabled);
        b.title = this.enabled
          ? '命中规则的请求不发出去，留在此处分析（当前：开）'
          : '关闭中：请求正常发出（当前：关）';
      }
      const c = p.querySelector('[data-ng-count]');
      if (c) {
        const n = this.held.filter(h => h.status === 'held').length;
        c.textContent = this.enabled ? ('已开启 · 扣留 ' + n + ' 个请求') : '未开启';
      }
    }
  };

  /* ============ HAR 分析 ============ */
  const HARAnalyzer = {
    // 归一化使用者填写的线索；全空则返回 null（不启用线索）
    normalizeHints(h) {
      if (!h) return null;
      const out = {};
      const name = String(h.name || '').trim();
      const ref = String(h.ref || '').trim();
      const scoreRaw = String(h.score == null ? '' : h.score).trim();
      const countRaw = String(h.count == null ? '' : h.count).trim();
      if (name) out.name = name;
      if (ref) out.ref = ref;
      if (scoreRaw) { const n = Number(scoreRaw); out.score = isFinite(n) ? n : scoreRaw; }
      if (countRaw) { const n = parseInt(countRaw, 10); if (isFinite(n) && n > 0) out.count = n; }
      out.strict = !!h.strict;
      return (out.name || out.ref || out.score !== undefined || out.count) ? out : null;
    },
    // 结构化查找得分字段：只认名字像分数的键，避免把时间戳/id 误当得分
    _hasScoreValue(obj, want, depth = 0) {
      if (depth > 7 || !obj || typeof obj !== 'object') return false;
      if (Array.isArray(obj)) return obj.some(v => this._hasScoreValue(v, want, depth + 1));
      const SCORE_KEY_RE = /score|grade|mark|point|成绩|得分|分数/i;
      for (const k of Object.keys(obj)) {
        const v = obj[k];
        if (SCORE_KEY_RE.test(k) && typeof v === 'number' && isFinite(v) && Math.abs(v - Number(want)) < 0.51) return true;
        if (v && typeof v === 'object' && this._hasScoreValue(v, want, depth + 1)) return true;
      }
      return false;
    },
    // 对单条 HAR 记录做线索匹配打分
    _scoreEntry(entry, hints) {
      if (!hints) return { score: 0, hits: [] };
      const req = entry.request || {};
      const respText = (entry.response && entry.response.content && entry.response.content.text) || '';
      const reqText = (req.postData && req.postData.text) || '';
      const url = req.url || '';
      const hay = (url + '\n' + reqText + '\n' + respText).toLowerCase();
      let score = 0;
      const hits = [];
      if (hints.name && hay.indexOf(String(hints.name).toLowerCase()) >= 0) { score += 8; hits.push('姓名'); }
      if (hints.ref && hay.indexOf(String(hints.ref).toLowerCase()) >= 0) { score += 5; hits.push('参考标识'); }
      if (hints.score !== undefined) {
        let hit = false;
        try { hit = this._hasScoreValue(JSON.parse(respText), hints.score); } catch (e) { hit = false; }
        if (!hit) {
          try { hit = this._hasScoreValue(JSON.parse(reqText), hints.score); } catch (e) { hit = false; }
        }
        if (!hit) { const n = Number(hints.score); if (isFinite(n)) hit = new RegExp('["\':,\\s{\\[]' + n + '(?:\\.0+)?(?=[\\s,}\\]"]|$)').test(hay); }
        if (hit) { score += 6; hits.push('得分'); }
      }
      if (hints.count) {
        const n = Number(hints.count);
        if (new RegExp('["\':,\\s{\\[]' + n + '(?:\\.0+)?(?=[\\s,}\\]"]|$)').test(hay)) { score += 2; hits.push('题数'); }
      }
      return { score, hits };
    },
    analyze(entries, hints) {
      if (!entries || !entries.length) return { candidates: [], errors: [], hintUsed: 0, hintMatched: 0 };
      const H = this.normalizeHints(hints);
      const candidates = [];
      let matchedEntries = 0;
      for (const e of entries) {
        const hm = this._scoreEntry(e, H);
        if (hm.score > 0) matchedEntries++;
        // 严格模式：一条线索都没命中的记录直接跳过，不参与候选
        if (H && H.strict && hm.score === 0) continue;
        const respText = e.response && e.response.content && e.response.content.text;
        const url = (e.request && e.request.url) || '';
        if (respText) {
          const mime = e.response.content.mimeType || '';
          if (/json|text/i.test(mime) || respText.trim().startsWith('{') || respText.trim().startsWith('[')) {
            let data;
            try { data = JSON.parse(respText); } catch (err) { data = null; }
            if (data) candidates.push(...this._scan(data, url, 'response', hm));
          }
        }
        const reqText = e.request && e.request.postData && e.request.postData.text;
        if (reqText) {
          const mime = e.request.postData.mimeType || '';
          if (/json/i.test(mime) || reqText.trim().startsWith('{') || reqText.trim().startsWith('[')) {
            let data;
            try { data = JSON.parse(reqText); } catch (err) { data = null; }
            if (data) candidates.push(...this._scan(data, url, 'request', hm));
          }
        }
      }
      candidates.sort((a, b) => {
        // 命中使用者线索的优先（线索越多越可信）
        if ((b._hintScore || 0) !== (a._hintScore || 0)) return (b._hintScore || 0) - (a._hintScore || 0);
        // 响应来源优先：请求体里的整数数组是用户自己的作答，不是正确答案，排最后
        const aResp = a.source === 'response' ? 1 : 0;
        const bResp = b.source === 'response' ? 1 : 0;
        if (aResp !== bResp) return bResp - aResp;
        // 题目数量与线索吻合的优先
        if (a._countHit !== b._countHit) return a._countHit ? -1 : 1;
        if (a._pureIndex !== b._pureIndex) return a._pureIndex ? -1 : 1;
        if (a.isStrict !== b.isStrict) return b.isStrict - a.isStrict;
        if (a.answerRate !== b.answerRate) return b.answerRate - a.answerRate;
        return b.hitRate - a.hitRate;
      });
      return { candidates, errors: [], hintUsed: !!H, hintMatched: matchedEntries };
    },
    _scan(root, url, source, hm) {
      const results = [];
      const seen = new WeakSet();
      const hintScore = (hm && hm.score) || 0;
      const hintHits = (hm && hm.hits) || [];
      const walk = (node, path, depth) => {
        if (!node || typeof node !== 'object' || depth > CONFIG.limits.maxDepth) return;
        if (seen.has(node)) return;
        seen.add(node);
        if (Array.isArray(node)) {
          if (node.length > 0 && node.every(x => Number.isInteger(x) || (Array.isArray(x) && x.every(Number.isInteger)))) {
            // 纯整数数组：请求体里的是“用户提交的作答”（对错未知），响应里的才可能是答案。
            // 两者都不构成“带题干+答案的题库”，只能作为线索，不能直接当正确答案填答。
            results.push({
              url, path, data: node, source, isStrict: true, hitRate: 1, answerRate: 1, fields: null,
              _pureIndex: true, _userSubmission: source === 'request',
              _hintScore: hintScore, _hintHits: hintHits, _countHit: false
            });
          }
          const s = scoreArray(node);
          if (s) {
            const cn = CONFIG.har.hints && CONFIG.har.hints.count ? Number(CONFIG.har.hints.count) : null;
            results.push({
              url, path, data: node, source, ...s, _pureIndex: false,
              _hintScore: hintScore, _hintHits: hintHits,
              _countHit: !!(cn && node.length === cn)
            });
          }
          for (let i = 0; i < Math.min(node.length, 5); i++) walk(node[i], path + '[' + i + ']', depth + 1);
          return;
        }
        for (const k of Object.keys(node)) {
          try { walk(node[k], path + '.' + k, depth + 1); } catch (err) { /* 忽略 */ }
        }
      };
      walk(root, '$', 0);
      return results;
    }
  };

  /* ============ 题库总探测 ============ */
  const BankDetector = {
    lastNotice: null,
    // 答案覆盖率门槛：样本里几乎都没有答案的数组是“只有题干+选项的题目数据”，
    // 不是可用题库——服务端判卷站不下发答案，不能拿它冒充题库去填答
    _usable(s) { return !!s && s.answerRate >= 0.3; },
    _noteNoAnswer(label) {
      this.lastNotice = '检测到题目数据（' + label + '），但其中没有答案字段：' +
        '该站由服务端判卷，题目接口不下发正确答案。已拒绝把它当作题库，请通过“分析 HAR”寻找判卷/解析类响应，或手动导入题库。';
    },
    detect(hints) {
      this.lastNotice = null;
      this.lastPick = null;
      const H = (typeof HARAnalyzer !== 'undefined') ? HARAnalyzer.normalizeHints(hints) : null;
      if (H) return this._detectWithHints(H);
      if (CONFIG.bank.path) {
        const v = getByPath(window, CONFIG.bank.path);
        if (Array.isArray(v) && v.length > 0) {
          const s = scoreArray(v);
          if (this._usable(s)) return { bank: v, fields: s.fields, sourceLabel: `path:${CONFIG.bank.path}` };
          if (s) this._noteNoAnswer('path:' + CONFIG.bank.path);
        }
      }
      for (const [name, get] of KNOWN_GETTERS) {
        let v;
        try { v = get(); } catch (e) { continue; }
        if (!Array.isArray(v) || v.length === 0) continue;
        const s = scoreArray(v);
        if (!this._usable(s)) { if (s) this._noteNoAnswer(name); continue; }
        return { bank: v, fields: s.fields, sourceLabel: name };
      }
      const candidates = detectBanks();
      for (const c of candidates) {
        if (!this._usable(c)) { this._noteNoAnswer(c.path); continue; }
        const r = runOnBank(c.data, c.fields, false);
        if (r && r.errors.length === 0 && r.rows.length > 0) {
          return { bank: c.data, fields: c.fields, sourceLabel: c.path };
        }
      }
      return null;
    },
    // 带线索的题库识别：收集所有可用候选题库，按线索打分后取最优
    // 线索在此处的作用是“选对题库”，不会改变题库内容
    _detectWithHints(H) {
      const list = [];
      const push = (bank, s, label) => {
        if (!Array.isArray(bank) || !bank.length) return;
        list.push({ bank, fields: s.fields, sourceLabel: label, len: bank.length });
      };
      if (CONFIG.bank.path) {
        const v = getByPath(window, CONFIG.bank.path);
        if (Array.isArray(v) && v.length) {
          const s = scoreArray(v);
          if (this._usable(s)) push(v, s, 'path:' + CONFIG.bank.path);
          else if (s) this._noteNoAnswer('path:' + CONFIG.bank.path);
        }
      }
      for (const [name, get] of KNOWN_GETTERS) {
        let v;
        try { v = get(); } catch (e) { continue; }
        if (!Array.isArray(v) || !v.length) continue;
        const s = scoreArray(v);
        if (this._usable(s)) push(v, s, name);
        else if (s) this._noteNoAnswer(name);
      }
      const cands = detectBanks();
      let tried = 0;
      for (const c of cands) {
        if (!this._usable(c)) { if (!list.length) this._noteNoAnswer(c.path); continue; }
        if (tried >= 60) break;
        tried++;
        const r = runOnBank(c.data, c.fields, false);
        if (r && r.errors.length === 0 && r.rows.length) push(c.data, c.fields, c.path);
      }
      if (!list.length) return null;

      const near = (n) => Math.max(2, Math.ceil(n * 0.1));
      for (const it of list) {
        let sc = 0;
        const reasons = [];
        if (H.count) {
          const d = Math.abs(it.len - H.count);
          if (d === 0) { sc += 10; reasons.push('题数精确匹配 ' + H.count); }
          else if (d <= near(H.count)) { sc += 4; reasons.push('题数接近（' + it.len + ' 题）'); }
          else sc -= 3;
        }
        if (H.name || H.ref) {
          let text = '';
          try { text = JSON.stringify(it.bank.slice(0, 20)); } catch (e) { text = ''; }
          const need = [H.name, H.ref].filter(Boolean);
          const hit = need.filter(x => text.indexOf(String(x)) >= 0);
          if (hit.length) { sc += 3; reasons.push('数据含' + hit.join('/')); }
        }
        it.score = sc;
        it.reasons = reasons;
      }
      list.sort((a, b) => b.score - a.score);
      const best = list[0];
      this.lastPick = {
        sourceLabel: best.sourceLabel, reasons: best.reasons,
        count: best.len, expected: H.count || null, total: list.length
      };
      return { bank: best.bank, fields: best.fields, sourceLabel: best.sourceLabel };
    },
    validate(bank, fields) { return runOnBank(bank, fields, false); }
  };

  /* ============ DOM 探针 ============ */
  const DomProbe = {
    bySelectors(sel) { for (const s of sel) { if (!s) continue; try { const el = document.querySelector(s); if (el) return el; } catch (e) { /* 忽略 */ } } return null; },
    byButtonText(kw) {
      const all = document.querySelectorAll('button,input[type=submit],input[type=button],a,[role=button]');
      for (const b of all) {
        if (!isClickable(b) || !isVisible(b)) continue;
        const text = ((b.textContent || '') + ' ' + (b.value || '') + ' ' + (b.getAttribute('title') || '') + ' ' + (b.getAttribute('aria-label') || '')).toLowerCase();
        if (kw.some(k => text.includes(k.toLowerCase()))) return b;
      }
      return null;
    },
    byTextInput(kw) {
      // 只在“名字/占位符”上匹配，且优先返回已经有值的输入框，
      // 避免把别题的空输入框（或 class 属性里的单词）误认成身份框
      const all = document.querySelectorAll('input[type=text],input:not([type]),textarea');
      const hits = [];
      for (const i of all) {
        if (!isVisible(i)) continue;
        if (i.disabled || i.readOnly) continue;
        const hay = [i.name || '', i.id || '', i.placeholder || '', i.getAttribute('aria-label') || ''].join(' ').toLowerCase();
        if (kw.some(k => hay.includes(k.toLowerCase()))) hits.push(i);
      }
      if (!hits.length) return null;
      const filled = hits.filter(i => String(i.value || '').trim());
      return filled[0] || hits[0];
    },
    byQuestionNamePattern(expected) {
      const all = document.querySelectorAll(CONFIG.dom.inputSelectors.join(','));
      const byName = new Map();
      for (const inp of all) {
        if (!isVisible(inp)) continue;
        const name = inp.name || '';
        if (!name) continue;
        if (!byName.has(name)) byName.set(name, []);
        byName.get(name).push(inp);
      }
      const groups = [];
      for (const [name, inputs] of byName) {
        if (inputs.length < 2 || inputs.length > 12) continue;
        const m = name.match(/^(.+?)(\d+)$/);
        if (!m) continue;
        groups.push({ name, prefix: m[1], num: parseInt(m[2], 10), inputs });
      }
      if (groups.length < 2) return null;
      const byPrefix = new Map();
      for (const g of groups) {
        if (!byPrefix.has(g.prefix)) byPrefix.set(g.prefix, []);
        byPrefix.get(g.prefix).push(g);
      }
      let best = null;
      for (const arr of byPrefix.values()) if (!best || arr.length > best.length) best = arr;
      if (!best || best.length < 2) return null;
      best.sort((a, b) => a.num - b.num);
      const result = best.map(g => {
        // 补上题目容器：后续按题干对位、DOM 线索回退都依赖它
        let container = null;
        try {
          container = (g.inputs[0] && g.inputs[0].closest &&
            g.inputs[0].closest('fieldset,[data-question],.question,.quiz-item,.problem,[class*="question-"]')) || null;
        } catch (e) { container = null; }
        return { mode: 'input', container, elements: g.inputs };
      });
      const tol = Math.max(2, Math.ceil(expected * (CONFIG.dom.countTolerance || 0.2)));
      if (expected && Math.abs(result.length - expected) > tol) return null;
      return result;
    },
    byQuestionContainer(expected) {
      const sel = ['fieldset','[data-question]','.q','.question','.quiz-item','.problem','[class*="question-"]','[class*="problem-"]'].join(',');
      const containers = document.querySelectorAll(sel);
      const groups = [];
      for (const c of containers) {
        if (!isVisible(c)) continue;
        // 选择题：优先 radio/checkbox，其次可点击选项
        const inputs = c.querySelectorAll(CONFIG.dom.inputSelectors.join(','));
        if (inputs.length >= 2 && inputs.length <= 12) { groups.push({ mode: 'input', container: c, elements: [...inputs] }); continue; }
        const clickable = c.querySelectorAll(CONFIG.dom.optionSelectors.join(','));
        if (clickable.length >= 2 && clickable.length <= 12) { groups.push({ mode: 'click', container: c, elements: [...clickable] }); continue; }
        // 填空/多空/下拉/问答：文本框、select、textarea
        const texts = c.querySelectorAll('input[type=text],input:not([type]),textarea,select');
        if (texts.length >= 1 && texts.length <= 12) {
          const visibleTexts = [...texts].filter(e => isVisible(e));
          if (visibleTexts.length) groups.push({ mode: 'mixed', container: c, elements: visibleTexts });
        }
      }
      if (groups.length < 2) return null;
      const tol = Math.max(2, Math.ceil(expected * (CONFIG.dom.countTolerance || 0.2)));
      if (expected && Math.abs(groups.length - expected) > tol) return null;
      return groups;
    },
    byClickableFallback() {
      const all = document.querySelectorAll(CONFIG.dom.optionSelectors.join(','));
      if (all.length < 4) return null;
      const parents = new Map();
      for (const o of all) {
        let p = o.parentElement;
        if (!p) continue;
        if (!parents.has(p)) parents.set(p, []);
        parents.get(p).push(o);
      }
      const groups = [];
      for (const [p, elements] of parents) {
        if (elements.length >= 2 && elements.length <= 12 && isVisible(p)) groups.push({ mode: 'click', elements });
      }
      if (groups.length < 2) return null;
      return groups;
    },
    byKeyword(idKw, clsKw) {
      const all = document.querySelectorAll('[id],[class]');
      let best = null, bestScore = 0;
      for (const el of all) {
        if (el.children.length === 0) continue;
        if (!isVisible(el)) continue;
        const id = (el.id || '').toLowerCase();
        const cls = String(el.className || '').toLowerCase();
        let score = 0;
        for (const k of idKw) if (id.includes(k.toLowerCase())) score += 2;
        for (const k of clsKw) if (cls.includes(k.toLowerCase())) score += 1;
        if (score > bestScore) { best = el; bestScore = score; }
      }
      return best;
    },
    resolveQuestionGroups() {
      const d = CONFIG.dom;
      const expected = (store().rows || []).length;
      if (d.questionInput) {
        const root = d.questionInputRoot ? (document.querySelector(d.questionInputRoot) || document) : document;
        const groups = [];
        for (let i = 0; i < expected; i++) {
          const sel = d.questionInput.replace(/\{i\}/g, i);
          try { groups.push({ mode: 'input', elements: [...root.querySelectorAll(sel)] }); }
          catch (e) { groups.push({ mode: 'input', elements: [] }); }
        }
        return groups;
      }
      if (d.questionGroup) {
        const containers = document.querySelectorAll(d.questionGroup);
        const groups = [];
        for (let i = 0; i < expected; i++) {
          if (containers[i]) {
            const inputs = containers[i].querySelectorAll(d.inputSelectors.join(','));
            if (inputs.length) { groups.push({ mode: 'input', elements: [...inputs] }); continue; }
            const clickable = containers[i].querySelectorAll(d.optionSelectors.join(','));
            groups.push({ mode: 'click', elements: [...clickable] });
          } else groups.push({ mode: 'input', elements: [] });
        }
        return groups;
      }
      return this.byQuestionNamePattern(expected)
        || this.byQuestionContainer(expected)
        || this.byClickableFallback()
        || this.bySingleQuestion()
        || null;
    },
    // 单题渲染页（一次只出一题，点“下一题”切换，如优答题）：整页只有一组可作答元素
    bySingleQuestion() {
      try {
        const inputs = [...document.querySelectorAll(CONFIG.dom.inputSelectors.join(','))].filter(isVisible);
        if (inputs.length >= 2 && inputs.length <= 12) {
          return [{ mode: 'input', container: this._stemContainer(inputs), elements: inputs }];
        }
        const texts = [...document.querySelectorAll('input[type=text],input:not([type]),textarea,select')]
          .filter(isVisible)
          .filter(e => !/name|class|student|user|pwd|pass|account|mobile|phone/i.test(String(e.name || '') + String(e.id || '')));
        if (texts.length >= 1 && texts.length <= 12) {
          return [{ mode: 'mixed', container: this._stemContainer(texts), elements: texts }];
        }
      } catch (e) { /* 忽略 */ }
      return null;
    },
    // 单题页的题目容器：要同时包住题干与作答元素，题干对位才有的比
    _stemContainer(els) {
      try {
        let c = els[0];
        while (c && !els.every(e => c.contains(e))) c = c.parentElement;
        // 优先找明确的题干元素，再向上找到同时包含作答元素的祖先
        const stemEl = document.querySelector('#timu .tmnr,.tmnr,#timu,[class*="stem"],.question-stem,.q-stem');
        if (stemEl) {
          let p = stemEl;
          while (p && (!c || !p.contains(c))) p = p.parentElement;
          if (p && p !== document.body) return p;
        }
        // 通用兜底：从公共祖先向上走，直到文本明显多于选项区域（说明带上了题干）
        if (!c) return null;
        const base = String(c.innerText || c.textContent || '').length;
        let p = c;
        for (let i = 0; i < 5 && p.parentElement && p.parentElement !== document.body; i++) {
          p = p.parentElement;
          if (String(p.innerText || p.textContent || '').length > base + 10) return p;
        }
        return p || c;
      } catch (e) { return null; }
    },
    resolveTargets() {
      const t = {};
      const d = CONFIG.dom;
      t.identityPanel = d.identityPanel ? this.bySelectors([d.identityPanel])
        : this.bySelectors(['#identityPanel','.identity-panel','[id*="identity"]','[class*="identity"]']);
      t.className = d.className ? this.bySelectors([d.className])
        : (this.bySelectors(['#className','input[name="className"]']) || this.byTextInput(['classname','class','班级']));
      t.studentName = d.studentName ? this.bySelectors([d.studentName])
        : (this.bySelectors(['#studentName','input[name="studentName"]']) || this.byTextInput(['studentname','student','姓名']));
      t.startBtn = d.startBtn ? this.bySelectors([d.startBtn])
        : (this.bySelectors(['#startBtn','.start-btn','.startBtn']) || this.byButtonText(['开始','开始答题','进入答题','start']));
      t.nextBtn = d.nextBtn ? this.bySelectors([d.nextBtn]) : this.byButtonText(CONFIG.hotkey.nextKeywords);
      t.submitBtn = d.submitBtn ? this.bySelectors([d.submitBtn])
        : (this.bySelectors(['#submitBtn','.submit-btn','.submitBtn']) || this.byButtonText(['提交','交卷','查看成绩','submit']));
      t.resultPanel = d.resultPanel ? this.bySelectors([d.resultPanel])
        : this.bySelectors(['#resultPanel','#result','.result-panel','.result','[id*="resultPanel"]','[class*="result-panel"]']);
      t.wrongList = d.wrongList ? this.bySelectors([d.wrongList])
        : this.byKeyword(['wrong','error','mistake','result-list'], ['wrong-list','error-list','mistake-list','result-list']);
      t.scoreMarker = this.bySelectors(['.score-num','#scoreNum','.score-value','.score','.comment']);
      t.questionGroups = this.resolveQuestionGroups();
      return t;
    }
  };

  /* ============ 焦点保持 + 光标模拟 ============ */
  // 只做两件真事，不伪装页面状态：
  //   1) 记住页面里最后用过的输入框，面板操作完把焦点/光标还回去，页面不会因为点面板而丢焦点；
  //   2) 点击和输入时把“指针移动 → 按下 → 抬起 → click / keydown → input → keyup”整条事件链补齐，
  //      受控组件（React/Vue）才认得出这是用户操作，同时也让页面的鼠标轨迹看起来是连续移动过去的。
  const Focus = {
    lastField: null,
    lastSel: null,
    recent: [],
    installed: false,
    _panel: null,
    install() {
      if (this.installed) return;
      this.installed = true;
      this._onIn = (e) => {
        const t = e.target;
        if (!t) return;
        if (this._panel && this._panel.contains(t)) return;
        const tag = (t.tagName || '').toLowerCase();
        const editable = tag === 'input' || tag === 'textarea' || tag === 'select' || t.isContentEditable;
        if (!editable) { this.lastField = null; this.lastSel = null; return; }
        this.lastField = t;
        this.lastSel = null;
        this.recent = [t].concat(this.recent.filter(x => x !== t)).slice(0, 4);
      };
      this._onOut = (e) => {
        const t = e.target;
        if (!t || t !== this.lastField) return;
        try {
          if (typeof t.selectionStart === 'number') this.lastSel = [t.selectionStart, t.selectionEnd];
        } catch (err) { /* 部分输入类型不支持，忽略 */ }
      };
      document.addEventListener('focusin', this._onIn, true);
      document.addEventListener('focusout', this._onOut, true);
    },
    uninstall() {
      if (this._onIn) { document.removeEventListener('focusin', this._onIn, true); this._onIn = null; }
      if (this._onOut) { document.removeEventListener('focusout', this._onOut, true); this._onOut = null; }
      this.installed = false;
      this._panel = null;
      this.lastField = null;
      this.lastSel = null;
      this.recent = [];
    },
    // 面板建好后调用：点按钮/空白处不再把焦点从页面带走；报告区和题库表仍可选中复制
    watchPanel(panel) {
      this._panel = panel;
      Focus.install();
      if (!panel || panel.__wxFocusGuard) return;
      panel.__wxFocusGuard = true;
      panel.addEventListener('pointerdown', (e) => {
        const t = e.target;
        if (!t || !t.closest) return;
        if (t.closest('input,textarea,select,[contenteditable="true"]')) return;
        if (t.closest('.wx-report,.wx-table,.wx-table-wrap')) return;
        e.preventDefault();
      }, true);
    },
    // 把焦点与光标位置还给页面（面板里的输入框先释放）
    claim() {
      const act = document.activeElement;
      if (act && this._panel && this._panel.contains(act)) {
        try { act.blur(); } catch (e) { /* 忽略 */ }
      }
      // 优先最近用过且当前可见的字段（身份框这类填完就隐藏的跳过）
      const usable = (t) => {
        if (!t || !t.isConnected || t.disabled) return false;
        if (t.closest && t.closest('[hidden],[aria-hidden="true"]')) return false;
        try {
          const cs = getComputedStyle(t);
          if (cs.display === 'none' || cs.visibility === 'hidden') return false;
        } catch (e) { /* 忽略 */ }
        return true;
      };
      const list = [this.lastField].concat(this.recent).filter(Boolean);
      for (const t of list) {
        if (!usable(t)) continue;
        try {
          t.focus({ preventScroll: true });
          if (this.lastSel && t === this.lastField && typeof t.setSelectionRange === 'function') {
            t.setSelectionRange(this.lastSel[0], this.lastSel[1]);
          } else if (typeof t.selectionStart === 'number') {
            const n = String(t.value || '').length;
            t.setSelectionRange(n, n);
          }
        } catch (e) { /* 忽略 */ }
        return t;
      }
      return null;
    },
    // 只读快照：页面现在到底有没有焦点（用未被覆写的原始 hasFocus，保证调试读数真实）
    state() {
      const t = this.lastField;
      const act = document.activeElement;
      return {
        hasFocus: FocusGuard.rawHasFocus(),
        activeElement: act ? ((act.id ? '#' + act.id : '') || act.tagName.toLowerCase()) : null,
        inPanel: !!(this._panel && act && this._panel.contains(act)),
        lastField: t ? (t.id ? '#' + t.id : (t.name ? '[name=' + t.name + ']' : t.tagName.toLowerCase())) : null
      };
    }
  };

  /* ============ 反检测（自动化痕迹抹除） ============ */
  // 页面脚本识别自动化插件的常见手段与对策：
  //   1) event.isTrusted === false 识别合成事件 → 覆写 Event.prototype.isTrusted 恒为 true；
  //   2) navigator.webdriver === true 识别自动化环境 → 覆写为 false；
  //   3) fn.toString() / Function.prototype.toString.call(fn) 检查覆写函数源码 →
  //      接管 Function.prototype.toString，对登记过的函数返回原生代码样式；
  //   4) FocusGuard 的 hasFocus / hidden / visibilityState 覆写一并登记，两条开关互不依赖。
  // 已知边界：Error().stack 里的扩展 URL、面板 DOM、data-warpx-* 属性仍是可见痕迹；
  //   浏览器层面的后台节流与 CDP 检测不在 JS 覆写能力范围内。
  const Stealth = {
    enabled: false,
    installed: false,
    _orig: null,
    _masked: new WeakSet(),
    _names: new WeakMap(),
    // 登记一个覆写函数：toString 检查时返回 "function name() { [native code] }"
    mask(fn, name) {
      try {
        if (typeof fn !== 'function') return fn;
        this._masked.add(fn);
        this._names.set(fn, name || fn.name || '');
      } catch (e) { /* 忽略 */ }
      return fn;
    },
    init() {
      let on = !(CONFIG.stealth && CONFIG.stealth.enabled === false);
      try {
        const v = localStorage.getItem('warpx.stealth');
        if (v === '0') on = false;
        else if (v === '1') on = true;
      } catch (e) { /* 忽略 */ }
      this.enabled = on;
      if (on) this.install();
      this.syncChip();
    },
    setEnabled(on) {
      this.enabled = !!on;
      try { localStorage.setItem('warpx.stealth', this.enabled ? '1' : '0'); } catch (e) { /* 忽略 */ }
      if (this.enabled) this.install(); else this.uninstall();
      this.syncChip();
      return this.enabled;
    },
    syncChip(root) {
      const p = root || (typeof UI !== 'undefined' && UI.panel);
      if (!p) return;
      const b = p.querySelector('[data-act="stealthToggle"]');
      if (!b) return;
      b.textContent = '反检测 ' + (this.enabled ? '开' : '关');
      b.classList.toggle('wx-off', !this.enabled);
      b.title = this.enabled
        ? '已抹除 isTrusted/webdriver/toString 等自动化痕迹（当前：开）'
        : '已还原原始 API，合成事件可被页面识别（当前：关）';
    },
    state() {
      let trusted = null, webdriver = null;
      try { trusted = new Event('x').isTrusted; } catch (e) { /* 忽略 */ }
      try { webdriver = navigator.webdriver; } catch (e) { /* 忽略 */ }
      return { enabled: this.enabled, installed: this.installed, isTrusted: trusted, webdriver: webdriver };
    },
    install() {
      if (this.installed) return;
      this.installed = true;
      const orig = this._orig = {};
      const self = this;
      // 1) Function.prototype.toString：登记过的函数返回原生样式，其余走原实现
      try {
        orig.toString = Function.prototype.toString;
        const fakeToString = function toString() {
          if (self._masked.has(this)) {
            return 'function ' + (self._names.get(this) || this.name || '') + '() { [native code] }';
          }
          return orig.toString.call(this);
        };
        this.mask(fakeToString, 'toString');
        Function.prototype.toString = fakeToString;
      } catch (e) { /* 忽略 */ }
      // 2) Event.prototype.isTrusted → true（合成事件与真实事件一样可信）
      try {
        const d = Object.getOwnPropertyDescriptor(Event.prototype, 'isTrusted');
        if (d && d.get) {
          orig.isTrusted = d;
          const g = this.mask(function isTrusted() { return true; }, 'get isTrusted');
          Object.defineProperty(Event.prototype, 'isTrusted', { get: g, configurable: true, enumerable: !!d.enumerable });
        }
      } catch (e) { /* 忽略 */ }
      // 3) navigator.webdriver → false
      try {
        const proto = Navigator.prototype;
        const d = Object.getOwnPropertyDescriptor(proto, 'webdriver');
        orig.webdriver = d || null;
        const g = this.mask(function webdriver() { return false; }, 'get webdriver');
        Object.defineProperty(proto, 'webdriver', { get: g, configurable: true, enumerable: d ? !!d.enumerable : true });
      } catch (e) { /* 忽略 */ }
      // 4) FocusGuard 已安装时，把它的覆写函数也登记进来
      this.maskFocusGuard();
    },
    maskFocusGuard() {
      try {
        if (typeof document.hasFocus === 'function') this.mask(document.hasFocus, 'hasFocus');
        for (const name of ['hidden', 'visibilityState', 'webkitHidden', 'webkitVisibilityState']) {
          const d = Object.getOwnPropertyDescriptor(document, name);
          if (d && typeof d.get === 'function') this.mask(d.get, 'get ' + name);
        }
      } catch (e) { /* 忽略 */ }
    },
    uninstall() {
      if (!this.installed) return;
      this.installed = false;
      const orig = this._orig || {};
      try { if (orig.toString) Function.prototype.toString = orig.toString; } catch (e) { /* 忽略 */ }
      try { if (orig.isTrusted) Object.defineProperty(Event.prototype, 'isTrusted', orig.isTrusted); } catch (e) { /* 忽略 */ }
      try {
        if (orig.webdriver) Object.defineProperty(Navigator.prototype, 'webdriver', orig.webdriver);
        else delete Navigator.prototype.webdriver;
      } catch (e) { /* 忽略 */ }
      this._orig = null;
    }
  };
  // 立即生效（所有 frame）：先于页面脚本完成痕迹抹除；不随面板开关安装/卸载
  try { Stealth.init(); } catch (e) { /* 忽略 */ }

  /* ============ 焦点覆写（让页面始终认为自己得到焦点） ============ */
  // 与上面的 Focus 不同，这一层是真正的 API 覆写：
  //   1) document.hasFocus() 恒为 true；document.hidden 恒为 false、visibilityState 恒为 'visible'（含 webkit 前缀）；
  //   2) 在捕获阶段拦截 window/document 的 blur 与 visibilitychange，页面收不到“失焦/切后台”通知，
  //      onblur / onvisibilitychange 属性处理器同样被拦下；元素级 blur/focusout 不受影响，输入框逻辑照常；
  //   3) 安装时补发一次 focus + visibilitychange，把已经认为“失焦”的页面拉回前台状态；
  //   4) 关闭时逐项还原原始 API 与事件，并补发 visibilitychange 让页面重新读取真实状态。
  // 状态记在 localStorage（warpx.focusGuard），脚本一载入就生效（配合 document_start 注入，先于页面脚本）。
  // 已知边界：后台标签页的 rAF/定时器节流是浏览器行为，JS 覆写无法解除；
  //   页面若用 Function.prototype.toString.call 检测原生函数源码，仍能识别覆写。
  const FocusGuard = {
    enabled: false,
    installed: false,
    _orig: null,
    _swallow: null,
    _allow: false,
    init() {
      let on = !(CONFIG.focusGuard && CONFIG.focusGuard.enabled === false);
      try {
        const v = localStorage.getItem('warpx.focusGuard');
        if (v === '0') on = false;
        else if (v === '1') on = true;
      } catch (e) { /* 忽略 */ }
      this.enabled = on;
      if (on) this.install();
      this.syncChip();
    },
    setEnabled(on) {
      this.enabled = !!on;
      try { localStorage.setItem('warpx.focusGuard', this.enabled ? '1' : '0'); } catch (e) { /* 忽略 */ }
      if (this.enabled) this.install(); else this.uninstall();
      this.syncChip();
      return this.enabled;
    },
    syncChip(root) {
      const p = root || (typeof UI !== 'undefined' && UI.panel);
      if (!p) return;
      const b = p.querySelector('[data-act="focusGuardToggle"]');
      if (!b) return;
      b.textContent = '焦点保持 ' + (this.enabled ? '开' : '关');
      b.classList.toggle('wx-off', !this.enabled);
      b.title = this.enabled
        ? '已覆写 hasFocus/visibilityState，页面始终认为自己有焦点（当前：开）'
        : '已还原真实焦点状态（当前：关）';
    },
    // 未被覆写的真实 hasFocus，供调试快照使用
    rawHasFocus() {
      try {
        const f = (this._orig && this._orig.hasFocus) || document.hasFocus;
        return typeof f === 'function' ? !!f.call(document) : null;
      } catch (e) { return null; }
    },
    state() {
      return {
        enabled: this.enabled,
        installed: this.installed,
        hasFocusRaw: this.rawHasFocus(),
        hidden: document.hidden,
        visibilityState: document.visibilityState
      };
    },
    install() {
      if (this.installed) return;
      this.installed = true;
      const orig = this._orig = { props: [] };
      // 常见检测：fn.toString() 应返回原生代码样式
      const nativeLike = (fn, name) => {
        try {
          Object.defineProperty(fn, 'toString', {
            value: () => 'function ' + name + '() { [native code] }',
            writable: true, configurable: true
          });
        } catch (e) { /* 忽略 */ }
        return fn;
      };
      // 1) document.hasFocus() → true
      try {
        orig.hasFocus = document.hasFocus;
        orig.hasFocusOwn = Object.prototype.hasOwnProperty.call(document, 'hasFocus');
        Object.defineProperty(document, 'hasFocus', {
          value: nativeLike(function hasFocus() { return true; }, 'hasFocus'),
          writable: true, configurable: true
        });
      } catch (e) { /* 忽略 */ }
      // 2) document.hidden / visibilityState（含 webkit 前缀），在实例上盖住原型 getter
      const spoof = (name, val) => {
        try {
          orig.props.push({ name, desc: Object.getOwnPropertyDescriptor(document, name) || null });
          Object.defineProperty(document, name, { get: () => val, configurable: true });
        } catch (e) { /* 忽略 */ }
      };
      spoof('hidden', false);
      spoof('visibilityState', 'visible');
      spoof('webkitHidden', false);
      spoof('webkitVisibilityState', 'visible');
      // 3) 捕获阶段拦截失焦通知：只拦 window/document 级 blur 与 visibilitychange，
      //    元素级 blur/focusout 放行，避免破坏页面输入框与 Focus 模块的光标记忆
      this._swallow = (e) => {
        if (!this.enabled || this._allow) return;
        const t = e.target;
        if (e.type === 'blur') {
          if (t !== window && t !== document) return;
        } else if (t !== document) return;
        e.stopImmediatePropagation();
      };
      window.addEventListener('blur', this._swallow, true);
      document.addEventListener('blur', this._swallow, true);
      document.addEventListener('visibilitychange', this._swallow, true);
      document.addEventListener('webkitvisibilitychange', this._swallow, true);
      // 4) 补发一次“回到前台”的通知，让已经暂停的页面逻辑重新读到（覆写后的）可见状态
      this._allow = true;
      try {
        window.dispatchEvent(new Event('focus'));
        document.dispatchEvent(new Event('visibilitychange'));
      } catch (e) { /* 忽略 */ }
      this._allow = false;
      // 把本次覆写的函数登记进反检测的 toString 伪装
      try { Stealth.maskFocusGuard(); } catch (e) { /* 忽略 */ }
    },
    uninstall() {
      if (!this.installed) return;
      this.installed = false;
      const orig = this._orig || {};
      try {
        if (orig.hasFocusOwn && orig.hasFocus) {
          Object.defineProperty(document, 'hasFocus', { value: orig.hasFocus, writable: true, configurable: true });
        } else {
          delete document.hasFocus; // 删掉实例属性，回落到 Document.prototype 原生实现
        }
      } catch (e) { /* 忽略 */ }
      (orig.props || []).forEach(({ name, desc }) => {
        try {
          if (desc) Object.defineProperty(document, name, desc);
          else delete document[name];
        } catch (e) { /* 忽略 */ }
      });
      if (this._swallow) {
        window.removeEventListener('blur', this._swallow, true);
        document.removeEventListener('blur', this._swallow, true);
        document.removeEventListener('visibilitychange', this._swallow, true);
        document.removeEventListener('webkitvisibilitychange', this._swallow, true);
        this._swallow = null;
      }
      this._orig = null;
      // 通知页面重新读取真实状态
      try { document.dispatchEvent(new Event('visibilitychange')); } catch (e) { /* 忽略 */ }
    }
  };
  // 立即生效（所有 frame）：配合 document_start，先于页面脚本完成覆写；
  // 不随面板开关安装/卸载，关闭面板后仍保持，直到在 dock 里显式关掉。
  try { FocusGuard.init(); } catch (e) { /* 忽略 */ }
  // 请求拦截：默认关闭；上次开过则按 localStorage 恢复（先于页面脚本装好钩子）
  // NetGuard 只在顶层装：子框架里再接管一遍 fetch/XHR 既没用（面板在顶层），
  // 还会把 iframe 自己的请求也拦下来，导致页面数据加载异常。
  if (IS_TOP) { try { NetGuard.init(); } catch (e) { /* 忽略 */ } }

  const Cursor = {
    enabled: true,
    lastPt: null,
    _lastMove: null,
    get opt() { return CONFIG.cursor || {}; },
    init() {
      try {
        const v = localStorage.getItem('warpx.cursor');
        if (v === '0') this.enabled = false;
      } catch (e) { /* 忽略 */ }
      this.syncChip();
    },
    setEnabled(on) {
      this.enabled = !!on;
      try { localStorage.setItem('warpx.cursor', this.enabled ? '1' : '0'); } catch (e) { /* 忽略 */ }
      this.syncChip();
      return this.enabled;
    },
    syncChip(root) {
      const p = root || (typeof UI !== 'undefined' && UI.panel);
      if (!p) return;
      const b = p.querySelector('[data-act="cursorToggle"]');
      if (!b) return;
      b.textContent = '光标模拟 ' + (this.enabled ? '开' : '关');
      b.classList.toggle('wx-off', !this.enabled);
      b.title = this.enabled
        ? '点击/输入会补齐指针与键盘事件链（当前：开）'
        : '已关闭：直接改值并派发 input/change（当前：关）';
    },
    // 元素上的落点：略微偏离几何中心，别每次都落在正中
    point(el) {
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width * rand(0.3, 0.7), y: r.top + r.height * rand(0.3, 0.7) };
    },
    _mouse(el, type, p, buttons) {
      // 屏幕坐标 = 视口坐标 + 窗口位置 + 浏览器边框高度；movement 为相对上一次移动的增量
      const chromeY = Math.max(0, (window.outerHeight || 0) - (window.innerHeight || 0));
      const last = this._lastMove || p;
      const isMove = type === 'mousemove';
      const isPress = type === 'mousedown' || type === 'mouseup' || type === 'click' || type === 'dblclick';
      const o = {
        bubbles: true, cancelable: true, composed: true, view: window,
        clientX: Math.round(p.x), clientY: Math.round(p.y),
        screenX: Math.round(p.x + (window.screenX || window.screenLeft || 0)),
        screenY: Math.round(p.y + (window.screenY || window.screenTop || 0) + chromeY),
        movementX: isMove ? Math.round(p.x - last.x) : 0,
        movementY: isMove ? Math.round(p.y - last.y) : 0,
        button: 0, buttons: buttons || 0, detail: isPress ? 1 : 0,
        ctrlKey: false, shiftKey: false, altKey: false, metaKey: false
      };
      if (isMove) this._lastMove = { x: p.x, y: p.y };
      try {
        const ev = new MouseEvent(type, o);
        // which 是只读派生属性，构造参数不生效，按下/点击时应为 1
        if (isPress) { try { Object.defineProperty(ev, 'which', { get: () => 1 }); } catch (e) { /* 忽略 */ } }
        el.dispatchEvent(ev);
      } catch (e) { /* 忽略 */ }
    },
    _pointer(el, type, p, buttons) {
      if (typeof PointerEvent !== 'function') return;
      const last = this._lastMove || p;
      const isMove = type === 'pointermove';
      try {
        el.dispatchEvent(new PointerEvent(type, {
          bubbles: true, cancelable: true, composed: true, view: window,
          clientX: Math.round(p.x), clientY: Math.round(p.y),
          screenX: Math.round(p.x + (window.screenX || window.screenLeft || 0)),
          screenY: Math.round(p.y + (window.screenY || window.screenTop || 0) + Math.max(0, (window.outerHeight || 0) - (window.innerHeight || 0))),
          movementX: isMove ? Math.round(p.x - last.x) : 0,
          movementY: isMove ? Math.round(p.y - last.y) : 0,
          pointerId: 1, pointerType: 'mouse', isPrimary: true,
          width: 1, height: 1, pressure: buttons ? 0.5 : 0,
          tangentialPressure: 0, tiltX: 0, tiltY: 0, twist: 0,
          button: 0, buttons: buttons || 0, detail: type === 'pointerdown' || type === 'pointerup' ? 1 : 0
        }));
      } catch (e) { /* 忽略 */ }
    },
    // 键盘事件补齐 code/keyCode/which/location：真实按键这些字段都有值，
    // 只带 key 的合成事件是很多站点风控的直接判据。中文等 IME 字符走 keyCode 229。
    _keyFields(k) {
      const ch = String(k || '');
      if (/[\u2E80-\u9FFF\uF900-\uFAFF\u3000-\u303F\uFF00-\uFFEF]/.test(ch)) return { code: '', keyCode: 229, ime: true };
      if (/^[a-zA-Z]$/.test(ch)) return { code: 'Key' + ch.toUpperCase(), keyCode: ch.toUpperCase().charCodeAt(0), ime: false };
      if (/^[0-9]$/.test(ch)) return { code: 'Digit' + ch, keyCode: ch.charCodeAt(0), ime: false };
      const SPECIAL = { ' ': ['Space', 32], 'Enter': ['Enter', 13], 'Tab': ['Tab', 9], 'Backspace': ['Backspace', 8], 'Delete': ['Delete', 46], 'Escape': ['Escape', 27], 'ArrowLeft': ['ArrowLeft', 37], 'ArrowUp': ['ArrowUp', 38], 'ArrowRight': ['ArrowRight', 39], 'ArrowDown': ['ArrowDown', 40] };
      if (SPECIAL[ch]) return { code: SPECIAL[ch][0], keyCode: SPECIAL[ch][1], ime: false };
      if (ch.length === 1) return { code: '', keyCode: ch.toUpperCase().charCodeAt(0) || 0, ime: false };
      return { code: '', keyCode: 0, ime: false };
    },
    _key(el, type, k) {
      const f = this._keyFields(k);
      try {
        const ev = new KeyboardEvent(type, {
          key: String(k || ''), code: f.code, location: 0,
          bubbles: true, cancelable: true, composed: true,
          repeat: false, isComposing: f.ime
        });
        // keyCode/which/charCode 是只读派生属性，构造参数不生效，需在实例上补
        try {
          Object.defineProperty(ev, 'keyCode', { get: () => f.keyCode });
          Object.defineProperty(ev, 'which', { get: () => f.keyCode });
          Object.defineProperty(ev, 'charCode', { get: () => 0 });
        } catch (e) { /* 忽略 */ }
        el.dispatchEvent(ev);
      } catch (e) { /* 忽略 */ }
    },
    // beforeinput/input 用 InputEvent 携带 inputType 与 data，受控组件与风控都按真实输入读取
    _inputEvent(kind, inputType, data, cancelable) {
      try {
        if (typeof InputEvent === 'function') {
          return new InputEvent(kind, { bubbles: true, cancelable: !!cancelable, composed: true, inputType, data: data == null ? null : String(data) });
        }
      } catch (e) { /* 忽略 */ }
      return new Event(kind, { bubbles: true, cancelable: !!cancelable });
    },
    _composition(el, type, data) {
      try {
        el.dispatchEvent(new CompositionEvent(type, { bubbles: true, cancelable: false, composed: true, data: String(data || '') }));
      } catch (e) {
        try { el.dispatchEvent(new Event(type, { bubbles: true })); } catch (e2) { /* 忽略 */ }
      }
    },
    // 沿一条带抖动的曲线移动到元素上
    async hover(el) {
      const t = this.point(el);
      const from = this.lastPt || { x: t.x - rand(40, 140), y: t.y - rand(30, 110) };
      const steps = Math.max(2, Math.round(rand((this.opt.moveSteps || [4, 9])[0], (this.opt.moveSteps || [4, 9])[1])));
      const cx = (from.x + t.x) / 2 + rand(-30, 30);
      const cy = (from.y + t.y) / 2 + rand(-24, 24);
      const ms = this.opt.stepMs || [6, 16];
      for (let i = 1; i <= steps; i++) {
        const u = i / steps;
        const x = (1 - u) * (1 - u) * from.x + 2 * (1 - u) * u * cx + u * u * t.x + rand(-1.5, 1.5);
        const y = (1 - u) * (1 - u) * from.y + 2 * (1 - u) * u * cy + u * u * t.y + rand(-1.5, 1.5);
        this._pointer(el, 'pointermove', { x, y }, 0);
        this._mouse(el, 'mousemove', { x, y });
        await sleep(rand(ms[0], ms[1]));
      }
      this.lastPt = t;
      return t;
    },
    // 完整点击：悬停 → 按下 → 抬起 → 原生 click（原生 click 才会真正切换单选/多选并触发一次 click 回调）
    async tap(el) {
      if (!el) return false;
      const p = this.point(el);
      if (this.enabled) {
        this._pointer(el, 'pointerover', p, 0);
        this._mouse(el, 'mouseover', p);
        this._pointer(el, 'pointerenter', p, 0);
        this._mouse(el, 'mouseenter', p);
        if (this.opt.hover !== false) await this.hover(el);
        else this.lastPt = p;
        this._pointer(el, 'pointerdown', p, 1);
        this._mouse(el, 'mousedown', p, 1);
        await sleep(rand(18, 55));
        this._pointer(el, 'pointerup', p, 0);
        this._mouse(el, 'mouseup', p);
      }
      const tag = (el.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea') {
        try { el.focus({ preventScroll: true }); } catch (e) { /* 忽略 */ }
      }
      if (this.enabled) {
        // 带坐标的 click：el.click() 产生的 click 事件 clientX/Y 恒为 0，是明显的合成痕迹；
        // 派发的 MouseEvent click 同样会触发单选/多选切换等默认行为
        this._mouse(el, 'click', p, 0);
      } else {
        try { el.click(); } catch (e) { /* 某些自定义元素没有 click，忽略 */ }
      }
      // 兜底：合成事件不会触发默认行为，单选/多选自己补一次
      const tp = (el.type || '').toLowerCase();
      if ((tp === 'radio' || tp === 'checkbox') && el.checked !== true && !el.disabled) {
        try {
          el.checked = true;
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        } catch (e) { /* 忽略 */ }
      }
      return true;
    },
    // 逐段输入：键盘事件 + input 事件，受控组件也能跟上；change 只在结束时发一次
    async type(el, text) {
      if (!el) return false;
      const v = String(text == null ? '' : text);
      try { el.focus({ preventScroll: true }); } catch (e) { /* 忽略 */ }
      if (!this.enabled) { setInputValue(el, v); return String(el.value) === v; }
      const setVal = (val) => {
        const proto = (typeof HTMLInputElement !== 'undefined' && el instanceof HTMLInputElement) ? HTMLInputElement.prototype
          : (typeof HTMLTextAreaElement !== 'undefined' && el instanceof HTMLTextAreaElement) ? HTMLTextAreaElement.prototype : null;
        const desc = proto && Object.getOwnPropertyDescriptor(proto, 'value');
        if (desc && desc.set) desc.set.call(el, val); else el.value = val;
      };
      const fireInput = (inputType, data) => {
        try { el.dispatchEvent(this._inputEvent('input', inputType || 'insertText', data == null ? null : data, false)); } catch (e) { /* 忽略 */ }
      };
      const fireBefore = (inputType, data) => {
        try { el.dispatchEvent(this._inputEvent('beforeinput', inputType || 'insertText', data == null ? null : data, true)); } catch (e) { /* 忽略 */ }
      };
      setVal('');
      fireInput('deleteContentBackward', null);
      const chunk = this.opt.typeChunk || [1, 3];
      const ms = this.opt.typeMs || [10, 30];
      const isIme = (s) => /[\u2E80-\u9FFF\uF900-\uFAFF\u3000-\u303F\uFF00-\uFFEF]/.test(s);
      let i = 0;
      while (i < v.length) {
        const n = Math.max(1, Math.round(rand(chunk[0], chunk[1])));
        const piece = v.slice(i, i + n);
        i += n;
        if (isIme(piece)) {
          // 中文等 IME 输入：keydown(229) → compositionstart/update → input → compositionend → keyup(229)
          this._key(el, 'keydown', piece.slice(-1));
          this._composition(el, 'compositionstart', '');
          this._composition(el, 'compositionupdate', piece);
          fireBefore('insertCompositionText', piece);
          setVal(v.slice(0, i));
          fireInput('insertCompositionText', piece);
          this._composition(el, 'compositionend', piece);
          this._key(el, 'keyup', piece.slice(-1));
        } else {
          this._key(el, 'keydown', piece.slice(-1));
          fireBefore('insertText', piece);
          setVal(v.slice(0, i));
          fireInput('insertText', piece);
          this._key(el, 'keyup', piece.slice(-1));
        }
        try { el.setSelectionRange(i, i); } catch (e) { /* 忽略 */ }
        await sleep(rand(ms[0], ms[1]));
      }
      try { el.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) { /* 忽略 */ }
      return String(el.value) === v;
    }
  };

  /* ============ 状态机 ============ */
  const State = { IDLE: 'idle', FILLING: 'filling', WAITING: 'waiting', NEXTING: 'nexting', SUBMITTING: 'submitting', DONE: 'done', ERROR: 'error', PAUSED: 'paused' };

  class AutoEngine {
    constructor(rows) {
      this.rows = rows || [];
      this.cursor = 0;
      this.state = State.IDLE;
      this.retry = 0;
      this.timer = null;
      this.aborted = false;
      this.fillCount = 0;
      this._busy = false;         // 同一时刻只允许一个填答/提交流程
      this._tick = this._tick.bind(this);
      this.startedAt = null;
    }
    start() {
      if (this.state === State.DONE) { log.warn('已完成'); return; }
      if (!this.rows || !this.rows.length) {
        log.warn('题库为空，无法启动');
        if (typeof UI !== 'undefined' && UI.showBanner) UI.showBanner('未检测到题库：请刷新页面，或先点“分析”从 HAR 中解析题库');
        return;
      }
      this.aborted = false;
      this.state = State.IDLE;
      if (!this.startedAt) this.startedAt = Date.now();
      log.ok('自动答题已启动');
      this._schedule(0);
    }
    pause() { this.state = State.PAUSED; this._clear(); log.warn('已暂停'); }
    resume() { if (this.state === State.PAUSED) { this.state = State.IDLE; log.ok('已恢复'); this._schedule(0); } }
    stop() { this.aborted = true; this._clear(); this.state = State.IDLE; log.warn('已停止'); }
    reset() { this.stop(); this.cursor = 0; this.retry = 0; this.fillCount = 0; this.state = State.IDLE; this.startedAt = null; }
    _clear() { if (this.timer) { clearTimeout(this.timer); this.timer = null; } }
    _schedule(ms) {
      this._clear();
      // 用 setTimeout：后台标签页里 rAF 会被暂停，rAF 版会卡死
      this.timer = setTimeout(() => {
        this.timer = null;
        if (this.aborted) return;
        this._tick();
      }, Math.max(0, ms || 0));
    }
    async _tick() {
      if (this.aborted) return;
      try {
        switch (this.state) {
          case State.IDLE: return await this._stepFill();
          case State.FILLING: return await this._stepFill();
          case State.WAITING: return this._schedule(CONFIG.auto.guardInterval);
          case State.NEXTING: return await this._stepNext();
          case State.SUBMITTING: return await this._stepSubmit();
        }
      } catch (e) {
        this.state = State.ERROR;
        this._schedule(CONFIG.auto.delayRetry);
      }
    }
    _checkIdentity(targets) {
      // 身份是否填好，由“页面上是否存在已填好的身份框”决定，而不是由插件猜的选择器决定。
      // 猜错选择器时不能拦住用户，否则用户明明填了也会被误判。
      // 因此：只有“身份面板明确可见且其中仍有空输入框”这一种情况才阻断，其余一律放行。
      const panel = targets.identityPanel;
      if (!panel || !isVisible(panel)) return true;
      let inputs = [];
      try { inputs = [...panel.querySelectorAll('input[type=text],input:not([type]),textarea')].filter(isVisible); } catch (e) { inputs = []; }
      if (!inputs.length) return true;   // 认不出输入框：不阻断
      if (inputs.some(i => !String(i.value || '').trim())) {
        this._notify('身份信息还不完整：请把班级和姓名都填上');
        this.state = State.PAUSED;
        return false;
      }
      return true;
    }
    /* ---------- 题干抽取与对位 ---------- */
    _stemOf(container) {
      if (!container) return '';
      let raw = '';
      try { raw = (container.innerText || container.textContent || ''); } catch (e) { raw = ''; }
      raw = String(raw || '');
      if (!raw.trim()) return '';
      // 截到第一个选项/输入框之前的文本
      const cut = raw.search(/\n\s*(?:[A-Za-z]\s*[.、)）]|[（(]\s*[A-Za-z]\s*[)）]|—\s*请选择)/);
      if (cut > 0) raw = raw.slice(0, cut);
      const lines = raw.split(/\n+/).map(s => s.trim()).filter(s => s.length >= 3);
      return (lines.slice(0, 2).join(' ') || raw).slice(0, 200);
    }
    _normStem(s) {
      return toHalfWidth(String(s || ''))
        .replace(/[\u200B-\u200D\uFEFF]/g, '')
        .replace(/^\s*(?:第\s*\d+\s*题|\d+\s*[.、)）])/, '')
        .replace(/^\s*[（(【\[]\s*(?:单选题?|多选题?|判断题?|填空题?|不定项选择题?)\s*[)）】\]]\s*/, '')
        .replace(/[\s\u3000，。、；：？！“”‘’（）【】《》「」,.?:;!"'`()\[\]{}<>~@#$%^&*_+=|\\\/—–\-…·]/g, '')
        .toLowerCase();
    }
    _grams(s) {
      const set = new Set();
      for (let i = 0; i + 1 < s.length; i++) set.add(s.slice(i, i + 2));
      if (!set.size && s) set.add(s);
      return set;
    }
    _sim(a, b) {
      if (!a || !b) return 0;
      return this._simPre(a, this._grams(a), b, this._grams(b));
    }
    // 已算好 bigram 集合的相似度（Dice 系数），供 _planFor 预热后复用
    _simPre(a, ga, b, gb) {
      if (!a || !b || !ga || !gb) return 0;
      if (a === b) return 1;
      if (a.length >= 4 && b.length >= 4 && (a.indexOf(b) >= 0 || b.indexOf(a) >= 0)) return 0.85;
      let inter = 0;
      ga.forEach(g => { if (gb.has(g)) inter++; });
      return (2 * inter) / (ga.size + gb.size || 1);
    }
    // 把页面上的题目分组，按题干匹配到题库行（对不上再回退按顺序）
    _planFor(groups) {
      const bank = (this.rows || []).map(r => this._normStem(r.题干));
      const page = groups.map(g => this._normStem(this._stemOf(g.container)));
      // 预计算 bigram 集合：以前在双重循环里对同一批题干反复切 gram，
      // 2000 行题库 × 200 个分组 ≈ 40 万次重复切分，是填答前最长的一段卡顿。
      const bankG = bank.map(s => (s ? this._grams(s) : null));
      const pageG = page.map(s => (s ? this._grams(s) : null));
      const plan = new Array(groups.length).fill(-1);
      let matched = 0;
      const used = new Set();
      for (let i = 0; i < groups.length; i++) {
        if (!page[i] || !pageG[i]) continue;
        let best = -1, bestScore = 0;
        for (let j = 0; j < bank.length; j++) {
          if (used.has(j) || !bank[j] || !bankG[j]) continue;
          const sc = this._simPre(page[i], pageG[i], bank[j], bankG[j]);
          if (sc > bestScore) { bestScore = sc; best = j; }
        }
        if (best >= 0 && bestScore >= 0.5) { plan[i] = best; used.add(best); matched++; }
      }
      this._matchRatio = groups.length ? matched / groups.length : 1;
      if (this._matchRatio < 0.6) {
        // 匹配不可信：退回按题目顺序对齐
        for (let i = 0; i < groups.length; i++) plan[i] = i < bank.length ? i : -1;
        this._byOrder = true;
      } else this._byOrder = false;
      return plan;
    }
    async setText(el, val) {
      if (!el) return false;
      const ok = await Cursor.type(el, val);
      return ok || String(el.value) === String(val);
    }
    async _fillOne(row, group) {
      const els = group.elements || [];
      const kind = row.__kind;

      // 判断题 / 选择题
      if (kind === 'judge' || kind === 'single' || kind === 'multiple') {
        const idxs = (row.__idx || []).filter(k => k >= 0 && k < els.length);
        if (!idxs.length) return false;
        for (const k of idxs) {
          const el = els[k];
          if (!el) continue;
          if (el.type === 'radio' || el.type === 'checkbox') {
            if (el.checked !== true) await Cursor.tap(el);
            // 同步页面高亮
            const lab = el.closest && el.closest('label');
            if (lab) lab.classList.toggle('selected', el.checked);
          } else {
            await Cursor.tap(el);
          }
          await sleep(rand(60, 120));
        }
        // 核实
        if (els[0] && (els[0].type === 'radio' || els[0].type === 'checkbox')) {
          return idxs.every(k => els[k] && els[k].checked === true);
        }
        return true;
      }

      // 下拉：按文本选中，其次按 value
      if (kind === 'select') {
        const want = (row.__answer || [])[0] || '';
        const sel = els[0];
        if (!sel || !sel.options) return false;
        const opts = [...sel.options];
        const norm = (s) => String(s || '').trim().toLowerCase();
        let hit = opts.find(o => norm(o.textContent) === norm(want));
        if (!hit) hit = opts.find(o => norm(o.value) === norm(want));
        if (!hit) hit = opts.find(o => norm(o.textContent).indexOf(norm(want)) >= 0 && norm(want));
        if (!hit) return false;
        // 原生下拉不好模拟鼠标展开，只聚焦后按值选中，避免弹层卡在页面上
        try { sel.focus({ preventScroll: true }); } catch (e) { /* 忽略 */ }
        sel.value = hit.value;
        sel.dispatchEvent(new Event('input', { bubbles: true }));
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        await sleep(80);
        return sel.value === hit.value || norm(sel.options[sel.selectedIndex] && sel.options[sel.selectedIndex].textContent) === norm(want);
      }

      // 填空（可多空）/ 问答
      const texts = row.__answer || [];
      const slots = els.filter(e => e.tagName !== 'SELECT');
      if (!slots.length || !texts.length) return false;
      let ok = 0;
      for (let i = 0; i < slots.length; i++) {
        const val = texts.length === 1 ? texts[0] : (texts[i] !== undefined ? texts[i] : '');
        if (!val) continue;
        if (this.setText && await this.setText(slots[i], val)) ok++;
        await sleep(rand(30, 80));
      }
      return ok >= Math.min(texts.length, slots.length);
    }
    // 只填答，不提交
    // 加并发闸：热键填答、面板「填答」、开启后的自动填答可能同时触发，
    // 两个循环并行点同一批选项会互相取消（radio）并把计数算乱。
    async fillOnly() {
      if (this._busy) return { ok: false, reason: '正在填答中，请稍候' };
      this._busy = true;
      try {
        return await this._fillOnlyRun();
      } finally {
        this._busy = false;
      }
    }
    async _fillOnlyRun() {
      this.state = State.FILLING;
      // 面板点过之后先把焦点/光标还给页面，后续点选看起来才是在这页上操作
      if (CONFIG.cursor.restoreFocus !== false) Focus.claim();
      const targets = DomProbe.resolveTargets();
      if (!this._checkIdentity(targets)) return { ok: false, reason: '未填写身份信息' };
      // 身份面板若已显示且未开始，点“开始答题”，但绝不代填身份
      if (isVisible(targets.identityPanel) && targets.startBtn && isClickable(targets.startBtn)) {
        await Cursor.tap(targets.startBtn);
        await sleep(400);
      }
      const fresh = DomProbe.resolveTargets();
      const groups = (fresh.questionGroups || []).filter(g => g.elements && g.elements.length);
      if (!groups.length) {
        // 顶层没有题目：题目可能整块在（跨域）iframe 里，委派给子框架执行端
        const inFrames = await this._fillInFrames();
        if (inFrames) return inFrames;
        this._retry('未探测到题目', CONFIG.auto.delayRetry);
        return { ok: false, reason: '未探测到题目' };
      }

      // 单题渲染页：填完当前题自动点“下一题”，重探再填，直到最后一题
      const single = groups.length === 1 && this.rows.length > 1;
      let okN = 0, total = 0, missed = [], skipped = [];
      let curGroups = groups;
      let singleCursor = 0;
      let guard = 0;
      let prevSig = single ? this._pageSignature() : '';
      for (;;) {
        const plan = this._planFor(curGroups);
        // 单题页题干匹配不可信时，按“已填到第几题”顺延，而不是永远填第 1 行
        if (single && this._byOrder) plan[0] = singleCursor < this.rows.length ? singleCursor : -1;
        for (let i = 0; i < curGroups.length; i++) {
          const j = plan[i];
          if (j < 0) continue;
          const row = this.rows[j];
          // 无参考答案的开放题：保留占位，填答时跳过（不算失败）
          if (row && row.__noAnswer) { skipped.push(row.题号 + ' 无参考答案'); if (single) singleCursor = j + 1; continue; }
          total++;
          const done = await this._fillOne(row, curGroups[i]);
          if (done) okN++;
          else missed.push(row.题号 + '(' + row.类型 + ')');
          if (single) singleCursor = j + 1;
          await sleep(rand(60, 140));
        }
        if (!single || this.aborted || this.state === State.PAUSED) break;
        if (singleCursor >= this.rows.length) break;
        if (++guard > this.rows.length + 2) break;
        const tg = DomProbe.resolveTargets();
        if (!tg.nextBtn || !isClickable(tg.nextBtn)) break;
        await Cursor.tap(tg.nextBtn);
        await sleep(Math.max(300, CONFIG.auto.delayNext || 500));
        const sig = this._pageSignature();
        if (sig === prevSig) break;   // 页面没变化：没有下一题或已是最后一题
        prevSig = sig;
        const fresh2 = DomProbe.resolveTargets();
        curGroups = (fresh2.questionGroups || []).filter(g => g.elements && g.elements.length);
        if (!curGroups.length || curGroups.length > 1) break;
      }
      this.fillCount = okN;
      this.cursor = okN;
      this._missed = missed;
      this._skipped = skipped;
      this.retry = 0;
      const skipNote = skipped.length ? '，跳过 ' + skipped.length + ' 题（' + skipped.join('、') + '）' : '';
      if (missed.length) {
        log.warn('未填成功：' + missed.join('、') + skipNote);
        this._notify('已填 ' + okN + '/' + total + ' 题' + skipNote + '，未完成：' + missed.join('、'));
      } else {
        log.ok('已填 ' + okN + '/' + total + ' 题（未提交）' + skipNote);
        this._notify('已填 ' + okN + '/' + total + ' 题' + skipNote + '，请核对后手动“提交”');
      }
      // 关键：这里不再自动提交，停在等待状态
      this.state = State.WAITING;
      try { Session.save(); } catch (e) { /* 忽略 */ }
      return { ok: okN === total, filled: okN, total, missed, skipped };
    }
    // 显式提交：点完必须核实“确实出结果了”，不能点了就报成功
    async submitNow() {
      if (this._busy) { this._notify('正在填答中，请等填完再提交'); return { ok: false, reason: '正在填答中' }; }
      this._busy = true;
      try {
        return await this._submitOnce();
      } finally {
        this._busy = false;
      }
    }
    async _submitOnce() {
      const t = DomProbe.resolveTargets();
      if (!t.submitBtn || !isClickable(t.submitBtn)) {
        // 提交按钮可能在内嵌框架里
        const inFrames = await this._submitInFrames();
        if (inFrames) return inFrames;
        this._notify('未找到提交按钮');
        log.warn('提交失败：未找到可点击的提交按钮');
        return { ok: false, reason: '未找到提交按钮' };
      }
      const before = this._pageSignature();
      const harCountBefore = HARRecorder.entries.length;
      let thrown = null;
      try {
        await Cursor.tap(t.submitBtn);
      } catch (e) {
        thrown = e;
      }
      // 给页面一点时间渲染结果
      await sleep(600);

      // 读取本次提交后新增的判卷响应：能拿到得分就如实展示；
      // 只回得分的站点不会下发正确答案，这里不做任何反推
      let grading = null;
      try {
        for (let i = HARRecorder.entries.length - 1; i >= harCountBefore; i--) {
          const e = HARRecorder.entries[i];
          if (!e || e._warpXSelf) continue;
          const respText = e.response && e.response.content && e.response.content.text;
          if (!respText) continue;
          let data; try { data = JSON.parse(respText); } catch (err) { continue; }
          const g = (typeof UI !== 'undefined' && UI._extractGrading) ? UI._extractGrading(data) : null;
          if (g && g.score !== null) { grading = g; break; }
        }
      } catch (e) { /* 忽略 */ }

      const after = this._pageSignature();
      const changed = before !== after;
      // 结果区/分数是否出现
      const res = DomProbe.resolveTargets();
      let resultVisible = false;
      try {
        if (res.resultPanel) resultVisible = isVisible(res.resultPanel);
        else if (res.scoreMarker) resultVisible = isVisible(res.scoreMarker);
      } catch (e) { resultVisible = false; }

      if (thrown) {
        this.state = State.WAITING;
        log.err('提交按钮执行时抛错：' + ((thrown && thrown.message) || thrown));
        this._notify('提交按钮报错，可能未成功：' + ((thrown && thrown.message) || thrown));
        return { ok: false, reason: '提交按钮抛错', error: String(thrown && thrown.message || thrown) };
      }
      if (!changed && !resultVisible) {
        this.state = State.WAITING;
        log.warn('点击提交后页面没有任何变化，判定为未提交成功');
        this._notify('点击后页面无变化，提交可能失败，请手动检查');
        return { ok: false, reason: '页面无变化' };
      }
      this.state = State.DONE;
      try { Session.save(true); } catch (e) { /* 忽略 */ }
      log.ok(resultVisible ? '已提交（已显示结果区）' : '已提交（页面已响应）');
      if (grading) {
        log.info('判卷响应：得分 ' + grading.score +
          (grading.wrongCount !== null ? '，错题 ' + grading.wrongCount + ' 题' : '') +
          '。响应未下发正确答案，无法得知每题对错细节。');
      }
      return { ok: true, changed, resultVisible, grading };
    }
    // 用于判断“点完页面有没有变化”的轻量指纹。
    // 只用 textContent（不回排版）与 O(1) 计数：innerText 会强制同步重排，
    // 在长试卷页上每次调用都是几十毫秒级开销，而本函数在循环里会被反复调用。
    _pageSignature() {
      try {
        const body = document.body || document.documentElement;
        if (!body) return '';
        const txt = String(body.textContent || '');
        const els = document.getElementsByTagName('*').length;
        return txt.length + ':' + txt.slice(-80) + ':' + els;
      } catch (e) { return ''; }
    }
    // ---------- 跨框架（iframe）委派 ----------
    async _fillInFrames() {
      if (typeof FrameAgent === 'undefined' || !IS_TOP) return null;
      let fr = null;
      try { fr = await FrameAgent.fillAll(this.rows); } catch (e) { log.warn('子框架填答异常', e); return null; }
      if (!fr || !fr.total) return null;
      this.fillCount = fr.filled;
      this.cursor = fr.filled;
      this._missed = fr.missed || [];
      this._skipped = [];
      this.retry = 0;
      this.state = State.WAITING;
      const note = fr.missed.length ? '，未完成：' + fr.missed.join('、') : '';
      log.ok('在 ' + fr.frames + ' 个内嵌框架中填答 ' + fr.filled + '/' + fr.total + ' 题（未提交）' + note);
      this._notify('已在内嵌框架中填 ' + fr.filled + '/' + fr.total + ' 题' + note + '，请核对后手动提交');
      try { Session.save(); } catch (e) { /* 忽略 */ }
      return { ok: fr.filled === fr.total, filled: fr.filled, total: fr.total, missed: fr.missed, frames: fr.frames };
    }
    async _submitInFrames() {
      if (typeof FrameAgent === 'undefined' || !IS_TOP) return null;
      let fr = null;
      try { fr = await FrameAgent.submitAll(); } catch (e) { log.warn('子框架提交异常', e); return null; }
      if (!fr || !fr.frames) return null;
      const ok = fr.ok > 0;
      this.state = ok ? State.DONE : State.WAITING;
      if (ok) { try { Session.save(true); } catch (e) { /* 忽略 */ } }
      log[ok ? 'ok' : 'warn']('已在内嵌框架中提交 ' + fr.ok + '/' + fr.frames + ' 个');
      this._notify(ok ? '已在内嵌框架中提交，请核对结果' : '内嵌框架里的提交按钮点击未生效，请手动提交');
      return { ok, frames: fr.frames, submitted: fr.ok };
    }

    async _stepFill() {
      await this.fillOnly();
    }
    // 无题库时的纯 DOM 回退：只做能确定的事，不瞎猜。
    // 依据：页面自身的"正确/错误/答案"标记、隐藏区里的答案文本、选项上的 data-correct 等。
    _domHints(container) {
      const hints = { correctEls: [], answerText: '' };
      if (!container) return hints;
      // 1) 找带“这是正确答案”标记的选项，并把它内部的 input 一并返回，
      //    不要用下标跨容器对位（选项容器与 input 不是同一套下标）
      let opts = [];
      try { opts = [...container.querySelectorAll('.option,[data-o],[data-option],label')]; } catch (e) { opts = []; }
      for (const el of opts) {
        const attrs = ['data-correct', 'data-answer', 'data-right'];
        const hit = attrs.some(a => {
          const v = el.getAttribute(a);
          return v === 'true' || v === '1' || v === 'yes';
        }) || (el.classList && (el.classList.contains('correct') || el.classList.contains('right')));
        if (!hit) continue;
        let inp = null;
        try { inp = el.querySelector('input[type=radio],input[type=checkbox]'); } catch (e) { inp = null; }
        hints.correctEls.push(inp || el);
      }
      // 2) 隐藏元素里的"标准答案/正确答案"
      let all = [];
      try { all = [...container.querySelectorAll('*')]; } catch (e) { all = []; }
      for (const el of all) {
        let txt = '';
        try { txt = String(el.textContent || '').trim(); } catch (e) { txt = ''; }
        if (!txt || txt.length > 300) continue;
        const m = txt.match(/(?:标准答案|正确答案|参考答案|答案)\s*[:：]\s*(.+)$/);
        if (m && m[1]) { hints.answerText = m[1].trim(); break; }
      }
      return hints;
    }
    // 返回 { ok, reason }；完全不触碰提交
    async domFallbackFill() {
      const targets = DomProbe.resolveTargets();
      const groups = (targets.questionGroups || []).filter(g => g.elements && g.elements.length);
      if (!groups.length) return { ok: false, reason: '页面上没有可作答的题目' };
      let done = 0, total = 0, noHint = 0;
      for (const g of groups) {
        total++;
        const hints = this._domHints(g.container);
        if (hints.correctEls.length) {
          for (const el of hints.correctEls) {
            if (!el) continue;
            if (el.type === 'radio' || el.type === 'checkbox') { if (el.checked !== true) await Cursor.tap(el); }
            else { await Cursor.tap(el); }
            await sleep(rand(30, 70));
          }
          done++;
        } else if (hints.answerText) {
          const slots = g.elements.filter(e => e.tagName !== 'SELECT' && e.tagName !== 'BUTTON');
          if (slots.length && await this.setText(slots[0], hints.answerText)) done++;
        } else {
          noHint++;
        }
        await sleep(rand(40, 90));
      }
      log.warn('DOM 回退：' + done + '/' + total + ' 题有可依据的线索，' + noHint + ' 题无任何线索');
      this._notify('无题库，已按页面线索作答 ' + done + '/' + total + ' 题' + (noHint ? '（' + noHint + ' 题无线索，需手填）' : '') + '，请务必核对');
      return { ok: done > 0, done, total, noHint };
    }
    async _stepNext() {
      // 单页试卷不需要翻页；多页由 fillOnly 内部重探处理
      this.state = State.IDLE;
    }
    async _stepSubmit() {
      // 提交已从自动流程中移除，只能由用户点“提交”显式触发
      this.state = State.WAITING;
    }
    _retry(msg, gap) {
      this.retry++;
      log.warn('重试 ' + this.retry + '/' + CONFIG.auto.maxRetry + '：' + (msg || ''));
      if (this.retry > CONFIG.auto.maxRetry) {
        this.state = State.PAUSED;
        this._notify('重试超限，已暂停：' + (msg || ''));
        return;
      }
      this._schedule(gap);
    }
    _notify(msg) {
      if (!msg) return;
      try { if (typeof UI !== 'undefined' && UI.showBanner) UI.showBanner(String(msg)); } catch (e) { /* 忽略 */ }
    }
  }

  /* ============ 手动控制 ============ */
  const Manual = {
    async fillOnce(engine) {
      if (!engine) return;
      engine.state = State.FILLING;
      await engine._stepFill();
    },
    async nextOrSubmit(engine) {
      const t = DomProbe.resolveTargets();
      if (t.nextBtn && isClickable(t.nextBtn)) return Cursor.tap(t.nextBtn);
      if (t.submitBtn && isClickable(t.submitBtn)) return Cursor.tap(t.submitBtn);
    }
  };

  /* ============ 热键 ============ */
  const Hotkey = {
    install(engine) {
      if (window.__WARPX_HOTKEY_KD__) document.removeEventListener('keydown', window.__WARPX_HOTKEY_KD__, true);
      const delay = CONFIG.hotkey.modifierDelay;
      let fillT = null, nextT = null;
      const h = (e) => {
        if (e.repeat) return;
        if (e.key === CONFIG.hotkey.panicKey) { e.preventDefault(); engine.stop(); return; }
        if (e.key === CONFIG.hotkey.toggleAutoKey) {
          e.preventDefault();
          if ([State.IDLE, State.FILLING, State.WAITING, State.NEXTING, State.SUBMITTING].includes(engine.state)) engine.pause();
          else engine.resume();
          return;
        }
        if (isEditableTarget(e)) return;
        const isFill = e.key === CONFIG.hotkey.fillKey;
        const isNext = e.key === CONFIG.hotkey.nextKey;
        if (!isFill && !isNext) { clearTimeout(fillT); clearTimeout(nextT); return; }
        if (e.shiftKey || e.metaKey) return;
        if (isFill) {
          if (fillT) clearTimeout(fillT);
          fillT = setTimeout(() => { fillT = null; Manual.fillOnce(engine); }, delay);
        } else if (isNext) {
          if (nextT) clearTimeout(nextT);
          nextT = setTimeout(() => { nextT = null; Manual.nextOrSubmit(engine); }, delay);
        }
      };
      document.addEventListener('keydown', h, true);
      window.__WARPX_HOTKEY_KD__ = h;
    },
    uninstall() {
      if (window.__WARPX_HOTKEY_KD__) {
        document.removeEventListener('keydown', window.__WARPX_HOTKEY_KD__, true);
        try { delete window.__WARPX_HOTKEY_KD__; } catch (e) { window.__WARPX_HOTKEY_KD__ = null; }
      }
    }
  };

  /* ============ 验证码/人脸检测 ============ */
  const HumanChallengeGuard = {
    observer: null,
    install(engine) {
      const check = () => {
        const sel = [
          'iframe[src*="captcha"]',
          '[class*="captcha"]',
          '[id*="captcha"]',
          '[class*="verify"]',
          '[id*="verify"]',
          'canvas[class*="slider"]',
          'video[class*="face"]'
        ].join(',');
        const el = document.querySelector(sel);
        if (el && isVisible(el)) {
          if (engine.state !== State.PAUSED) {
            engine.pause();
            if (typeof UI !== 'undefined' && UI.showBanner) UI.showBanner('检测到验证码/人脸验证，请手动完成后点击继续');
          }
        }
      };
      this.observer = new MutationObserver(check);
      this.observer.observe(document.documentElement, { childList: true, subtree: true });
      check();
    },
    uninstall() {
      if (this.observer) { try { this.observer.disconnect(); } catch (e) { /* 忽略 */ } this.observer = null; }
    }
  };

  /* ============ 提交 API（HAR 重放 / 自定义请求 / 导出） ============ */
  const FORBIDDEN_HEADERS = new Set([
    'accept-charset','accept-encoding','access-control-request-headers','access-control-request-method',
    'connection','content-length','cookie','cookie2','date','dnt','expect','host','keep-alive',
    'origin','referer','te','trailer','transfer-encoding','upgrade','via'
  ]);

  const HarAPI = {
    _injected: null,

    async _send({ url, method, headers, body, omitBody }) {
      const m = String(method || 'POST').toUpperCase();
      const h = {};
      const src = headers || {};
      for (const k of Object.keys(src)) {
        const v = src[k];
        if (v === undefined || v === null) continue;
        if (FORBIDDEN_HEADERS.has(k.toLowerCase()) || /^sec-/i.test(k) || /^proxy-/i.test(k)) continue;
        h[k] = String(v);
      }
      const hasBody = !omitBody && body !== undefined && body !== null && body !== '' && m !== 'GET' && m !== 'HEAD';
      const hasCT = Object.keys(h).some(k => k.toLowerCase() === 'content-type');
      if (hasBody && typeof body !== 'string' && !hasCT) h['content-type'] = 'application/json';
      const init = { method: m, headers: h, credentials: 'include', cache: 'no-store', redirect: 'follow' };
      if (hasBody) init.body = typeof body === 'string' ? body : JSON.stringify(body);
      const depth = HARRecorder._selfDepth || 0;
      HARRecorder._selfDepth = depth + 1;
      try {
        const res = await fetch(url, init);
        let text = '';
        try { text = await res.text(); } catch (e) { text = ''; }
        return { ok: res.ok, status: res.status, statusText: res.statusText, text: text.slice(0, 4000) };
      } finally {
        HARRecorder._selfDepth = depth;
      }
    },

    // 重放页面最后一次提交请求。注意：重放的只是“你上次提交的内容”——
    // 上次答错了，重放还是错；它不会把错答案变对，也不保证满分。
    // 若请求带一次性 token / 时间戳签名 / 服务端 session 校验，重放会被服务端拒绝。
    // 这里只做“如实重放 + 如实报告”，不绕过任何服务端校验。
    async fullSubmit() {
      const e = HARRecorder.lastSubmitEntry();
      if (!e) return null;
      const req = e.request || {};
      const headers = {};
      (req.headers || []).forEach(x => { if (x && x.name) headers[x.name] = x.value; });
      const body = (req.postData && req.postData.text) || '';
      const tokens = this.detectReplayTokens(req.url || '', headers, body);
      if (tokens.length) {
        log.warn('检测到疑似一次性凭证/签名（' + tokens.join('、') + '）：重放很可能被服务端拒绝，无法也不应绕过。');
      }
      const r = await this._send({ url: req.url, method: req.method || 'POST', headers, body });
      const rejected = this.detectRejection(r);
      if (rejected) {
        log.warn('重放被服务端拒绝：' + rejected + '。这通常是一次性 token/签名/session 校验所致，属预期防护，无法绕过。');
      } else {
        log[r.ok ? 'ok' : 'warn']('重放上次提交', r.status, r.statusText);
      }
      return Object.assign({}, r, { tokens, rejected });
    },

    // 识别请求中疑似“一次性/防重放”的凭证字段（仅提示风险，不做任何绕过）
    detectReplayTokens(url, headers, body) {
      const hits = new Set();
      const KEY_RE = /nonce|token|timestamp|(^|[_-])ts($|[_-])|sign|signature|csrf|xsrf|requestid|request_id|traceid|onecode|captcha/i;
      const scanKV = (k) => { if (KEY_RE.test(String(k))) hits.add(String(k)); };
      try {
        const u = new URL(url, (typeof location !== 'undefined' ? location.href : 'http://localhost'));
        u.searchParams.forEach((v, k) => scanKV(k));
      } catch (e) { /* 忽略 */ }
      for (const k of Object.keys(headers || {})) scanKV(k);
      let data = null;
      if (typeof body === 'string' && body.trim()) { try { data = JSON.parse(body); } catch (e) { data = null; } }
      else if (body && typeof body === 'object') data = body;
      const walk = (node, depth) => {
        if (depth > 5 || !node || typeof node !== 'object') return;
        if (Array.isArray(node)) { for (const v of node) walk(v, depth + 1); return; }
        for (const k of Object.keys(node)) { scanKV(k); if (node[k] && typeof node[k] === 'object') walk(node[k], depth + 1); }
      };
      walk(data, 0);
      return [...hits];
    },

    // 依据 HTTP 状态与响应文案，判断重放是否被服务端拒绝（只报告，不绕过）
    detectRejection(r) {
      if (!r) return null;
      if ([401, 403, 409, 419, 429].includes(r.status)) return 'HTTP ' + r.status + '（鉴权/冲突/限流）';
      const txt = String(r.text || '');
      if (/重复提交|已提交|请勿重复|already\s*submitted|duplicate|token.*(invalid|expired|失效|过期)|(invalid|expired|失效|过期).*token|签名.*(错误|无效|失效)|invalid\s*signature|session.*(expired|invalid|过期|失效)|csrf|nonce/i.test(txt)) {
        return '响应提示凭证失效/重复提交';
      }
      if (!r.ok) return 'HTTP ' + r.status;
      return null;
    },

    async customSend({ url, method, headers, body }) {
      if (!url) return null;
      const r = await this._send({ url, method, headers, body });
      log[r.ok ? 'ok' : 'warn']('自定义请求', r.status, r.statusText);
      return r;
    },

    download() {
      try {
        const data = JSON.stringify(HARRecorder.exportHAR(), null, 2);
        const blob = new Blob([data], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'warpx-' + new Date().toISOString().replace(/[:.]/g, '-') + '.har';
        a.style.display = 'none';
        (document.body || document.documentElement).appendChild(a);
        a.click();
        setTimeout(() => { try { a.remove(); URL.revokeObjectURL(url); } catch (e) { /* 忽略 */ } }, 2000);
        return true;
      } catch (e) {
        log.err('导出 HAR 失败', e);
        return false;
      }
    },

    // 记录从判卷/解析类“响应”中回收的正确答案，供题库缺失时二次利用。
    // sourceLabel 标明来源字段；来源必须是响应体，绝不接收“用户自己提交的作答”。
    _injectAnswers(answers, silent, sourceLabel) {
      const list = Array.isArray(answers) ? answers.slice() : null;
      if (!list || !list.length) return false;
      this._injected = list;
      this._injectedSource = sourceLabel || 'response';
      try { window.__WARPX_ANSWERS__ = list; } catch (e) { /* 忽略 */ }
      store().injectedAnswers = list;
      store().injectedSource = this._injectedSource;
      if (!silent) log.ok('已回收正确答案', list.length + ' 条（来源字段：' + this._injectedSource + '）');
      return true;
    }
  };

  /* ============ 跨框架（iframe）协作 ============ */
  // 场景：题目整块渲染在 iframe 里（内嵌答题器、第三方题库组件），顶层 document 既拿不到题干
  // 也点不到选项；跨域时连 contentDocument 都读不了。内容脚本以 all_frames:true 注入，
  // 所以每个 iframe 里其实也跑着本文件：让子框架当“执行端”，顶层当“指挥端”，
  // 用 postMessage 只传数据（题库行 / 填答结果），不读对方 document，跨域同样成立。
  //
  // 协议：顶层 -> 子框架 { type: FRAME_MSG, id, cmd: ping|fill|submit, ... }
  //       子框架 -> 顶层 { type: FRAME_RES, id, ok, data }
  // 安全：子框架只认 event.source === window.parent；顶层只认自己发过的 id。

  const FRAME_MSG = '__WARPX_FRAME__';
  const FRAME_RES = '__WARPX_FRAME_RES__';

  // 行数据压缩：中文键名太长，且 __idx/__kind/__answer 是不可枚举属性，structured clone 会丢，
  // 所以显式打包成短字段，到了子框架再还原成同一形状的 row 对象。
  const packRows = (rows) => (rows || []).map(r => ({
    no: r['题号'], ty: r['类型'], stem: r['题干'], ans: r['正确答案'],
    idx: Array.isArray(r.__idx) ? r.__idx.slice() : [],
    kind: r.__kind || '',
    text: Array.isArray(r.__answer) ? r.__answer.slice() : (r.__answer == null ? [] : [String(r.__answer)]),
    noAns: !!r.__noAnswer
  }));

  const unpackRows = (list) => (list || []).map(o => {
    const row = { '题号': o.no, '类型': o.ty, '题干': o.stem, '正确答案': o.ans, '答案内容': '', '解析': '' };
    Object.defineProperty(row, '__idx', { value: o.idx || [], enumerable: false, configurable: true });
    Object.defineProperty(row, '__kind', { value: o.kind || '', enumerable: false, configurable: true });
    Object.defineProperty(row, '__answer', { value: o.text || [], enumerable: false, configurable: true });
    Object.defineProperty(row, '__noAnswer', { value: !!o.noAns, enumerable: false, configurable: true });
    return row;
  });

  // ---------- 子框架侧：执行端 ----------
  const FrameWorker = {
    installed: false,
    install() {
      if (this.installed) return;
      this.installed = true;
      try { Cursor.init(); } catch (e) { /* 忽略 */ }
      try { Focus.install(); } catch (e) { /* 忽略 */ }
      window.addEventListener('message', (ev) => {
        if (ev.source !== window.parent) return;
        const d = ev.data;
        if (!d || d.type !== FRAME_MSG || !d.id) return;
        this._handle(d);
      });
      try { document.documentElement.setAttribute('data-warpx-frame', '1'); } catch (e) { /* 忽略 */ }
    },
    _reply(id, ok, data) {
      try { window.parent.postMessage({ type: FRAME_RES, id, ok: !!ok, data: data || null }, '*'); }
      catch (e) { /* 忽略 */ }
    },
    _groups() {
      const t = DomProbe.resolveTargets();
      return (t.questionGroups || []).filter(g => g.elements && g.elements.length);
    },
    async _handle(msg) {
      const id = msg.id;
      try {
        if (msg.cmd === 'ping') {
          const t = DomProbe.resolveTargets();
          this._reply(id, true, {
            groups: (t.questionGroups || []).filter(g => g.elements && g.elements.length).length,
            submit: !!(t.submitBtn && isClickable(t.submitBtn)),
            next: !!(t.nextBtn && isClickable(t.nextBtn)),
            href: String(location.href || '')
          });
          return;
        }
        if (msg.cmd === 'fill') {
          const rows = unpackRows(msg.rows);
          if (!rows.length) { this._reply(id, false, { reason: '空题库' }); return; }
          if (!this._groups().length) { this._reply(id, true, { filled: 0, total: 0, missed: [] }); return; }
          // 复用顶层同一套引擎：身份校验、题干对位、单题页翻页、游标/事件拟真全都不用重写
          const eng = new AutoEngine(rows);
          const res = await eng.fillOnly();
          this._reply(id, !!(res && res.ok), res || null);
          return;
        }
        if (msg.cmd === 'submit') {
          const t = DomProbe.resolveTargets();
          if (!t.submitBtn || !isClickable(t.submitBtn)) { this._reply(id, false, { reason: '无提交按钮' }); return; }
          const eng = new AutoEngine([]);
          const res = await eng.submitNow();
          this._reply(id, !!(res && res.ok), res || null);
          return;
        }
        this._reply(id, false, { reason: 'unknown cmd:' + String(msg.cmd) });
      } catch (e) {
        this._reply(id, false, { reason: String((e && e.message) || e) });
      }
    }
  };

  // ---------- 顶层侧：指挥端 ----------
  const FrameAgent = {
    installed: false,
    _seq: 0,
    _pending: new Map(),
    install() {
      if (this.installed) return;
      this.installed = true;
      window.addEventListener('message', (ev) => {
        const d = ev.data;
        if (!d || d.type !== FRAME_RES || !d.id) return;
        const p = this._pending.get(d.id);
        if (!p) return;
        this._pending.delete(d.id);
        clearTimeout(p.timer);
        p.resolve({ ok: d.ok, data: d.data, source: ev.source });
      });
    },
    // 收集文档内所有可通信的框架（同源继续下钻一层，跨域只拿 contentWindow）
    frames() {
      const out = [];
      const seenDoc = new Set();
      const walk = (doc, depth) => {
        if (!doc || depth > 2 || seenDoc.has(doc)) return;
        seenDoc.add(doc);
        let list = [];
        try { list = [...doc.querySelectorAll('iframe,frame')]; } catch (e) { return; }
        for (const el of list) {
          let w = null;
          try { w = el.contentWindow; } catch (e) { w = null; }
          if (w && out.indexOf(w) < 0) out.push(w);
          try {
            if (w && w.document && w.document.documentElement) walk(w.document, depth + 1);
          } catch (e) { /* 跨域：读不到 document，但这个 contentWindow 依然能收 postMessage */ }
        }
      };
      try { walk(document, 0); } catch (e) { /* 忽略 */ }
      return out;
    },
    ask(win, cmd, payload, timeout) {
      return new Promise((resolve) => {
        const id = 'f' + (++this._seq) + '_' + Date.now().toString(36);
        const timer = setTimeout(() => {
          this._pending.delete(id);
          resolve(null);
        }, timeout || 1500);
        this._pending.set(id, { resolve, timer });
        try {
          win.postMessage(Object.assign({ type: FRAME_MSG, id, cmd }, payload || {}), '*');
        } catch (e) {
          clearTimeout(timer);
          this._pending.delete(id);
          resolve(null);
        }
      });
    },
    async probe(timeout) {
      this.install();
      const wins = this.frames();
      if (!wins.length) return [];
      const res = await Promise.all(wins.map(w => this.ask(w, 'ping', {}, timeout || 1200)));
      const list = [];
      res.forEach((r, i) => { if (r && r.ok && r.data) list.push({ win: wins[i], info: r.data }); });
      return list;
    },
    // 让所有含题目的子框架各自填答；顶层据此汇总
    async fillAll(rows) {
      const list = await this.probe(1200);
      const targets = list.filter(x => x.info.groups > 0);
      if (!targets.length) return null;
      const packed = packRows(rows);
      const results = await Promise.all(targets.map(x => this.ask(x.win, 'fill', { rows: packed }, 90000)));
      let filled = 0, total = 0;
      const missed = [];
      results.forEach((r) => {
        if (!r || !r.data) return;
        filled += r.data.filled || 0;
        total += r.data.total || 0;
        (r.data.missed || []).forEach(m => missed.push(m));
      });
      return { frames: targets.length, filled, total, missed, results };
    },
    async submitAll() {
      const list = await this.probe(1200);
      const targets = list.filter(x => x.info.submit);
      if (!targets.length) return null;
      const results = await Promise.all(targets.map(x => this.ask(x.win, 'submit', {}, 15000)));
      const okCount = results.filter(r => r && r.ok).length;
      return { frames: targets.length, ok: okCount, results };
    },
    // 只给面板/状态用：不填不点，纯统计
    async count() {
      const list = await this.probe(900);
      let groups = 0, submits = 0;
      list.forEach(x => { groups += x.info.groups || 0; if (x.info.submit) submits++; });
      return { frames: list.length, groups, submits };
    }
  };

  /* ============ 跨域会话接续 ============ */
  // 场景：答题站每翻一页就换一个域名。换 origin 后 localStorage 与页面内存全清零，
  // 题库 / 进度 / 提交模板会丢。这里用扩展级 chrome.storage.local（经 bridge 代理，
  // 所有域名共享）做持久化，并用“多特征联合打分”判定新域名页面是否仍是同一场答题，
  // 命中即自动恢复全部内容。
  // 三个安全开关（光标/焦点/反检测）默认皆为“开”，换域后即便本地标记丢失也会自动回到开启态，
  // 因此无需纳入会话持久化。

  // MAIN world 没有 chrome.storage，统一经 bridge 代理读写
  const StoreProxy = {
    _seq: 0, _pending: new Map(), _listening: false,
    _listen() {
      if (this._listening) return;
      this._listening = true;
      window.addEventListener('message', (ev) => {
        if (ev.source !== window || !ev.data || ev.data.type !== 'WARPX_STORE_RESP') return;
        const cb = this._pending.get(ev.data.id);
        if (cb) { this._pending.delete(ev.data.id); cb(ev.data.data); }
      });
    },
    _req(op, key, value, timeoutMs) {
      this._listen();
      return new Promise((resolve) => {
        const id = ++this._seq;
        const done = (d) => { clearTimeout(t); this._pending.delete(id); resolve(d || { ok: false }); };
        const t = setTimeout(() => done({ ok: false, error: 'timeout' }), timeoutMs || 2000);
        this._pending.set(id, done);
        try { window.postMessage({ type: 'WARPX_STORE_REQ', id, op, key, value }, '*'); }
        catch (e) { done({ ok: false, error: 'post' }); }
      });
    },
    get(key, timeoutMs) { return this._req('get', key, undefined, timeoutMs); },
    set(key, value, timeoutMs) { return this._req('set', key, value, timeoutMs); },
    del(key) { return this._req('del', key, undefined); }
  };

  const Session = {
    PREFIX: 'warpx.session.',
    INDEX_KEY: 'warpx.sessions.index',   // 最近若干会话的 key 列表，跨 origin 共享
    MAX_KEEP: 3,                         // 最多留存 3 场（含姓名/班级/题库，少留少暴露）
    TTL_MS: 24 * 3600 * 1000,            // 超过 24h 未更新的会话视为过期：不接续并删除数据
    id: null,
    meta: null,        // { features, origins:[], updatedAt }
    _saveTimer: null,
    _loaded: false,
    _hashStems(list) {
      // djb2 over normalized stems；顺序无关（排序后再算），保证翻页乱序仍得同一指纹
      const norm = (list || []).map(s => String(s || '').replace(/\s+/g, '').toLowerCase()).filter(Boolean).sort();
      if (!norm.length) return '';
      const joined = norm.join('\u0001');
      let h = 5381;
      for (let i = 0; i < joined.length; i++) h = ((h << 5) + h + joined.charCodeAt(i)) | 0;
      return (h >>> 0).toString(16) + '_' + norm.length;
    },
    // 题库指纹按“数组引用 + 长度”缓存：会话保存（600ms 防抖）与 match 打分会反复调用，
    // 每次都对 2000 条题干做排序 + 遍历纯属浪费。
    _stemHashOf(rows) {
      const key = rows || [];
      const c = this._hashCache;
      if (c && c.rows === key && c.len === key.length) return c.hash;
      const hash = this._hashStems(key.map(r => (r && (r['题干'] || r.stem)) || ''));
      this._hashCache = { rows: key, len: key.length, hash };
      return hash;
    },
    // 采集当前页面可用于判定“同一场”的特征
    features() {
      const ft = { count: 0, stemHash: '', name: '', cls: '', title: '', path0: '', refOrigin: '', origin: '' };
      try {
        const rows = (engine && engine.rows) || store().rows || [];
        ft.count = rows.length;
        if (rows.length) ft.stemHash = this._stemHashOf(rows);
      } catch (e) { /* 忽略 */ }
      try {
        const t = DomProbe.resolveTargets();
        ft.name = String((t.studentName && t.studentName.value) || '').trim();
        ft.cls = String((t.className && t.className.value) || '').trim();
      } catch (e) { /* 忽略 */ }
      try { ft.title = String(document.title || '').trim().slice(0, 60); } catch (e) { /* 忽略 */ }
      try { ft.origin = location.origin; } catch (e) { /* 忽略 */ }
      try { ft.path0 = '/' + String(location.pathname || '').split('/').filter(Boolean)[0] || ''; } catch (e) { ft.path0 = ''; }
      try { ft.refOrigin = document.referrer ? new URL(document.referrer).origin : ''; } catch (e) { ft.refOrigin = ''; }
      return ft;
    },
    // 多特征联合打分（“都要”）：强特征 stemHash 一票主导，身份/标题/路径/referrer 链佐证
    // 返回命中分数与明细；阈值由调用处决定。
    score(cur, stored) {
      let sc = 0; const why = [];
      const sf = (stored && stored.features) || {};
      const sOrigins = (stored && stored.origins) || [];
      if (cur.stemHash && sf.stemHash) {
        if (cur.stemHash === sf.stemHash) { sc += 6; why.push('题库指纹一致'); }
        else sc -= 4; // 都有题库却指纹不同：大概率不是同一场
      }
      if (cur.count && sf.count) {
        if (cur.count === sf.count) { sc += 2; why.push('题数一致'); }
        else if (Math.abs(cur.count - sf.count) <= 1) { sc += 1; why.push('题数接近'); }
      }
      if (cur.name && sf.name && cur.name === sf.name) { sc += 3; why.push('姓名一致'); }
      if (cur.cls && sf.cls && cur.cls === sf.cls) { sc += 1; why.push('班级一致'); }
      if (cur.title && sf.title && cur.title === sf.title) { sc += 1; why.push('标题一致'); }
      if (cur.path0 && sf.path0 && cur.path0 === sf.path0) { sc += 1; why.push('路径一致'); }
      // referrer 链：从本场已知域名跳来，或当前 origin 已在场记录里 —— 强佐证
      if (cur.refOrigin && sOrigins.indexOf(cur.refOrigin) >= 0) { sc += 4; why.push('来源域在本场链中'); }
      if (cur.origin && sOrigins.indexOf(cur.origin) >= 0) { sc += 2; why.push('本域已属本场'); }
      return { score: sc, why };
    },
    // 跨域提交 URL 重组：把模板里的旧 origin 换成当前 origin，保留路径与参数
    rebaseUrl(url) {
      try {
        const u = new URL(url);
        if (this.meta && this.meta.origins && this.meta.origins.length && this.meta.origins.indexOf(u.origin) < 0) {
          // 模板记录的 origin 不在本场已知域列表（异常）时不强改，避免拼错目标
        }
        const cur = new URL(location.href);
        if (u.origin !== cur.origin) { u.protocol = cur.protocol; u.host = cur.host; }
        return u.href;
      } catch (e) { return url; }
    },
    // 载入：activate 时异步执行。autoRestore 开→命中即恢复；关→只标记待接续，等用户点“接续本场”
    async load(force) {
      if (this._loaded && !force) return;
      this._loaded = true;
      const m = await this.match();
      if (m.best) {
        if (this.autoRestore || force) this._adopt(m);
        else { this.pending = m; log.info('检测到可接续会话，已按你的设置不自动恢复，点“接续本场”生效'); }
      } else {
        this._newSession(m.cur);
      }
      this.save(true);
      this.syncChip();
    },
    // 扫描存储里最近的会话，返回与当前页特征最匹配的候选（不改动本页状态，供手动/自动复用）
    async match() {
      const idxRes = await StoreProxy.get(this.INDEX_KEY, 2500);
      const index = (idxRes && idxRes.ok && Array.isArray(idxRes.value)) ? idxRes.value : [];
      const cur = this.features();
      const now = Date.now();
      const stale = [];
      let best = null, bestSc = 0, bestKey = null, bestWhy = [];
      for (const key of index) {
        const r = await StoreProxy.get(key, 2500);
        if (!r || !r.ok || !r.value) { stale.push(key); continue; }
        // 过期会话：不接续，连数据带索引一起清掉，缩短姓名/题库在磁盘上的留存时间
        if (r.value.updatedAt && now - r.value.updatedAt > this.TTL_MS) {
          stale.push(key);
          try { StoreProxy.del(key); } catch (e) { /* 忽略 */ }
          continue;
        }
        const s = this.score(cur, r.value);
        // 至少 4 分才认为同一场：单靠“标题+路径一致”=2 分不足以触发，
        // 必须命中题库指纹 / 身份 / referrer 链之一，避免把上一场误接过来。
        if (s.score >= 4 && s.score > bestSc) { bestSc = s.score; best = r.value; bestKey = key; bestWhy = s.why; }
      }
      if (stale.length) {
        try { await StoreProxy.set(this.INDEX_KEY, index.filter(k => stale.indexOf(k) < 0), 2000); } catch (e) { /* 忽略 */ }
      }
      return { best, bestSc, bestKey, bestWhy, cur };
    },
    // 用户手动“接续本场”：强制匹配并恢复
    async manualRestore() {
      const m = await this.match();
      if (!m.best) return { ok: false, reason: '没有匹配到本场记录' };
      this._adopt(m);
      this.save(true);
      this.syncChip();
      return { ok: true, id: this.id, score: m.bestSc, why: m.bestWhy };
    },
    _adopt(m) {
      this.id = String(m.bestKey).replace(this.PREFIX, '');
      this.meta = m.best;
      this.meta.origins = Array.from(new Set((this.meta.origins || []).concat([m.cur.origin, m.cur.refOrigin].filter(Boolean))));
      this.pending = null;
      this.apply(m.best);
      log.ok('已接续跨域会话（' + this.id + '）：匹配分 ' + m.bestSc);
    },
    _newSession(cur) {
      this.id = 's' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
      this.meta = { features: cur, origins: [cur.origin, cur.refOrigin].filter(Boolean), createdAt: Date.now() };
      this.pending = null;
      log.info('未匹配到已有会话，按当前页面新建：' + this.id);
    },
    // 自动接续总开关：默认关。开启后换域命中同一场即自动恢复；关时只标记待接续，等用户点“接续本场”
    autoRestore: false,
    pending: null,
    initAuto() {
      try {
        const v = localStorage.getItem('warpx.session.auto');
        this.autoRestore = (v === '1');   // 未设置 → 默认关
      } catch (e) { /* 忽略 */ }
    },
    setAutoRestore(on) {
      this.autoRestore = !!on;
      try { localStorage.setItem('warpx.session.auto', this.autoRestore ? '1' : '0'); } catch (e) { /* 忽略 */ }
      if (this.autoRestore && this.pending) { this._adopt(this.pending); this.save(true); }
      this.syncChip();
      return this.autoRestore;
    },
    syncChip(root) {
      const p = root || (typeof UI !== 'undefined' && UI.panel);
      if (!p) return;
      const auto = p.querySelector('[data-act="sessionAuto"]');
      if (auto) {
        auto.textContent = '自动接续 ' + (this.autoRestore ? '开' : '关');
        auto.classList.toggle('wx-off', !this.autoRestore);
        auto.title = this.autoRestore
          ? '换域名后命中同一场即自动恢复（当前：开）'
          : '已关闭自动恢复，换域后需点“接续本场”（当前：关）';
      }
    },
    // 把会话数据回填到页面运行态（自动恢复全部）
    apply(data) {
      try {
        if (Array.isArray(data.rows) && data.rows.length) {
          setRows(data.rows);
          if (engine) engine.cursor = Number(data.cursor) || 0;
          if (data.bank) store().bank = data.bank;
          if (data.fields) store().fields = data.fields;
          if (UI.panel) UI.renderTable(data.rows);
        }
        if (data.template) this.injectTemplate(data.template);
        if (data.progress) {
          try { Object.assign(engine || {}, data.progress); } catch (e) { /* 忽略 */ }
        }
      } catch (e) { log.err('会话恢复失败', e); }
    },
    // 恢复提交模板：重组 URL 后放回 HAR 缓冲，使重放/提交信息在新域名仍可用
    injectTemplate(tpl) {
      try {
        if (!tpl || !tpl.url) return;
        const entry = {
          startedDateTime: new Date().toISOString(), time: 0,
          request: {
            method: tpl.method || 'POST', url: this.rebaseUrl(tpl.url), httpVersion: 'HTTP/1.1',
            headers: tpl.headers || [], queryString: HARRecorder._parseQuery(this.rebaseUrl(tpl.url)),
            cookies: [], headersSize: -1, bodySize: (tpl.body || '').length,
            postData: tpl.body ? { mimeType: tpl.mimeType || 'application/json', text: tpl.body } : undefined
          },
          response: { status: 0, statusText: '', headers: [], cookies: [], content: { size: 0, mimeType: '', text: '' } },
          timings: {}, _warpXSelf: true, _rebuilt: true
        };
        const arr = HARRecorder.entries;
        arr.push(entry);
        if (arr.length > CONFIG.har.maxEntries) arr.shift();
        HARRecorder._cachedSubmit = undefined;
        HARRecorder._harMeta.entries = arr;
      } catch (e) { /* 忽略 */ }
    },
    // 采集要持久化的会话快照（裁剪体积：题库上限、模板只留重放必需字段）
    snapshot() {
      const cur = this.features();
      const rows = ((engine && engine.rows) || store().rows || []).slice(0, CONFIG.limits.maxQuestions);
      const last = HARRecorder.lastSubmitEntry && HARRecorder.lastSubmitEntry();
      let template = null;
      if (last && last.request) {
        const h = [];
        (last.request.headers || []).forEach(x => {
          if (!x || !x.name) return;
          const ln = x.name.toLowerCase();
          if (FORBIDDEN_HEADERS.has(ln) || /^sec-/i.test(ln)) return;
          h.push({ name: x.name, value: x.value });
        });
        template = {
          url: last.request.url, method: last.request.method || 'POST',
          headers: h, body: (last.request.postData && last.request.postData.text || '').slice(0, 64 * 1024),
          mimeType: (last.request.postData && last.request.postData.mimeType) || ''
        };
      }
      // 合并特征：保留更早、更强的指纹（新页面若题还没渲染出来，count/stemHash 为空，别覆盖掉旧的强特征）
      const prev = (this.meta && this.meta.features) || {};
      const merged = Object.assign({}, prev, cur);
      if (!cur.stemHash && prev.stemHash) merged.stemHash = prev.stemHash;
      if (!cur.count && prev.count) merged.count = prev.count;
      if (!cur.name && prev.name) merged.name = prev.name;
      const origins = Array.from(new Set((((this.meta && this.meta.origins) || []).concat([cur.origin, cur.refOrigin]).filter(Boolean))));
      this.meta = { features: merged, origins, createdAt: (this.meta && this.meta.createdAt) || Date.now(), updatedAt: Date.now() };
      return {
        id: this.id,
        features: merged, origins,
        rows, bank: store().bank || null, fields: store().fields || null,
        cursor: (engine && engine.cursor) || 0,
        progress: engine ? { state: engine.state, fillCount: engine.fillCount, retry: engine.retry } : null,
        template, updatedAt: Date.now()
      };
    },
    // 写回：debounce，避免每题都写；immediate=true 立即写
    save(immediate) {
      if (!this.id) return;
      if (this._saveTimer) { clearTimeout(this._saveTimer); this._saveTimer = null; }
      const doSave = async () => {
        try {
          const snap = this.snapshot();
          await StoreProxy.set(this.PREFIX + this.id, snap, 3000);
          let idxRes = await StoreProxy.get(this.INDEX_KEY, 2000);
          let index = (idxRes && idxRes.ok && Array.isArray(idxRes.value)) ? idxRes.value : [];
          const key = this.PREFIX + this.id;
          const kept = [key].concat(index.filter(k => k !== key));
          const dropped = kept.slice(this.MAX_KEEP);
          index = kept.slice(0, this.MAX_KEEP);
          await StoreProxy.set(this.INDEX_KEY, index, 2000);
          // 被挤出的会话连数据一起删，不留孤儿副本在磁盘上
          dropped.forEach(k => { try { StoreProxy.del(k); } catch (e) { /* 忽略 */ } });
        } catch (e) { log.warn('会话保存失败', e); }
      };
      if (immediate) { doSave(); return; }
      this._saveTimer = setTimeout(() => { this._saveTimer = null; doSave(); }, 600);
    },
    clear() {
      const id = this.id;
      if (id) {
        try { StoreProxy.del(this.PREFIX + id); } catch (e) { /* 忽略 */ }
        // 从索引移除，避免结束后下次又被匹配到
        (async () => {
          try {
            const r = await StoreProxy.get(this.INDEX_KEY, 2000);
            const index = (r && r.ok && Array.isArray(r.value)) ? r.value : [];
            await StoreProxy.set(this.INDEX_KEY, index.filter(k => k !== this.PREFIX + id), 2000);
          } catch (e) { /* 忽略 */ }
        })();
      }
      this.id = null; this.meta = null; this.pending = null; this._loaded = false;
      this.syncChip();
    },
    state() {
      return {
        id: this.id,
        autoRestore: this.autoRestore,
        pending: !!(this.pending && this.pending.best),
        origins: (this.meta && this.meta.origins) || [],
        updatedAt: (this.meta && this.meta.updatedAt) || 0
      };
    }
  };
  try { Session.initAuto(); } catch (e) { /* 忽略 */ }

  /* ============ 题库检测：DOM + 内联脚本 ============ */
  // 说明：题库既可能挂在 window 上（BankDetector 负责），也可能只写在内联 <script>
  // 里（形如 const questions=[{type:'single',stem:'…',options:[…],answer:[1]}]）。
  // 后者 JSON.parse 解不了，所以这里带一个宽松的 JS 字面量解析器，只解析，不执行。
  const HtmlSource = {
    last: null,

    domHtml() {
      try {
        const dt = (document.doctype && document.doctype.name) ? ('<!DOCTYPE ' + document.doctype.name + '>\n') : '';
        return dt + (document.documentElement ? document.documentElement.outerHTML : '');
      } catch (e) { return ''; }
    },

    fromDom() {
      const out = {
        html: this.domHtml(),
        url: location.href,
        title: (document && document.title) || '',
        takenAt: Date.now()
      };
      this.last = out;
      return out;
    },

    saveText(text, filename, mime) {
      try {
        const blob = new Blob([String(text == null ? '' : text)], { type: mime || 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.style.display = 'none';
        (document.body || document.documentElement).appendChild(a);
        a.click();
        setTimeout(() => { try { a.remove(); URL.revokeObjectURL(url); } catch (e) { /* 忽略 */ } }, 2000);
        return true;
      } catch (e) {
        log.err('下载失败', e);
        return false;
      }
    },

    stamp() {
      return new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    }
  };

  const HtmlAnalyzer = {
    last: null,
    maxScan: 3 * 1024 * 1024,

    _parse(html) {
      try { return new DOMParser().parseFromString(String(html), 'text/html'); }
      catch (e) { return null; }
    },

    _clean(s, max) {
      const t = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
      const n = max || 80;
      return t.length > n ? t.slice(0, n) + '…' : t;
    },

    _size(n) {
      const v = Number(n) || 0;
      if (v >= 1024 * 1024) return (v / 1024 / 1024).toFixed(2) + ' MB';
      if (v >= 1024) return (v / 1024).toFixed(1) + ' KB';
      return v + ' B';
    },

    _hash(html) {
      let h = 5381;
      const s = String(html || '');
      for (let i = 0; i < s.length; i += 1) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
      return (h >>> 0).toString(16);
    },

    // ---------- 结构统计 ----------
    _stats(doc) {
      const n = (sel) => { try { return doc.querySelectorAll(sel).length; } catch (e) { return 0; } };
      let inlineScripts = 0, inlineBytes = 0;
      const scripts = doc.querySelectorAll('script');
      for (const s of scripts) {
        if (!s.getAttribute('src')) { inlineScripts++; inlineBytes += (s.textContent || '').length; }
      }
      return {
        charset: doc.characterSet || '',
        nodes: n('*'),
        scripts: scripts.length,
        inlineScripts: inlineScripts,
        inlineBytes: inlineBytes,
        iframes: n('iframe') + n('frame'),
        forms: n('form'),
        inputs: n('input'),
        radios: n('input[type=radio]'),
        checks: n('input[type=checkbox]'),
        texts: n('input[type=text]') + n('textarea'),
        selects: n('select'),
        hidden: n('input[type=hidden]')
      };
    },

    // ---------- DOM 里的题目结构 ----------
    _domQuestions(doc) {
      const SEL = ['fieldset', '[data-question]', '[data-question-id]', '[data-stem]', '.q', '.question', '.quiz-item', '.problem',
        '.question-item', '.exam-item', '.exam-question', '.quiz-question', '.paper-item', '.subject-item',
        '[class*="question-"]', '[class*="problem-"]', '[class*="topic-"]'].join(',');
      let list = [];
      try { list = [...doc.querySelectorAll(SEL)]; } catch (e) { list = []; }
      const samples = [];
      let withOptions = 0;
      for (let i = 0; i < list.length && i < 400; i++) {
        const c = list[i];
        let opts = [];
        try {
          opts = [...c.querySelectorAll('input[type=radio],input[type=checkbox],[role=radio],[role=checkbox],[role=option],.option,[data-o],[data-option],.opt,[data-opt],.answer-item,label')];
          // label 常包住 input，去掉被其他命中元素包含的重复项
          opts = opts.filter(o => !opts.some(x => x !== o && x.contains && x.contains(o)));
        } catch (e) { opts = []; }
        const meaningful = opts.filter(o => String(o.textContent || o.value || '').trim());
        if (meaningful.length >= 2) withOptions++;
        if (samples.length < 3 && meaningful.length >= 2) {
          let head = null;
          try { head = c.querySelector('h1,h2,h3,h4,legend,.stem,.title,[class*="stem"],[class*="title"]'); } catch (e) { head = null; }
          samples.push({
            stem: this._clean((head && head.textContent) || c.textContent, 76),
            options: meaningful.slice(0, 6).map(o => this._clean(o.textContent || o.value, 20)).filter(Boolean)
          });
        }
      }
      return { count: list.length, withOptions: withOptions, samples: samples };
    },

    // ---------- 内联脚本：严格 JSON ----------
    _matchPair(text, start, max) {
      const open = text[start];
      const close = open === '{' ? '}' : ']';
      let depth = 0, inStr = false, esc = false;
      for (let i = start; i < max; i++) {
        const c = text[i];
        if (inStr) {
          if (esc) esc = false;
          else if (c === '\\') esc = true;
          else if (c === '"') inStr = false;
          continue;
        }
        if (c === '"') { inStr = true; continue; }
        if (c === open) depth++;
        else if (c === close) { depth--; if (!depth) return i; }
      }
      return -1;
    },

    _scanJson(text, limit) {
      const out = [];
      const max = Math.min(text.length, this.maxScan);
      let i = 0, tried = 0;
      while (i < max && out.length < limit && tried < limit * 6) {
        const a = text.indexOf('{', i);
        const b = text.indexOf('[', i);
        let start = -1;
        if (a < 0) start = b;
        else if (b < 0) start = a;
        else start = Math.min(a, b);
        if (start < 0) break;
        tried++;
        const head = text.slice(start, start + 48);
        if (!/^\{\s*"/.test(head) && !/^\[\s*\{/.test(head) && !/^\[\s*"/.test(head)) { i = start + 1; continue; }
        const end = this._matchPair(text, start, max);
        if (end < 0) { i = start + 1; continue; }
        let val = null;
        try { val = JSON.parse(text.slice(start, end + 1)); } catch (e) { val = null; }
        if (val && typeof val === 'object') out.push({ value: val, at: start });
        i = end + 1;
      }
      return out;
    },

    // ---------- 内联脚本：宽松 JS 字面量 ----------
    // 只做"读"，不执行任何代码：支持单/双引号、无引号 key、数字数组、true/false/null。
    _jsValue(text, start, limit) {
      let i = start;
      const skip = () => {
        while (i < limit) {
          const c = text[i];
          if (c === ' ' || c === '\n' || c === '\r' || c === '\t') { i++; continue; }
          if (c === '/' && text[i + 1] === '/') { const e = text.indexOf('\n', i); i = e < 0 ? limit : e + 1; continue; }
          if (c === '/' && text[i + 1] === '*') { const e = text.indexOf('*/', i + 2); i = e < 0 ? limit : e + 2; continue; }
          break;
        }
      };
      const str = () => {
        const q = text[i++];
        let out = '';
        while (i < limit) {
          const c = text[i];
          if (c === '\\') {
            const n = text[i + 1];
            if (n === 'u') {
              const code = parseInt(text.slice(i + 2, i + 6), 16);
              out += isNaN(code) ? '' : String.fromCharCode(code);
              i += 6; continue;
            }
            out += (n === 'n' ? '\n' : n === 't' ? '\t' : n === 'r' ? '\r' : n);
            i += 2; continue;
          }
          if (c === q) { i++; return out; }
          if (q === '`' && c === '$' && text[i + 1] === '{') return null;
          out += c; i++;
        }
        return null;
      };
      const value = (depth) => {
        if (depth > 8) return undefined;
        skip();
        const c = text[i];
        if (c === '{') {
          i++; const obj = {}; skip();
          if (text[i] === '}') { i++; return obj; }
          for (;;) {
            skip();
            let key;
            if (text[i] === '"' || text[i] === "'" || text[i] === '`') key = str();
            else {
              const s0 = i;
              while (i < limit && /[A-Za-z0-9_$]/.test(text[i])) i++;
              key = text.slice(s0, i);
            }
            if (key === null || !key) return undefined;
            skip();
            if (text[i] !== ':') return undefined;
            i++;
            const v = value(depth + 1);
            if (v === undefined) return undefined;
            obj[key] = v;
            skip();
            if (text[i] === ',') { i++; skip(); if (text[i] === '}') { i++; return obj; } continue; }
            if (text[i] === '}') { i++; return obj; }
            return undefined;
          }
        }
        if (c === '[') {
          i++; const arr = []; skip();
          if (text[i] === ']') { i++; return arr; }
          for (;;) {
            const v = value(depth + 1);
            if (v === undefined) return undefined;
            arr.push(v);
            skip();
            if (text[i] === ',') { i++; skip(); if (text[i] === ']') { i++; return arr; } continue; }
            if (text[i] === ']') { i++; return arr; }
            return undefined;
          }
        }
        if (c === '"' || c === "'" || c === '`') return str();
        if (/[-0-9]/.test(c)) {
          const s0 = i;
          while (i < limit && /[-+0-9.eE]/.test(text[i])) i++;
          const num = Number(text.slice(s0, i));
          return isNaN(num) ? undefined : num;
        }
        const m = /^(true|false|null)/.exec(text.slice(i, i + 6));
        if (m) {
          i += m[1].length;
          if (m[1] === 'true') return true;
          if (m[1] === 'false') return false;
          return null;
        }
        return undefined;
      };
      const v = value(0);
      return v === undefined ? null : { value: v, end: i };
    },

    _jsBanks(text, where) {
      const out = [];
      const RE = /(?:^|[{,\[])\s*["']?(?:stem|questionStem|questionTitle|question|subject|problem|topic|timu|questionContent|questionText)["']?\s*:\s*["'`]/g;
      let m, tried = 0;
      while ((m = RE.exec(text)) && tried < 12 && out.length < 3) {
        tried++;
        const starts = [];
        const a = text.lastIndexOf('[', m.index);
        if (a >= 0 && m.index - a < 600) starts.push(a);
        const o = text.lastIndexOf('{', m.index);
        if (o >= 0 && m.index - o < 600) starts.push(o);
        for (const s of starts) {
          const parsed = this._jsValue(text, s, Math.min(text.length, s + 400000));
          if (!parsed) continue;
          const hit = this._scoreAll(parsed.value, where + '@' + s);
          if (hit) { out.push(hit); break; }
        }
      }
      // 赋值式题库：var questions = [...] / window.questionList = [...]，不依赖字段名出现
      const ASSIGN_RE = /(?:\b(?:var|let|const)\s+|\bwindow\.\s*)(?:questions?|questionList|questionArr|questionBank|examQuestions|topicList|timuList|tiku|tiKu|bank)\w*\s*=\s*(?=[\[{])/gi;
      let am, aTried = 0;
      while ((am = ASSIGN_RE.exec(text)) && aTried < 8 && out.length < 5) {
        aTried++;
        const s = am.index + am[0].length;
        const parsed = this._jsValue(text, s, Math.min(text.length, s + 400000));
        if (!parsed) continue;
        const hit = this._scoreAll(parsed.value, where + '@' + s);
        if (hit) out.push(hit);
      }
      return out;
    },

    _scoreAll(val, where) {
      const cands = [];
      const visit = (node, path, depth) => {
        if (!node || typeof node !== 'object' || depth > 3 || cands.length > 8) return;
        if (Array.isArray(node)) {
          const s = scoreArray(node);
          if (s) {
            cands.push({
              count: node.length, fields: s.fields, hitRate: s.hitRate, answerRate: s.answerRate,
              answered: !!(s.fields && (s.fields.answer || s.fields.answerFromOptionFlag)),
              path: path || where, data: node
            });
          }
          for (let i = 0; i < Math.min(node.length, 2); i++) visit(node[i], path + '[' + i + ']', depth + 1);
          return;
        }
        const f = analyzeQuestion(node);
        if (f) {
          cands.push({
            count: 1, fields: f, hitRate: 1, answerRate: f.answer ? 1 : 0,
            answered: !!(f.answer || f.answerFromOptionFlag), path: path || where, data: node
          });
        }
        let keys = [];
        try { keys = Object.keys(node).slice(0, 24); } catch (e) { return; }
        for (const k of keys) {
          const v = node[k];
          if (v && typeof v === 'object') visit(v, path ? path + '.' + k : k, depth + 1);
        }
      };
      visit(val, where, 0);
      if (!cands.length) return null;
      cands.sort((x, y) => (y.answered - x.answered) || (y.answerRate - x.answerRate) || (y.count - x.count));
      return cands[0];
    },

    _inlineData(doc) {
      const blocks = [];
      const seen = new Set();
      let scanned = 0;
      let scripts = [];
      try { scripts = [...doc.querySelectorAll('script')]; } catch (e) { scripts = []; }
      const push = (hit) => {
        if (!hit || !hit.data) return;
        const f = hit.fields || {};
        const key = [hit.count, hit.answered ? 1 : 0, f.stem, f.options, f.answer].join('|');
        if (seen.has(key)) return;
        seen.add(key);
        blocks.push(hit);
      };
      for (let i = 0; i < scripts.length && blocks.length < 6; i++) {
        if (scanned >= this.maxScan) break;
        const s = scripts[i];
        if (s.getAttribute('src')) continue;
        const text = s.textContent || '';
        if (!text.trim()) continue;
        scanned += text.length;
        const type = (s.getAttribute('type') || '').toLowerCase();
        const id = s.id || '';
        if (type.indexOf('json') >= 0 || id === '__NEXT_DATA__') {
          let v = null;
          try { v = JSON.parse(text.slice(0, 800000)); } catch (e) { v = null; }
          if (v) push(this._scoreAll(v, 'script#' + i + (type ? '(' + type + ')' : '')));
          continue;
        }
        for (const c of this._scanJson(text, 20)) {
          push(this._scoreAll(c.value, 'script#' + i + '@' + c.at));
          if (blocks.length >= 6) break;
        }
        if (blocks.length < 6) {
          for (const hit of this._jsBanks(text, 'script#' + i)) {
            push(hit);
            if (blocks.length >= 6) break;
          }
        }
        // JSON.parse('…')：题库以转义字符串形式内嵌，先按 JS 字符串字面量读出再 JSON.parse
        if (blocks.length < 6) {
          const PRE = /JSON\.parse\(\s*(?=["'`])/g;
          let pm, pTried = 0;
          while ((pm = PRE.exec(text)) && pTried < 4 && blocks.length < 6) {
            pTried++;
            const q = pm.index + pm[0].length;
            const parsed = this._jsValue(text, q, Math.min(text.length, q + 800000));
            if (!parsed || typeof parsed.value !== 'string') continue;
            let v = null;
            try { v = JSON.parse(parsed.value); } catch (e) { v = null; }
            if (v && typeof v === 'object') push(this._scoreAll(v, 'script#' + i + '(JSON.parse)'));
          }
        }
        // atob('…')：base64 内嵌题库，解码后按 UTF-8 还原再扫 JSON
        if (blocks.length < 6 && typeof atob === 'function') {
          const B64_RE = /atob\(\s*["']([A-Za-z0-9+/=]{60,})["']\s*\)/g;
          let bm, bTried = 0;
          while ((bm = B64_RE.exec(text)) && bTried < 2 && blocks.length < 6) {
            bTried++;
            let decoded = '';
            try {
              const bin = atob(bm[1]);
              try { decoded = decodeURIComponent(escape(bin)); } catch (e) { decoded = bin; }
            } catch (e) { continue; }
            for (const c of this._scanJson(decoded, 6)) {
              push(this._scoreAll(c.value, 'script#' + i + '(atob)'));
              if (blocks.length >= 6) break;
            }
          }
        }
      }
      blocks.sort((a, b) => (b.answered - a.answered) || (b.answerRate - a.answerRate) || (b.count - a.count));
      // 同一份题库常被"数组整体"和"数组里单个对象"各命中一次，只保留成段的那个
      const main = blocks.filter(b => b.count > 1);
      return { blocks: (main.length ? main : blocks).slice(0, 6), scanned: scanned };
    },

    // ---------- 页面自带的答案线索 ----------
    _hiddenAnswers(doc) {
      const out = { hiddenFields: [], elements: 0, samples: [] };
      let hidden = [];
      try { hidden = [...doc.querySelectorAll('input[type=hidden]')].slice(0, 300); } catch (e) { hidden = []; }
      for (const el of hidden) {
        const name = el.getAttribute('name') || el.id || '';
        if (/answer|correct|right|key|score|result|grade|judge|daan|zhengque/i.test(name)) {
          out.hiddenFields.push(name + '=' + this._clean(el.getAttribute('value') || '', 24));
        }
      }
      let hits = [];
      try {
        hits = [...doc.querySelectorAll('[data-correct],[data-answer],[data-right],[data-key],[data-ans],[data-correct-answer],[data-right-answer],[correct],[answer],[is-correct]')].slice(0, 60);
      } catch (e) { hits = []; }
      out.elements = hits.length;
      out.samples = hits.slice(0, 5).map(el => {
        const tag = (el.tagName || '').toLowerCase();
        const v = el.getAttribute('data-correct') !== null ? el.getAttribute('data-correct')
          : el.getAttribute('data-answer') !== null ? el.getAttribute('data-answer')
          : el.getAttribute('answer') !== null ? el.getAttribute('answer') : '';
        return tag + (v ? '[=' + this._clean(v, 16) + ']' : '');
      });
      return out;
    },

    // win: 可选，{ count, path } —— 由 window 扫描先一步找到的题库，报告里标出来
    analyze(src, win) {
      if (!src || !src.html) return null;
      const html = String(src.html);
      const doc = this._parse(html);
      if (!doc) return null;

      const stats = this._stats(doc);
      const dom = this._domQuestions(doc);
      const inline = this._inlineData(doc);
      const hides = this._hiddenAnswers(doc);

      const libs = inline.blocks.filter(b => b.answered && b.data);
      const best = inline.blocks[0] || null;
      const rep = {
        url: src.url || location.href,
        title: src.title || (doc.title || ''),
        bytes: html.length,
        hash: this._hash(html),
        stats: stats, dom: dom, inline: inline, hides: hides,
        takenAt: src.takenAt || Date.now(),
        win: win || null,
        bank: libs.length ? libs[0].data : null,
        bankFields: libs.length ? libs[0].fields : null,
        findings: {
          libraryCount: libs.length,
          best: best,
          questionCount: Math.max(dom.count, best ? best.count : 0)
        }
      };
      rep.text = this.toText(rep);
      this.last = rep;
      return rep;
    },

    toText(rep) {
      const L = [];
      const d = new Date(rep.takenAt || Date.now());
      const p2 = (n) => (n < 10 ? '0' + n : '' + n);
      const when = d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + ' ' +
        p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':' + p2(d.getSeconds());
      const s = rep.stats;

      L.push('warpX · 题库检测  ' + when);
      L.push('页面  ' + (rep.title || '(无标题)'));
      L.push('地址  ' + rep.url);
      L.push('结构  ' + s.nodes + ' 节点 · 脚本 ' + s.scripts + '（内联 ' + s.inlineScripts + '，' + this._size(s.inlineBytes) + '）· iframe ' + s.iframes);

      L.push('');
      L.push('【答题结构】');
      L.push('题目容器 ' + rep.dom.count + ' 个（含 2 个以上选项的 ' + rep.dom.withOptions + ' 个）· ' +
        '单选 ' + s.radios + ' / 复选 ' + s.checks + ' / 文本 ' + s.texts + ' / 下拉 ' + s.selects);
      if (rep.dom.samples.length) {
        rep.dom.samples.forEach((q, i) => {
          L.push('  ' + (i + 1) + '. ' + (q.stem || '(题干为空)'));
          if (q.options.length) L.push('     选项：' + q.options.join(' | '));
        });
      } else {
        L.push('  DOM 里没有可直接抽出的题目（可能分题渲染、在 iframe 或自定义组件里）');
      }

      L.push('');
      L.push('【内联脚本题库】');
      if (rep.inline.blocks.length) {
        rep.inline.blocks.forEach((b) => {
          const f = b.fields || {};
          L.push('· ' + b.path + '：' + b.count + ' 条 · 命中 ' + b.hitRate.toFixed(2) +
            ' · 含答案 ' + b.answerRate.toFixed(2) +
            ' · stem=' + (f.stem || '-') + ', options=' + (f.options || '-') +
            ', answer=' + (f.answer || (f.answerFromOptionFlag ? '(选项内标记)' : '-')));
        });
      } else {
        L.push('未解析出题库：内联脚本里没有可读的题目数组（题库可能在接口响应里，用 HAR 分析）');
      }

      L.push('');
      L.push('【题库来源】');
      if (rep.win) L.push('· 窗口对象：' + rep.win.count + ' 题（' + rep.win.path + '）');
      if (rep.bank && rep.findings.best) L.push('· 内联脚本：' + rep.findings.best.count + ' 条（' + rep.findings.best.path + '）');
      if (!rep.win && !rep.bank) L.push('· 两路都没有可用题库');

      L.push('');
      L.push('【页面答案线索】');
      if (rep.hides.hiddenFields.length) L.push('隐藏字段 ' + rep.hides.hiddenFields.length + ' 个：' + rep.hides.hiddenFields.slice(0, 6).join(' , '));
      if (rep.hides.elements) L.push('带答案属性的元素 ' + rep.hides.elements + ' 个' + (rep.hides.samples.length ? '：' + rep.hides.samples.join(' , ') : ''));
      if (!rep.hides.hiddenFields.length && !rep.hides.elements) L.push('未发现（答案更可能在判卷接口里）');

      L.push('');
      L.push('【结论】');
      const f = rep.findings;
      if (rep.win) {
        L.push('· 已使用窗口对象题库 ' + rep.win.count + ' 题（' + rep.win.path + '），可直接填答');
      }
      if (rep.bank && f.best) {
        L.push('· 内联脚本命中题库 ' + f.libraryCount + ' 段，最多 ' + f.best.count + ' 条（含答案）' +
          (rep.win ? '，作为备用' : '，可直接用于填答'));
        L.push('· 字段：' + ['stem=' + ((f.best.fields || {}).stem || '-'),
          'options=' + ((f.best.fields || {}).options || '-'),
          'answer=' + ((f.best.fields || {}).answer || '(选项内标记)')].join(' , '));
      } else if (rep.win) {
        // 窗口对象已够用，这里不再提接口
      } else if (rep.inline.blocks.length) {
        L.push('· 内联脚本里只有题干+选项，没有答案字段，不能当题库用');
        L.push('· 下一步：完整提交一次后点“HAR分析”，从判卷响应里找答案');
      } else {
        L.push('· 没找到可用题库：题目大概率来自 XHR/fetch 接口');
        L.push('· 下一步：点“HAR分析”，或在接口返回后再点“检测题库”');
      }
      if (!rep.dom.count) L.push('· DOM 未识别到题目容器：多为 SPA 逐题渲染或题目在闭包/iframe 内');
      if (s.iframes) L.push('· 页面含 ' + s.iframes + ' 个 iframe：跨域部分读不到，需要直接打开 iframe 地址再检测');
      L.push('');
      L.push('说明：只在本机读取页面结构，不上传任何数据；结果请自行核对。');
      return L.join('\n');
    },

    downloadReport() {
      if (!this.last) return false;
      const name = 'warpx-dom-check-' + HtmlSource.stamp() + '.txt';
      return HtmlSource.saveText(this.last.text, name, 'text/plain;charset=utf-8');
    }
  };

  /* ============ 图形界面 ============ */
  const UI_STYLE_ID = 'warpx-ui-style';
  const UI_CSS = `
#warpx-panel,
#warpx-panel * { box-sizing: border-box; }

#warpx-panel {
  --wx-alpha: .7;
  --wx-line: rgba(70, 88, 114, .85);
  --wx-line-soft: rgba(48, 60, 80, .9);
  --wx-bg-0: #0b0f18;
  --wx-bg-1: #131926;
  --wx-bg-2: #1a2230;
  --wx-text: #e6edf3;
  --wx-dim: #93a1b3;
  --wx-accent: #6cb2ff;
  --wx-ok: #37c08a;
  --wx-warn: #e0a63c;
  --wx-err: #ee7382;
  --wx-radius: .55em;
  position: fixed;
  z-index: 2147483647;
  display: none;
  flex-direction: column;
  margin: 0;
  padding: 0;
  overflow: hidden;
  container-type: inline-size;
  background:
    radial-gradient(120% 90% at 100% 0%, rgba(61, 126, 232, .18), transparent 62%),
    rgba(20, 24, 36, var(--wx-alpha));
  backdrop-filter: blur(6px);
  color: var(--wx-text);
  border: 1px solid var(--wx-line);
  border-radius: var(--wx-radius);
  box-shadow: 0 .6em 2em rgba(0, 0, 0, .45), inset 0 1px 0 rgba(255, 255, 255, .04);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif;
  font-size: var(--wx-fs, 12px);
  line-height: 1.5;
  text-align: left;
  font-synthesis: none;
  -webkit-text-size-adjust: 100%;
  opacity: 0;
  transform: translateY(-12px) scale(.96);
  transform-origin: top right;
  transition: opacity .2s ease, transform .24s cubic-bezier(.2, .7, .3, 1), border-radius .2s ease;
}
#warpx-panel.wx-open { opacity: 1; transform: none; }
#warpx-panel.wx-animating {
  transition: opacity .16s ease,
    transform .18s cubic-bezier(.2, .7, .3, 1),
    width .18s ease, height .18s ease, left .18s ease, top .18s ease,
    border-radius .2s ease;
}
#warpx-panel.wx-dragging,
#warpx-panel.wx-resizing { user-select: none; -webkit-user-select: none; transition: none; }
#warpx-panel.wx-resizing,
#warpx-panel.wx-resizing * { cursor: inherit !important; }

#warpx-panel .wx-header {
  flex: 0 0 auto;
  padding: .42em .45em .3em .7em;
  background: rgba(255, 255, 255, .035);
  border-bottom: 1px solid var(--wx-line-soft);
  cursor: move;
  touch-action: none;
  user-select: none;
}
#warpx-panel .wx-head-row { display: flex; align-items: center; gap: .4em; min-width: 0; }
#warpx-panel .wx-title {
  flex: 0 0 auto;
  color: var(--wx-accent);
  font-weight: 700;
  letter-spacing: .01em;
  white-space: nowrap;
}
#warpx-panel .wx-ver { color: var(--wx-dim); font-weight: 600; font-size: .78em; margin-left: .2em; }
#warpx-panel .wx-acts {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-wrap: nowrap;
  justify-content: flex-end;
  gap: .25em;
}
#warpx-panel .wx-acts button {
  flex: 0 0 auto;
  padding: .1em .5em;
  font-size: .88em;
  min-height: 1.8em;
  border-radius: 999px;
}
#warpx-panel .wx-acts button[data-act="start"] {
  background: rgba(61, 126, 232, .2);
  border-color: rgba(108, 178, 255, .5);
  color: #dbeaff;
  font-weight: 600;
}
#warpx-panel .wx-acts button[data-act="start"]:hover:not(:disabled) { background: rgba(61, 126, 232, .34); }
#warpx-panel .wx-acts button[data-act="submit"] { color: #ffe3b8; border-color: rgba(224, 166, 60, .38); }
#warpx-panel .wx-acts button[data-act="pause"],
#warpx-panel .wx-acts button[data-act="reset"] { color: #9fb0c4; background: rgba(255, 255, 255, .03); }
#warpx-panel .wx-acts.wx-tight button { padding: .08em .36em; font-size: .84em; }
#warpx-panel .wx-acts.wx-tight2 button { padding: .04em .22em; font-size: .78em; }
#warpx-panel .wx-disc-row { margin-top: .22em; min-width: 0; }
#warpx-panel .wx-disc {
  display: block;
  min-width: 0;
  color: #61707f;
  font-size: .72em;
  line-height: 1.35;
  white-space: normal;
  overflow-wrap: anywhere;
}
#warpx-panel .wx-ico {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.7em;
  height: 1.7em;
  padding: 0;
  background: transparent;
  border: 1px solid transparent;
  border-radius: .4em;
  color: var(--wx-dim);
  font-size: .95em;
  line-height: 1;
  cursor: pointer;
}
#warpx-panel .wx-ico:hover:not(:disabled) { background: rgba(124, 196, 255, .12); border-color: rgba(124, 196, 255, .3); color: #cfe7ff; }
#warpx-panel .wx-close {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.7em;
  height: 1.7em;
  border-radius: .4em;
  cursor: pointer;
  color: var(--wx-dim);
  line-height: 1;
}
#warpx-panel .wx-close:hover { background: rgba(238, 115, 130, .14); color: var(--wx-err); }

/* 最小化：缩成一条小长条 */
#warpx-panel .wx-mini { display: none; align-items: center; gap: .4em; min-width: 0; }
#warpx-panel .wx-mini-dot {
  flex: 0 0 auto;
  width: .5em;
  height: .5em;
  border-radius: 50%;
  background: #1b9b73;
  box-shadow: 0 0 0 0 rgba(27, 155, 115, .55);
  animation: wx-pulse 2s ease-out infinite;
}
@keyframes wx-pulse {
  0% { box-shadow: 0 0 0 0 rgba(27, 155, 115, .55); }
  70% { box-shadow: 0 0 0 .5em rgba(27, 155, 115, 0); }
  100% { box-shadow: 0 0 0 0 rgba(27, 155, 115, 0); }
}
#warpx-panel .wx-mini-text {
  flex: 1 1 auto;
  min-width: 0;
  color: #b4c0cf;
  font-size: .9em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
#warpx-panel.wx-minimized { border-radius: 999px; }
#warpx-panel.wx-minimized .wx-head-row,
#warpx-panel.wx-minimized .wx-disc-row,
#warpx-panel.wx-minimized .wx-body,
#warpx-panel.wx-minimized .wx-dock,
#warpx-panel.wx-minimized .wx-grip { display: none; }
#warpx-panel.wx-minimized .wx-header { border-bottom: none; padding: .3em .55em; }
#warpx-panel.wx-minimized .wx-mini { display: flex; }

#warpx-panel .wx-body { flex: 1 1 auto; min-height: 0; display: flex; padding: .5em .55em; }
#warpx-panel .wx-cols { flex: 1 1 auto; min-width: 0; min-height: 0; display: flex; gap: .55em; }

#warpx-panel .wx-left {
  flex: 0 1 42%;
  min-width: 0;
  max-width: 22em;
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: rgba(9, 12, 19, .55);
  border: 1px solid var(--wx-line-soft);
  border-radius: var(--wx-radius);
  overflow: hidden;
}
#warpx-panel .wx-left-title {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: .3em;
  padding: .32em .5em;
  color: #cfe3ff;
  font-weight: 600;
  font-size: .92em;
  white-space: nowrap;
  border-bottom: 1px solid var(--wx-line-soft);
  background: rgba(255, 255, 255, .03);
}
#warpx-panel .wx-count {
  min-width: 1.9em;
  padding: 0 .35em;
  border-radius: 999px;
  background: rgba(108, 178, 255, .16);
  color: var(--wx-accent);
  font-weight: 700;
  font-size: .86em;
  text-align: center;
}
#warpx-panel .wx-table-wrap { flex: 1 1 auto; min-height: 0; overflow: auto; }
#warpx-panel .wx-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  min-height: 4em;
  padding: .6em;
  color: #6b7a8c;
  font-size: .92em;
}
/* 固定表格布局：列宽由 CSS 定死，题干列吃掉剩余宽度。
   原来是 auto 布局 + 答案列 max-width:7.5em，面板一窄题干列会被挤成一字一行 */
#warpx-panel .wx-table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: .9em; }
#warpx-panel .wx-table th:nth-child(1),
#warpx-panel .wx-table td:nth-child(1) { width: 2.6em; }
#warpx-panel .wx-table th:nth-child(3),
#warpx-panel .wx-table td:nth-child(3) { width: 6.5em; }
#warpx-panel .wx-table thead th {
  position: sticky;
  top: 0;
  z-index: 1;
  background: #182030;
  padding: .3em .45em;
  text-align: left;
  border-bottom: 1px solid var(--wx-line);
  font-weight: 600;
  font-size: .86em;
  letter-spacing: .02em;
  color: #a9b8ca;
  white-space: nowrap;
}
#warpx-panel .wx-table td { padding: .28em .45em; border-bottom: 1px solid rgba(30, 38, 51, .75); vertical-align: top; word-break: break-word; }
#warpx-panel .wx-table tbody tr:nth-child(even) { background: rgba(255, 255, 255, .02); }
#warpx-panel .wx-table tbody tr:hover { background: rgba(108, 178, 255, .07); }
#warpx-panel .wx-table td:first-child { color: var(--wx-dim); text-align: right; white-space: nowrap; }
#warpx-panel .wx-table th:last-child,
#warpx-panel .wx-table td:last-child { color: var(--wx-ok); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

#warpx-panel .wx-right { flex: 1 1 0; min-width: 0; min-height: 0; display: flex; flex-direction: column; }
#warpx-panel .wx-scroll { flex: 1 1 auto; min-height: 0; overflow: auto; padding-right: .3em; overscroll-behavior: contain; }
#warpx-panel .wx-scroll::-webkit-scrollbar,
#warpx-panel .wx-table-wrap::-webkit-scrollbar { width: 8px; height: 8px; }
#warpx-panel .wx-scroll::-webkit-scrollbar-thumb,
#warpx-panel .wx-table-wrap::-webkit-scrollbar-thumb { background: rgba(124, 196, 255, .25); border-radius: 4px; }
#warpx-panel .wx-scroll::-webkit-scrollbar-track,
#warpx-panel .wx-table-wrap::-webkit-scrollbar-track { background: transparent; }

/* 状态条：用 auto-fit 网格，宽度不够时整体换行且每格等宽，
   避免原来 flex-wrap 把「HAR 23」单独挤到第二行做孤行 */
#warpx-panel .wx-status {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(5.6em, 1fr));
  gap: .28em;
  font-size: .9em;
  margin-bottom: .25em;
}
#warpx-panel .wx-status > span {
  display: inline-flex;
  align-items: baseline;
  justify-content: space-between;
  gap: .35em;
  min-width: 0;
  padding: .1em .5em;
  border-radius: 999px;
  background: rgba(255, 255, 255, .04);
  border: 1px solid var(--wx-line-soft);
  color: var(--wx-dim);
  white-space: nowrap;
  overflow: hidden;
}
#warpx-panel .wx-status b { color: var(--wx-text); font-weight: 600; font-variant-numeric: tabular-nums; min-width: 0; overflow: hidden; text-overflow: ellipsis; }

#warpx-panel .wx-section {
  margin-top: .45em;
  padding: .42em .5em;
  min-width: 0;
  background: rgba(255, 255, 255, .022);
  border: 1px solid var(--wx-line-soft);
  border-radius: var(--wx-radius);
}
#warpx-panel .wx-section-head { display: flex; align-items: center; justify-content: space-between; gap: .5em; cursor: pointer; }
#warpx-panel .wx-section-title { color: #cfe3ff; font-weight: 600; font-size: .95em; }
#warpx-panel .wx-toggle {
  cursor: pointer;
  color: var(--wx-accent);
  font-size: .84em;
  white-space: nowrap;
  padding: .05em .45em;
  border-radius: 999px;
  background: rgba(108, 178, 255, .1);
}
#warpx-panel .wx-toggle:hover { background: rgba(108, 178, 255, .2); }
#warpx-panel .wx-info { color: var(--wx-dim); font-size: .88em; margin: .2em 0 .1em; word-break: break-all; }
#warpx-panel .wx-muted { color: var(--wx-dim); font-size: .88em; margin-top: .25em; }

#warpx-panel .wx-field { margin-top: .35em; min-width: 0; }
#warpx-panel .wx-group { margin-top: .45em; min-width: 0; }
#warpx-panel .wx-group-title { font-size: .9em; color: var(--wx-accent); border-bottom: 1px dashed var(--wx-line-soft); padding-bottom: .1em; word-break: break-all; }
#warpx-panel .wx-label { display: block; font-size: .88em; color: #a9b8ca; margin-top: .3em; word-break: break-all; }
#warpx-panel .wx-input,
#warpx-panel .wx-textarea {
  width: 100%;
  min-width: 0;
  background: var(--wx-bg-0);
  color: var(--wx-text);
  border: 1px solid var(--wx-line-soft);
  border-radius: .45em;
  padding: .3em .45em;
  font-family: ui-monospace, Consolas, monospace;
  font-size: .9em;
  line-height: 1.4;
  transition: border-color .15s, box-shadow .15s;
}
#warpx-panel .wx-textarea { height: 4.5em; resize: vertical; }
#warpx-panel .wx-input:hover,
#warpx-panel .wx-textarea:hover { border-color: var(--wx-line); }
#warpx-panel .wx-input:focus,
#warpx-panel .wx-textarea:focus { outline: none; border-color: #3d7ee8; box-shadow: 0 0 0 2px rgba(61, 126, 232, .28); }
#warpx-panel .wx-hint-note { color: #7b8a9c; font-size: .8em; line-height: 1.45; margin: .1em 0 .35em; word-break: break-word; }
#warpx-panel .wx-check { display: flex; align-items: center; gap: .35em; font-size: .88em; color: #a9b8ca; margin-top: .5em; cursor: pointer; }
#warpx-panel .wx-check input { margin: 0; accent-color: #3d7ee8; }
#warpx-panel .wx-hints-fields .wx-input { margin-bottom: .1em; }

/* 通知条移到面板根部（滚动区之外、dock 之上）：始终可见，不再被滚动区裁掉半截 */
#warpx-panel .wx-banner {
  flex: 0 0 auto;
  margin: 0 .55em .35em;
  padding: .4em .5em;
  border-radius: .45em;
  background: #4a2b2b;
  border: 1px solid #6b3b3b;
  color: #ffd166;
  font-size: .9em;
  display: flex;
  align-items: center;
  gap: .5em;
  flex-wrap: wrap;
}
#warpx-panel .wx-banner button { padding: .15em .55em; font-size: .95em; border-color: #6b3b3b; background: #5a3333; color: #ffd166; }

#warpx-panel button {
  font-family: inherit;
  font-size: 1em;
  line-height: 1.35;
  color: var(--wx-text);
  background: var(--wx-bg-2);
  border: 1px solid var(--wx-line-soft);
  border-radius: .45em;
  padding: .34em .7em;
  cursor: pointer;
  min-width: 0;
  max-width: 100%;
  white-space: normal;
  overflow-wrap: anywhere;
  transition: background .15s, border-color .15s, color .15s, transform .06s;
}
#warpx-panel button:hover:not(:disabled) { background: #263244; border-color: #4f7fc4; }
#warpx-panel button:active:not(:disabled) { transform: translateY(1px); }
#warpx-panel button:focus-visible { outline: 2px solid rgba(108, 178, 255, .7); outline-offset: 1px; }
#warpx-panel button:disabled { opacity: .45; cursor: not-allowed; }

#warpx-panel .wx-dock {
  flex: 0 0 auto;
  padding: .4em .55em .5em;
  border-top: 1px solid var(--wx-line);
  background: linear-gradient(180deg, rgba(11, 15, 24, .68), rgba(11, 15, 24, .96));
  display: flex;
  flex-direction: column;
  gap: .35em;
}
#warpx-panel .wx-dock-line {
  flex: 0 0 auto;
  display: flex;
  align-items: flex-start;
  gap: .4em;
  min-width: 0;
  font-size: .84em;
  color: #8fa0b3;
}
#warpx-panel .wx-dock-line span[data-har-state] { min-width: 0; word-break: break-word; }
#warpx-panel .wx-dock-acts { display: flex; flex-wrap: wrap; align-items: center; gap: .28em; }
#warpx-panel .wx-dock-main { display: grid; grid-template-columns: 1fr 1fr; gap: .35em; }
#warpx-panel .wx-chip {
  padding: .12em .6em;
  font-size: .84em;
  border-radius: 999px;
  background: rgba(255, 255, 255, .045);
  border-color: var(--wx-line-soft);
  color: #a9b8ca;
}
#warpx-panel .wx-chip:hover:not(:disabled) { color: #dbeaff; background: rgba(108, 178, 255, .14); border-color: rgba(108, 178, 255, .45); }
#warpx-panel .wx-chip.wx-off { opacity: .5; }
#warpx-panel .wx-html-acts { display: flex; flex-wrap: wrap; gap: .3em; margin: .1em 0 .35em; }
#warpx-panel .wx-html-acts .wx-chip { flex: 1 1 auto; white-space: nowrap; }
#warpx-panel .wx-report {
  margin: 0;
  padding: .45em .55em;
  max-height: min(14em, 42vh);
  overflow: auto;
  background: var(--wx-bg-0);
  border: 1px solid var(--wx-line-soft);
  border-radius: .45em;
  color: #a9b8ca;
  font-family: ui-monospace, Consolas, monospace;
  font-size: .78em;
  line-height: 1.55;
  white-space: pre-wrap;
  word-break: break-word;
  overscroll-behavior: contain;
}
#warpx-panel .wx-dot {
  flex: 0 0 auto;
  width: .55em;
  height: .55em;
  margin-top: .42em;
  border-radius: 50%;
  background: #607089;
  box-shadow: 0 0 0 .18em rgba(96, 112, 137, .14);
}
#warpx-panel .wx-dot.ready { background: var(--wx-accent); box-shadow: 0 0 0 .18em rgba(108, 178, 255, .16); }
#warpx-panel .wx-dot.ok { background: var(--wx-ok); box-shadow: 0 0 0 .18em rgba(55, 192, 138, .18); }
#warpx-panel .wx-dot.err { background: var(--wx-err); box-shadow: 0 0 0 .18em rgba(238, 115, 130, .18); }
#warpx-panel .wx-dot.busy { background: var(--wx-warn); box-shadow: 0 0 0 .18em rgba(224, 166, 60, .18); }
#warpx-panel .wx-btn { flex: 0 0 auto; display: block; width: 100%; text-align: center; font-weight: 600; }
#warpx-panel .wx-primary {
  background: linear-gradient(180deg, #4a86ea, #3a72d0);
  border-color: #4f89e8;
  color: #fff;
}
#warpx-panel .wx-primary:hover:not(:disabled) {
  background: linear-gradient(180deg, #5a93f3, #4480da);
  border-color: #629bef;
}
#warpx-panel .wx-success {
  background: linear-gradient(180deg, #24ac80, #18886a);
  border-color: #2bb98c;
  color: #fff;
}
#warpx-panel .wx-success:hover:not(:disabled) {
  background: linear-gradient(180deg, #2cbb8d, #1c9576);
  border-color: #34c897;
}

#warpx-panel .wx-grip { position: absolute; z-index: 30; background: transparent; touch-action: none; }
#warpx-panel .wx-grip-n { top: 0; left: 10px; right: 10px; height: 6px; cursor: ns-resize; }
#warpx-panel .wx-grip-s { bottom: 0; left: 10px; right: 10px; height: 6px; cursor: ns-resize; }
#warpx-panel .wx-grip-e { right: 0; top: 10px; bottom: 10px; width: 6px; cursor: ew-resize; }
#warpx-panel .wx-grip-w { left: 0; top: 10px; bottom: 10px; width: 6px; cursor: ew-resize; }
#warpx-panel .wx-grip-ne,
#warpx-panel .wx-grip-nw,
#warpx-panel .wx-grip-se,
#warpx-panel .wx-grip-sw { width: 13px; height: 13px; }
#warpx-panel .wx-grip-ne { top: 0; right: 0; cursor: nesw-resize; }
#warpx-panel .wx-grip-nw { top: 0; left: 0; cursor: nwse-resize; }
#warpx-panel .wx-grip-se { bottom: 0; right: 0; cursor: nwse-resize; }
#warpx-panel .wx-grip-sw { bottom: 0; left: 0; cursor: nesw-resize; }
#warpx-panel .wx-grip-se::after,
#warpx-panel .wx-grip-sw::after {
  content: "";
  position: absolute;
  width: 6px;
  height: 6px;
  border-right: 2px solid rgba(124, 196, 255, .5);
  border-bottom: 2px solid rgba(124, 196, 255, .5);
}
#warpx-panel .wx-grip-se::after { right: 2px; bottom: 2px; }
#warpx-panel .wx-grip-sw::after { left: 2px; bottom: 2px; border-right: none; border-left: 2px solid rgba(124, 196, 255, .5); }
#warpx-panel .wx-grip-ne::after,
#warpx-panel .wx-grip-nw::after {
  content: "";
  position: absolute;
  width: 6px;
  height: 6px;
  border-right: 2px solid rgba(124, 196, 255, .5);
  border-top: 2px solid rgba(124, 196, 255, .5);
}
#warpx-panel .wx-grip-ne::after { right: 2px; top: 2px; }
#warpx-panel .wx-grip-nw::after { left: 2px; top: 2px; border-right: none; border-left: 2px solid rgba(124, 196, 255, .5); }

/* 面板自己被拖窄时的降级：按容器宽度，不按视口 */
@media (prefers-reduced-motion: reduce) {
  #warpx-panel,
  #warpx-panel * { animation: none !important; transition: none !important; }
}
`;

  // 容器查询单独一张 style：老解析器不支持时只丢窄面板降级，不会连累整张样式表
  const UI_CQ_ID = 'warpx-ui-cq';
  const UI_CQ_CSS = `
@container (max-width: 40em) {
  #warpx-panel .wx-cols { flex-direction: column; }
  #warpx-panel .wx-left { flex: 0 0 auto; max-width: none; max-height: 42%; min-height: 5.5em; }
  #warpx-panel .wx-acts button { padding: .1em .38em; font-size: .82em; }
  #warpx-panel .wx-status { font-size: .84em; grid-template-columns: repeat(auto-fit, minmax(5em, 1fr)); }
}
@container (max-width: 30em) {
  /* 极窄时状态条排成 2×2，避免四项硬挤一行后每项都被截成“状…” */
  #warpx-panel .wx-status { grid-template-columns: 1fr 1fr; }
}
@container (max-width: 24em) {
  #warpx-panel .wx-dock-main { grid-template-columns: 1fr; }
  #warpx-panel .wx-ver { display: none; }
  #warpx-panel .wx-disc { display: none; }
}
`;

  const UI = {
    panel: null,
    visible: false,
    advancedVisible: false,
    hintsVisible: false,
    htmlVisible: false,
    _htmlReportText: '',
    _hints: { name: '', score: '', ref: '', count: '', strict: false },
    opacity: CONFIG.ui.opacity || 0.7,
    minFontSize: 10,
    maxFontSize: 16,
    _fs: 12,
    _minW: 250,
    _minH: 140,
    _fitRaf: 0,
    _arrangeRaf: 0,
    _userSized: false,
    _minimized: false,
    _restoreRect: null,
    _morphing: false,
    _morphT: 0,
    _morphInT: 0,
    _noGrow: false,
    _suppressClickUntil: 0,
    _fitting: false,
    _busy: false,
    _sending: false,
    _lastReplayAt: 0,
    _lastEntrySig: '',
    _entryRef: undefined,
    _fieldReg: [],
    _lastTpl: null,
    _rawBody: '',
    _harAnalyzed: false,
    _harCandidateCount: 0,
    _dockState: { kind: 'idle', text: 'HAR 未捕获提交请求' },
    _dockManualUntil: 0,
    _dockRendered: '',
    _tableShown: false,
    _engine: null,
    _poll: 0,
    _onViewport: null,

    /* ---------- 挂载 ---------- */
    mount(engine) {
      if (this.panel) return;
      if (!document.body && !document.documentElement) return;
      this._engine = engine;
      this._lastEntrySig = '';
      this._entryRef = undefined;
      this._injectStyle();

      const vw = window.innerWidth || document.documentElement.clientWidth || 1024;
      const vh = window.innerHeight || document.documentElement.clientHeight || 768;
      const initW = Math.max(240, Math.min(Math.round(vw * 0.62), vw - 16));
      const initH = Math.max(200, Math.min(Math.round(vh * 0.62), vh - 16));

      const p = document.createElement('div');
      p.id = 'warpx-panel';
      p.setAttribute('role', 'dialog');
      p.setAttribute('aria-label', 'warpX 控制面板');
      p.style.setProperty('--wx-alpha', String(this.opacity || .7));
      p.style.width = initW + 'px';
      p.style.height = initH + 'px';
      p.style.left = Math.max(8, vw - initW - 12) + 'px';
      p.style.top = '12px';
      p.style.right = 'auto';
      p.style.bottom = 'auto';
      p.innerHTML = this._template();

      (document.body || document.documentElement).appendChild(p);
      this.panel = p;

      this._bind(p, engine);
      Focus.watchPanel(p);
      Cursor.syncChip(p);
      FocusGuard.syncChip(p);
      Stealth.syncChip(p);
      Session.syncChip(p);
      NetGuard.syncChip(p);
      this._installDrag(p);
      this._installResize(p);
      this._installViewportWatch();
      this._observeSize();

      this.renderBodyFields(null);
      this.renderTable(engine ? engine.rows : []);
      // 面板收起后不再刷新：show() 里会立刻补一次 update()，中间省掉每秒 2.5 次的 DOM 读写
      this._poll = setInterval(() => { if (this.visible) this.update(this._engine); }, 400);
      this.update(this._engine);
      this._scheduleArrange();
    },

    _injectStyle() {
      if (document.getElementById(UI_STYLE_ID)) return;
      const st = document.createElement('style');
      st.id = UI_STYLE_ID;
      st.textContent = UI_CSS;
      (document.head || document.documentElement).appendChild(st);
      const hasCQ = !!(window.CSS && CSS.supports && CSS.supports('container-type: inline-size'));
      if (hasCQ && !document.getElementById(UI_CQ_ID)) {
        const cq = document.createElement('style');
        cq.id = UI_CQ_ID;
        cq.textContent = UI_CQ_CSS;
        (document.head || document.documentElement).appendChild(cq);
      }
    },

    _template() {
      const v = escapeHtml(CONFIG.version);
      return `
<div class="wx-header" data-drag>
  <div class="wx-head-row">
    <b class="wx-title">warpX <span class="wx-ver">v${v}</span></b>
    <span class="wx-acts" data-acts>
      <button data-act="start" title="按题库填答，不提交">填答</button>
      <button data-act="submit" title="填完后提交试卷">提交</button>
      <button data-act="pause" title="暂停自动填答">暂停</button>
      <button data-act="reset" title="重置答题进度">重置</button>
    </span>
    <button class="wx-ico" data-min title="最小化为小长条">—</button>
    <span class="wx-close" data-close title="隐藏面板">✕</span>
  </div>
  <div class="wx-disc-row">
    <span class="wx-disc" data-disc title="本工具仅供个人学习与自测使用，请勿用于考试作弊等违规用途；分析结果请自行核对">仅用于自测学习，请勿违规使用，结果请自行核对</span>
  </div>
  <div class="wx-mini" data-mini>
    <span class="wx-mini-dot"></span>
    <span class="wx-mini-text">warpX运行中</span>
    <button class="wx-ico" data-restore title="展开面板">⤢</button>
  </div>
</div>
<div class="wx-body">
  <div class="wx-cols">
    <div class="wx-left">
      <div class="wx-left-title">题库 <span class="wx-count" data-bank-count>0</span></div>
      <div class="wx-table-wrap">
        <div class="wx-empty" data-table-empty>暂无题库</div>
        <table data-table class="wx-table" style="display:none">
          <thead><tr><th>#</th><th>题干</th><th>答案</th></tr></thead>
          <tbody data-table-body></tbody>
        </table>
      </div>
    </div>
    <div class="wx-right">
      <div class="wx-scroll" data-scroll>
        <div class="wx-status">
          <span>状态 <b data-state>idle</b></span>
          <span>进度 <b data-progress>0 / 0</b></span>
          <span>填充 <b data-fill>0</b></span>
          <span>HAR <b data-har>0</b></span>
        </div>
        <div class="wx-section">
          <div class="wx-section-head">
            <span class="wx-section-title">分析线索（可选）</span>
            <span class="wx-toggle" data-hints-toggle>展开 ▾</span>
          </div>
          <div class="wx-adv wx-hints-fields" data-hints-fields style="display:none">
            <div class="wx-hint-note">填本人已知信息，仅用于过滤与排序已有记录，不联网。</div>
            <label class="wx-label">姓名 / 考生</label>
            <input class="wx-input" id="warpx-h-name" name="warpx-h-name" autocomplete="off" data-h-name placeholder="例如：张三">
            <label class="wx-label">已知得分</label>
            <input class="wx-input" id="warpx-h-score" name="warpx-h-score" autocomplete="off" data-h-score placeholder="例如：85，用于锁定对应的判卷响应">
            <label class="wx-label">班级 / 学号 / 考试名（可选）</label>
            <input class="wx-input" id="warpx-h-ref" name="warpx-h-ref" autocomplete="off" data-h-ref placeholder="例如：高二(3)班 / 20230101">
            <label class="wx-label">预期题目数量（可选）</label>
            <input class="wx-input" id="warpx-h-count" name="warpx-h-count" autocomplete="off" data-h-count placeholder="例如：15">
            <label class="wx-check"><input type="checkbox" id="warpx-h-strict" name="warpx-h-strict" data-h-strict> 严格模式：只保留命中线索的记录</label>
          </div>
        </div>
        <div class="wx-section">
          <div class="wx-section-head">
            <span class="wx-section-title">题库检测</span>
            <span class="wx-toggle" data-html-toggle>展开 ▾</span>
          </div>
          <div class="wx-adv" data-html-fields style="display:none">
            <div class="wx-html-acts">
              <button data-act="htmlAnalyze" class="wx-chip" title="按顺序扫窗口对象、题目容器与内联脚本，解析出题库">检测题库</button>
              <button data-act="htmlReport" class="wx-chip" title="下载上一次的检测报告">导出报告</button>
            </div>
            <pre class="wx-report" data-html-report>尚未检测</pre>
          </div>
        </div>
        <div class="wx-section">
          <div class="wx-section-head">
            <span class="wx-section-title">手动答案（自制卷）</span>
            <span class="wx-toggle" data-manual-toggle>展开 ▾</span>
          </div>
          <div class="wx-adv" data-manual-fields style="display:none">
            <div class="wx-hint-note">页面不下发答案的自制卷：按题目顺序每行一个答案。选择填 A 或 ABD；判断填 对/错（默认 A=对 B=错）；填空填文本，多空用 | 分隔；留空该行跳过。</div>
            <textarea class="wx-textarea" id="warpx-manual-answers" name="warpx-manual-answers" autocomplete="off" data-manual-answers placeholder="A&#10;56|34|汉&#10;自建试卷的答案……"></textarea>
            <div class="wx-html-acts">
              <button data-act="manualBank" class="wx-chip" title="把每行答案与页面题目列表按顺序配对，生成题库">按题目列表生成题库</button>
            </div>
            <div class="wx-muted" data-manual-info>尚未生成</div>
          </div>
        </div>
        <div class="wx-section">
          <div class="wx-section-head">
            <span class="wx-section-title">请求拦截</span>
            <span class="wx-toggle" data-ng-toggle>展开 ▾</span>
          </div>
          <div class="wx-adv" data-ng-fields style="display:none">
            <div class="wx-hint-note">开启后命中规则的请求不会发出，页面收到假 200 空响应；在此分析请求体，「放行」才真正发送并记录真实响应。页面跳转/链接导航拦不住。</div>
            <label class="wx-label">拦截范围</label>
            <select class="wx-input" id="warpx-ng-mode" name="warpx-ng-mode" autocomplete="off" data-ng-mode>
              <option value="post">仅写类请求（POST/PUT/DELETE/PATCH）</option>
              <option value="all">全部 fetch / XHR 请求</option>
              <option value="match">仅关键词匹配</option>
            </select>
            <input class="wx-input" id="warpx-ng-match" name="warpx-ng-match" autocomplete="off" data-ng-match placeholder="关键词或 /正则/，匹配 URL 与请求体">
            <label class="wx-label">假响应体（被拦时页面收到的内容）</label>
            <input class="wx-input" id="warpx-ng-fake" name="warpx-ng-fake" autocomplete="off" data-ng-fake placeholder="{}" title="站点校验业务码报错（如 Business Error: code=undefined）时，改成站点期望的格式，如 {&quot;code&quot;:1}">
            <div class="wx-muted" data-ng-count>未开启</div>
            <div data-ng-list></div>
            <pre class="wx-report" data-ng-report>点拦截条目的「分析」查看详情</pre>
          </div>
        </div>
        <div class="wx-section">
          <div class="wx-section-title">重放上次提交</div>
          <div class="wx-info" data-full-info>等待抓取提交请求…</div>
        </div>
        <div class="wx-section">
          <div class="wx-section-head">
            <span class="wx-section-title">自定义请求</span>
            <span class="wx-toggle" data-adv-toggle>高级 ▾</span>
          </div>
          <div class="wx-simple" data-simple-fields></div>
          <div class="wx-adv" data-adv-fields style="display:none">
            <label class="wx-label">URL</label>
            <input class="wx-input" id="warpx-f-url" name="warpx-f-url" autocomplete="off" data-f-url disabled>
            <label class="wx-label">Method</label>
            <input class="wx-input" id="warpx-f-method" name="warpx-f-method" autocomplete="off" data-f-method disabled>
            <label class="wx-label">Headers (JSON)</label>
            <textarea class="wx-textarea" id="warpx-f-headers" name="warpx-f-headers" autocomplete="off" data-f-headers disabled></textarea>
          </div>
        </div>
      </div>
    </div>
  </div>
</div>
<div class="wx-banner" data-banner style="display:none">
  <span data-banner-text></span>
  <button data-act="resume">继续</button>
</div>
<div class="wx-dock">
  <div class="wx-dock-line"><span class="wx-dot" data-har-dot></span><span data-har-state>HAR 未捕获提交请求</span></div>
  <div class="wx-dock-line"><span class="wx-dot" style="background:#8a93a6"></span><span data-session-state>会话 未接续</span></div>
  <div class="wx-dock-acts">
    <button data-act="harAnalyze" class="wx-chip" title="解析已捕获的 HAR">HAR分析</button>
    <button data-act="harExport" class="wx-chip" title="导出已捕获的 HAR 文件">导出</button>
    <button data-act="cursorToggle" class="wx-chip" title="点击/输入补齐指针与键盘事件链">光标模拟 开</button>
    <button data-act="focusGuardToggle" class="wx-chip" title="覆写 hasFocus/visibilityState，页面始终认为自己有焦点">焦点保持 开</button>
    <button data-act="stealthToggle" class="wx-chip" title="抹除 isTrusted/webdriver/toString 等自动化痕迹">反检测 开</button>
    <button data-act="netGuardToggle" class="wx-chip wx-off" title="开启后命中规则的请求不发出去，留在面板分析">请求拦截 关</button>
    <button data-act="sessionAuto" class="wx-chip wx-off" title="换域名后是否自动接续同一场答题（默认关，需手动点“接续本场”）">自动接续 关</button>
    <button data-act="sessionMatch" class="wx-chip" title="立即匹配并恢复同一场答题（题库/进度/提交模板）">接续本场</button>
    <button data-act="sessionEnd" class="wx-chip" title="结束并清除当前会话记录">结束本场</button>
  </div>
  <div class="wx-dock-main">
    <button data-act="fullSubmit" class="wx-btn wx-primary" disabled title="原样重发你上次提交的请求；不保证正确答案，带一次性 token/签名时会被服务端拒绝">重放上次提交</button>
    <button data-act="customSend" class="wx-btn wx-success" disabled>发送自定义请求</button>
  </div>
</div>
<div class="wx-grip wx-grip-n" data-r="n"></div>
<div class="wx-grip wx-grip-s" data-r="s"></div>
<div class="wx-grip wx-grip-e" data-r="e"></div>
<div class="wx-grip wx-grip-w" data-r="w"></div>
<div class="wx-grip wx-grip-ne" data-r="ne"></div>
<div class="wx-grip wx-grip-nw" data-r="nw"></div>
<div class="wx-grip wx-grip-se" data-r="se"></div>
<div class="wx-grip wx-grip-sw" data-r="sw"></div>`;
    },

    _bind(p, engine) {
      const close = p.querySelector('[data-close]');
      if (close) close.addEventListener('click', (e) => { e.stopPropagation(); this.hide(); });

      const minBtn = p.querySelector('[data-min]');
      if (minBtn) minBtn.addEventListener('click', (e) => { e.stopPropagation(); this.minimize(); });
      const restoreBtn = p.querySelector('[data-restore]');
      if (restoreBtn) restoreBtn.addEventListener('click', (e) => { e.stopPropagation(); this.restore(); });

      const advToggle = p.querySelector('[data-adv-toggle]');
      if (advToggle) advToggle.addEventListener('click', () => this._toggleAdvanced());

      const hintsToggle = p.querySelector('[data-hints-toggle]');
      if (hintsToggle) hintsToggle.addEventListener('click', () => this._toggleHints());

      const htmlToggle = p.querySelector('[data-html-toggle]');
      if (htmlToggle) htmlToggle.addEventListener('click', () => this._toggleHtml());

      const manualToggle = p.querySelector('[data-manual-toggle]');
      if (manualToggle) manualToggle.addEventListener('click', () => this._toggleManual());

      const ngToggle = p.querySelector('[data-ng-toggle]');
      if (ngToggle) ngToggle.addEventListener('click', () => this._toggleNg());
      const ngMode = p.querySelector('[data-ng-mode]');
      if (ngMode) {
        ngMode.value = NetGuard.mode;
        ngMode.addEventListener('change', () => {
          NetGuard.setMode(ngMode.value);
          this._setDock('ok', '拦截范围：' + (ngMode.value === 'post' ? '仅写类请求' : ngMode.value === 'all' ? '全部请求' : '关键词匹配'), true);
        });
      }
      const ngMatch = p.querySelector('[data-ng-match]');
      if (ngMatch) {
        ngMatch.value = NetGuard.match;
        ngMatch.addEventListener('input', () => NetGuard.setMatch(ngMatch.value));
      }
      const ngFake = p.querySelector('[data-ng-fake]');
      if (ngFake) {
        ngFake.value = NetGuard.fakeBody;
        ngFake.addEventListener('input', () => NetGuard.setFakeBody(ngFake.value));
      }
      const ngList = p.querySelector('[data-ng-list]');
      if (ngList) ngList.addEventListener('click', async (e) => {
        const btn = e.target && e.target.closest ? e.target.closest('button') : null;
        if (!btn) return;
        e.preventDefault(); e.stopPropagation();
        const id = btn.dataset.ngAnalyze || btn.dataset.ngRelease || btn.dataset.ngDrop;
        if (!id) return;
        const pre = p.querySelector('[data-ng-report]');
        if (btn.dataset.ngAnalyze) {
          if (pre) pre.textContent = NetGuard.analyze(id);
          this._revealField(pre);
        } else if (btn.dataset.ngRelease) {
          this._setDock('busy', '正在放行请求…', true);
          const r = await NetGuard.release(id);
          if (pre) pre.textContent = NetGuard.analyze(id);
          this._setDock(r.ok ? 'ok' : 'err', r.ok ? ('已放行，HTTP ' + r.status + '（真实响应已记入 HAR）') : ('放行失败：' + r.reason), true);
          this.renderNetList();
        } else if (btn.dataset.ngDrop) {
          NetGuard.drop(id);
          this.renderNetList();
          this._setDock('idle', '已丢弃该拦截请求', true);
        }
      });

      // 整行标题可点，不必精准点“展开”：点在控件或折叠按钮上时交给各自的处理
      [['[data-hints-toggle]', () => this._toggleHints()],
       ['[data-html-toggle]', () => this._toggleHtml()],
       ['[data-manual-toggle]', () => this._toggleManual()],
       ['[data-ng-toggle]', () => this._toggleNg()],
       ['[data-adv-toggle]', () => this._toggleAdvanced()]].forEach(([sel, fn]) => {
        const t = p.querySelector(sel);
        const head = t && t.closest ? t.closest('.wx-section-head') : null;
        if (!head) return;
        head.addEventListener('click', (e) => {
          const tg = e.target;
          if (tg && tg.closest && tg.closest('button,a,input,textarea,select,[data-hints-toggle],[data-html-toggle],[data-manual-toggle],[data-ng-toggle],[data-adv-toggle]')) return;
          fn();
        });
      });

      // 线索输入实时同步到 UI._hints 与 CONFIG.har.hints（后者供 _scan 判定题数）
      [['[data-h-name]', 'name'], ['[data-h-score]', 'score'], ['[data-h-ref]', 'ref'], ['[data-h-count]', 'count']]
        .forEach(([sel, key]) => {
          const el = p.querySelector(sel);
          if (el) el.addEventListener('input', () => { this._hints[key] = el.value; this._syncHints(); });
        });
      const strictEl = p.querySelector('[data-h-strict]');
      if (strictEl) strictEl.addEventListener('change', () => { this._hints.strict = !!strictEl.checked; this._syncHints(); });

      p.querySelectorAll('[data-act]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (Date.now() < (this._suppressClickUntil || 0)) return; // 刚拖动过面板，忽略这次点击
          this._onAct(btn.dataset.act, engine);
        });
      });

      ['[data-f-url]', '[data-f-method]', '[data-f-headers]'].forEach(sel => {
        const el = p.querySelector(sel);
        if (el) el.addEventListener('input', () => { el.dataset.touched = '1'; });
      });

      // 把已有线索配置回填到面板（支持 __WARPX_CONFIG__ 预设）
      this._applyHintsToDOM();

      // 面板内交互不冒泡到页面，避免页面快捷键/滚轮干扰
      p.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true });
      p.addEventListener('keydown', (e) => e.stopPropagation());
      p.addEventListener('mousedown', (e) => e.stopPropagation());
    },

    _toggleAdvanced() {
      if (!this.panel) return;
      this.advancedVisible = !this.advancedVisible;
      const adv = this.panel.querySelector('[data-adv-fields]');
      const t = this.panel.querySelector('[data-adv-toggle]');
      if (adv) adv.style.display = this.advancedVisible ? 'block' : 'none';
      if (t) t.textContent = this.advancedVisible ? '高级 ▴' : '高级 ▾';
      this._noGrow = true;
      if (adv && this.advancedVisible) this._revealField(adv.querySelector('input,textarea,select') || adv);
    },

    _toggleHints() {
      if (!this.panel) return;
      this.hintsVisible = !this.hintsVisible;
      const f = this.panel.querySelector('[data-hints-fields]');
      const t = this.panel.querySelector('[data-hints-toggle]');
      if (f) f.style.display = this.hintsVisible ? 'block' : 'none';
      if (t) t.textContent = this.hintsVisible ? '收起 ▴' : '展开 ▾';
      // 展开后只把面板滚到第一个输入框，不把整个面板拉高
      this._noGrow = true;
      if (f && this.hintsVisible) this._revealField(this.panel.querySelector('[data-h-name]'));
    },

    // 把面板滚动区挪到某个元素，让它落在可视区顶部附近
    _revealField(el) {
      const p = this.panel;
      if (!p || !el) return;
      const sc = p.querySelector('[data-scroll]');
      if (!sc || !el.getBoundingClientRect) return;
      const delta = el.getBoundingClientRect().top - sc.getBoundingClientRect().top;
      const target = Math.max(0, sc.scrollTop + delta - 8);
      try {
        if (sc.scrollTo) sc.scrollTo({ top: target, behavior: 'smooth' });
        else sc.scrollTop = target;
      } catch (e) { sc.scrollTop = target; }
    },

    /* ---------- 题库检测（唯一入口） ---------- */
    _toggleHtml() {
      if (!this.panel) return;
      this.htmlVisible = !this.htmlVisible;
      const f = this.panel.querySelector('[data-html-fields]');
      const t = this.panel.querySelector('[data-html-toggle]');
      if (f) f.style.display = this.htmlVisible ? 'block' : 'none';
      if (t) t.textContent = this.htmlVisible ? '收起 ▴' : '展开 ▾';
      if (f && this.htmlVisible) {
        const pre = this.panel.querySelector('[data-html-report]');
        if (pre && this._htmlReportText && pre.textContent === '尚未分析') pre.textContent = this._htmlReportText;
      }
      this._noGrow = true;
      if (f && this.htmlVisible) this._revealField(this.panel.querySelector('[data-html-report]'));
    },

    _toggleManual() {
      if (!this.panel) return;
      this.manualVisible = !this.manualVisible;
      const f = this.panel.querySelector('[data-manual-fields]');
      const t = this.panel.querySelector('[data-manual-toggle]');
      if (f) f.style.display = this.manualVisible ? 'block' : 'none';
      if (t) t.textContent = this.manualVisible ? '收起 ▴' : '展开 ▾';
      this._noGrow = true;
      if (f && this.manualVisible) this._revealField(this.panel.querySelector('[data-manual-answers]'));
    },

    _toggleNg() {
      if (!this.panel) return;
      this.ngVisible = !this.ngVisible;
      const f = this.panel.querySelector('[data-ng-fields]');
      const t = this.panel.querySelector('[data-ng-toggle]');
      if (f) f.style.display = this.ngVisible ? 'block' : 'none';
      if (t) t.textContent = this.ngVisible ? '收起 ▴' : '展开 ▾';
      this._noGrow = true;
      if (f && this.ngVisible) { this.renderNetList(); this._revealField(this.panel.querySelector('[data-ng-mode]')); }
    },

    // 拦截列表：新→旧，最多 20 条；按钮走容器委托绑定
    renderNetList() {
      const p = this.panel;
      if (!p) return;
      const box = p.querySelector('[data-ng-list]');
      if (!box) return;
      const items = NetGuard.held.slice(-20).reverse();
      const sig = items.map(h => h.id + h.status).join(',');
      if (sig === this._ngSig) { NetGuard.syncChip(p); return; }
      this._ngSig = sig;
      box.textContent = '';
      items.forEach(h => {
        const row = document.createElement('div');
        row.style.cssText = 'display:flex;gap:.3em;align-items:center;margin-top:.3em;font-size:.85em;min-width:0';
        const label = document.createElement('span');
        label.style.cssText = 'flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap';
        const tag = h.status === 'held' ? '扣留' : h.status === 'released' ? '已放行' : '已丢弃';
        let short = h.url;
        try { const u = new URL(h.url, location.href); short = u.pathname + u.search; } catch (e) { /* 忽略 */ }
        label.textContent = '[' + tag + '] ' + h.method + ' ' + short;
        label.title = h.url;
        row.appendChild(label);
        const mk = (txt, attr, disabled) => {
          const b = document.createElement('button');
          b.className = 'wx-chip';
          b.textContent = txt;
          b.dataset[attr] = h.id;
          if (disabled) b.disabled = true;
          row.appendChild(b);
        };
        mk('分析', 'ngAnalyze', false);
        mk('放行', 'ngRelease', h.status !== 'held');
        mk('丢弃', 'ngDrop', h.status !== 'held');
        box.appendChild(row);
      });
      NetGuard.syncChip(p);
    },

    /* ---------- 手动答案（自制卷）：题目列表 + 每行一个答案 → 题库 ---------- */
    // 收集题目列表（只要题干，不要求答案）：
    // 1) HTML 属性里藏的列表（优答题 #_tmlbbtn 的 data-data：[{tx,tm}]）
    // 2) window/内联脚本里的题目数组（允许无答案）
    // 3) 当前页题干（单题页且没有列表时）
    _collectStems() {
      const clean = (html) => {
        const s = String(html == null ? '' : html);
        try {
          // DOMParser 是惰性的：题干里就算带 <script> 也只是文本，不会执行
          const doc = new DOMParser().parseFromString(s, 'text/html');
          return String(doc.body.textContent || '').replace(/\s+/g, ' ').trim();
        } catch (e) {
          return s.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim();
        }
      };
      try {
        const els = document.querySelectorAll('#_tmlbbtn[data-data],[data-data]');
        for (const el of els) {
          let arr = null;
          try { arr = JSON.parse(el.getAttribute('data-data')); } catch (e) { arr = null; }
          if (!Array.isArray(arr) || !arr.length) continue;
          const items = arr.map(it => {
            if (!it || typeof it !== 'object') return null;
            const stem = clean(it.tm || it.stem || it.question || it.title || '');
            return stem.length >= 4 ? { stem, tx: String(it.tx || it.type || '') } : null;
          }).filter(Boolean);
          if (items.length >= Math.max(1, Math.ceil(arr.length * 0.6))) return items;
        }
      } catch (e) { /* 忽略 */ }
      try {
        const cands = detectBanks();
        for (const c of cands) {
          const arr = c && c.data;
          if (!Array.isArray(arr) || !arr.length) continue;
          const items = arr.map(it => {
            if (!it || typeof it !== 'object') return null;
            const n = normalizeQuestion(it, c.fields || {});
            const stem = n && typeof n.stem === 'string' ? clean(n.stem) : '';
            // 过滤掉把选项字母当题干的误识别（如 _do_xx 的 {xx:'A',nr:…}）
            return stem.length >= 4 ? { stem, tx: String((n && n.type) || '') } : null;
          }).filter(Boolean);
          if (items.length >= Math.max(2, Math.ceil(arr.length * 0.6))) return items;
        }
      } catch (e) { /* 忽略 */ }
      try {
        const el = document.querySelector('#timu .tmnr,.tmnr,#timu');
        if (el) {
          const stem = clean(el.innerHTML || el.textContent);
          if (stem.length >= 4) return [{ stem, tx: '' }];
        }
      } catch (e) { /* 忽略 */ }
      return [];
    },
    // 每行一个答案，按题目顺序配对；复用 runOnBank 生成标准题库行
    buildManualBank(text) {
      const lines = String(text || '').split(/\r?\n/).map(s => s.trim());
      while (lines.length && !lines[lines.length - 1]) lines.pop();
      if (!lines.length) return { ok: false, reason: '请先粘贴答案，每行一题' };
      const stems = this._collectStems();
      if (!stems.length) return { ok: false, reason: '页面里找不到题目列表（data-data / 题库变量 / 当前题干）' };
      if (lines.length > stems.length) {
        return { ok: false, reason: '答案 ' + lines.length + ' 行多于题目 ' + stems.length + ' 题，请核对顺序' };
      }
      const bank = [];
      for (let i = 0; i < stems.length; i++) {
        const s = stems[i];
        const a = i < lines.length ? lines[i] : '';
        const tx = String(s.tx || '');
        let type = /多选/.test(tx) ? 'multiple'
          : /判断/.test(tx) ? 'judge'
          : /填空/.test(tx) ? 'fill'
          : /简答|问答|论述/.test(tx) ? 'open'
          : /选择|单选/.test(tx) ? '' : undefined;
        const letters = toHalfWidth(a).replace(/[\s,，、;；.。]+/g, '').toUpperCase();
        const isLetters = /^[A-Z]{1,8}$/.test(letters);
        const jw = judgeWord(a);
        const item = { stem: s.stem, explain: '' };
        if (!a) {
          item.type = 'open'; item.answer = '';   // 留空 → 占位跳过
        } else if (type === 'judge' || (jw !== null && !isLetters && type !== 'fill' && type !== 'open')) {
          item.type = 'judge'; item.answer = a; item.options = ['正确', '错误'];
        } else if (isLetters && type !== 'fill' && type !== 'open') {
          if (type) item.type = type;   // multiple 显式；单选留空由答案数量推断
          item.answer = letters;
          item.options = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];   // 字母→下标，选项原文页面才有
        } else {
          item.type = (type === 'multiple' || type === 'judge') ? 'fill' : (type || 'fill');
          item.answer = a;
        }
        bank.push(item);
      }
      const fields = { stem: 'stem', options: 'options', answer: 'answer', type: 'type', explain: 'explain' };
      const r = runOnBank(bank, fields, true);
      if (!r.rows.length) {
        return { ok: false, reason: '生成失败：' + (r.errors[0] || r.warnings[0] || '答案无法解析') };
      }
      return { ok: true, rows: r.rows, warnings: r.warnings || [], total: stems.length };
    },

    _showHtmlReport(text, expand) {
      const p = this.panel;
      if (!p) return;
      const pre = p.querySelector('[data-html-report]');
      if (pre) pre.textContent = text || '尚未分析';
      if (!expand) return;
      this.htmlVisible = true;
      const f = p.querySelector('[data-html-fields]');
      const t = p.querySelector('[data-html-toggle]');
      if (f) f.style.display = 'block';
      if (t) t.textContent = '收起 ▴';
    },

    // 唯一的题库入口：先扫 window 对象（沿用“分析线索”），再读 DOM + 内联脚本，
    // 两路都不行才报错。识别成功后直接写入题库表并刷新左侧列表。
    async analyzeHTML() {
      const t0 = Date.now();
      const hints = this._readHints();

      // 1) window 上的题库对象（顶层 const 不在这里，所以还要走第 2 步）
      let win = null, winRows = null;
      try { win = BankDetector.detect(hints); } catch (e) { win = null; }
      if (win) {
        try { winRows = runOnBank(win.bank, win.fields, false); } catch (e) { winRows = null; }
        if (!winRows || winRows.errors.length || !winRows.rows.length) {
          try { winRows = runOnBank(win.bank, win.fields, true); } catch (e) { winRows = null; }
        }
        if (!winRows || !winRows.rows.length) winRows = null;
      }

      // 2) DOM + 内联脚本（报告始终生成，便于看清为什么读到 / 读不到）
      let rep = null;
      try { rep = HtmlAnalyzer.analyze(HtmlSource.fromDom(), winRows ? { count: winRows.rows.length, path: win.sourceLabel || 'window' } : null); }
      catch (e) { log.err('题库检测失败', e); }

      // 3) 选一份可用题库：窗口对象优先，其次内联脚本
      let rows = null, bank = null, fields = null, from = '';
      if (winRows) {
        rows = winRows.rows; bank = win.bank; fields = win.fields;
        from = '窗口对象（' + (win.sourceLabel || '自动') + '）';
      } else if (rep && rep.bank) {
        const raw = Array.isArray(rep.bank) ? rep.bank : [rep.bank];
        let r = null;
        try { r = runOnBank(raw, rep.bankFields, true); } catch (e) { r = null; }
        if (r && r.rows && r.rows.length) {
          rows = r.rows; bank = rep.bank; fields = rep.bankFields;
          from = '内联脚本';
        }
      }

      if (rep) {
        this._htmlReportText = rep.text;
        this._showHtmlReport(rep.text, true);
        this._scheduleArrange();
      }

      if (!rows) {
        const notice = BankDetector.lastNotice;
        this._setDock('err', '未检测到可用题库' +
          (notice ? '：' + notice : '（题目可能来自接口，试“HAR分析”）'), true);
        return rep;
      }

      const eng = this._engine;
      const had = !!(eng && eng.rows && eng.rows.length);
      if (eng) { eng.cursor = 0; eng.fillCount = 0; }
      setRows(rows);
      store().bank = bank;
      store().fields = fields;
      this.renderTable(rows);

      this._setDock('ok', '题库检测完成 · ' + rows.length + ' 题 · 来源 ' + from +
        (had ? '（已覆盖原题库）' : '') + ' · ' + ((Date.now() - t0) / 1000).toFixed(1) + 's', true);
      log.ok('题库检测：' + rows.length + ' 题，来源 ' + from);
      return rep;
    },

    // 缩成一条小长条：淡出 → 尺寸瞬切 → 淡入。
    // 不做宽高过渡，避免中间态被拉成“椭圆”。
    minimize() {
      const p = this.panel;
      if (!p || this._minimized || this._morphing) return;
      const r = p.getBoundingClientRect();
      this._restoreRect = { left: r.left, top: r.top, width: r.width, height: r.height };
      this._minimized = true;
      this.hideBanner();

      const width = 182;
      const mini = p.querySelector('[data-mini]');
      const h = Math.max(26, Math.round((mini && mini.offsetHeight) || 30));
      const vw = window.innerWidth || 1024;
      const vh = window.innerHeight || 768;
      const left = Math.round(clamp(r.left, 4, Math.max(4, vw - width - 4)));
      const top = Math.round(clamp(r.top, 6, Math.max(6, vh - h - 6)));

      this._morphing = true;
      p.style.transition = 'opacity .13s ease';
      p.style.opacity = '0';
      clearTimeout(this._morphT);
      this._morphT = setTimeout(() => {
        this._morphing = false;
        const el = this.panel;
        if (!el || !this._minimized) return;
        el.style.transition = 'none';
        el.classList.add('wx-minimized');
        el.style.width = width + 'px';
        el.style.height = h + 'px';
        el.style.left = left + 'px';
        el.style.top = top + 'px';
        void el.offsetWidth;
        el.style.transition = 'opacity .16s ease';
        el.style.opacity = '1';
        clearTimeout(this._morphInT);
        this._morphInT = setTimeout(() => {
          if (this.panel !== el) return;
          el.style.transition = '';
          el.style.opacity = '';
        }, 190);
      }, 140);
    },

    // 从长条恢复成原尺寸（同样是淡出 → 瞬切 → 淡入，尺寸与位置都还原）
    restore() {
      const p = this.panel;
      if (!p || !this._minimized || this._morphing) return;
      const rr = this._restoreRect || {};
      const cur = p.getBoundingClientRect();
      const vw = window.innerWidth || 1024;
      const vh = window.innerHeight || 768;
      const w = clamp(rr.width || 480, this._minW || 250, Math.max(250, vw - 8));
      const h = clamp(rr.height || 420, this._minH || 150, Math.max(160, vh - 8));
      const left = Math.round(clamp(rr.left !== undefined ? rr.left : cur.left, 4, Math.max(4, vw - w - 4)));
      const top = Math.round(clamp(rr.top !== undefined ? rr.top : cur.top, 6, Math.max(6, vh - h - 6)));

      this._minimized = false;
      this._noGrow = false;
      this._morphing = true;
      p.style.transition = 'opacity .12s ease';
      p.style.opacity = '0';
      clearTimeout(this._morphT);
      this._morphT = setTimeout(() => {
        this._morphing = false;
        const el = this.panel;
        if (!el || this._minimized) return;
        el.style.transition = 'none';
        el.classList.remove('wx-minimized');
        el.style.width = Math.round(w) + 'px';
        el.style.height = Math.round(h) + 'px';
        el.style.left = left + 'px';
        el.style.top = top + 'px';
        void el.offsetWidth;
        el.style.transition = 'opacity .16s ease';
        el.style.opacity = '1';
        clearTimeout(this._morphInT);
        this._morphInT = setTimeout(() => {
          if (this.panel !== el) return;
          el.style.transition = '';
          el.style.opacity = '';
          this._refreshScale(true);
        }, 190);
      }, 130);
    },

    toggleMinimize() { if (this._minimized) this.restore(); else this.minimize(); return this._minimized; },

    // 把面板输入同步到 CONFIG.har.hints（_scan 判题数时读它）
    _syncHints() {
      const h = CONFIG.har.hints = CONFIG.har.hints || {};
      h.name = this._hints.name || '';
      h.score = this._hints.score || '';
      h.ref = this._hints.ref || '';
      h.count = this._hints.count || '';
      h.strict = !!this._hints.strict;
      return h;
    },

    // 把 CONFIG 里已有的线索回填到面板
    _applyHintsToDOM() {
      const p = this.panel;
      if (!p) return;
      const h = CONFIG.har.hints || {};
      const set = (sel, val) => { const el = p.querySelector(sel); if (el && val !== undefined && val !== null) el.value = val; };
      set('[data-h-name]', h.name);
      set('[data-h-score]', h.score);
      set('[data-h-ref]', h.ref);
      set('[data-h-count]', h.count);
      const s = p.querySelector('[data-h-strict]');
      if (s) s.checked = !!h.strict;
      const any = !!(h.name || h.score || h.ref || h.count);
      this._hints = {
        name: h.name || '', score: (h.score === undefined || h.score === null) ? '' : String(h.score),
        ref: h.ref || '', count: (h.count === undefined || h.count === null) ? '' : String(h.count),
        strict: !!h.strict
      };
      if (any) {
        this.hintsVisible = true;
        const f = p.querySelector('[data-hints-fields]');
        const t = p.querySelector('[data-hints-toggle]');
        if (f) f.style.display = 'block';
        if (t) t.textContent = '收起 ▴';
      }
    },

    // 当前生效的线索（从面板 DOM 读一遍，避免程序化赋值未触发事件时漏读）
    _readHints() {
      const p = this.panel;
      if (p) {
        const g = (sel) => { const el = p.querySelector(sel); return el ? el.value : ''; };
        this._hints.name = g('[data-h-name]');
        this._hints.score = g('[data-h-score]');
        this._hints.ref = g('[data-h-ref]');
        this._hints.count = g('[data-h-count]');
        const s = p.querySelector('[data-h-strict]');
        this._hints.strict = !!(s && s.checked);
      }
      return this._syncHints();
    },

    async _onAct(act, engine) {
      try {
        switch (act) {
          case 'start':
            if (!engine) return;
            this._setDock('busy', '正在填答…', true);
            if (!engine.rows || !engine.rows.length) {
              // 探测不到题库：先给一次机会重新探测，再退回纯 DOM 线索作答
              const d = safeDetect();
              if (d) {
                setRows(d.rows);
                store().bank = d.bank;
                store().fields = d.fields;
                this.renderTable(d.rows);
                log.ok('启动时补探到题库：' + d.rows.length + ' 题');
              } else {
                this.showBanner('未探测到题库（页面题库可能在闭包/跨域 iframe 里）。正在按页面 DOM 线索尝试作答，结果不可靠，请逐题核对。');
                this._setDock('busy', '无题库，按 DOM 线索作答中…', true);
                const f = await engine.domFallbackFill();
                if (f && f.ok) this._setDock('ok', '无题库：按页面线索填了 ' + f.done + '/' + f.total + ' 题，请务必核对', true);
                else this._setDock('err', '无题库，且页面也没有可依据的作答线索', true);
                break;
              }
            }
            // 只填答，不提交
            {
              const res = await engine.fillOnly();
              if (res && res.ok) this._setDock('ok', '已填 ' + res.filled + '/' + res.total + ' 题，请核对后点“提交”', true);
              else if (res) this._setDock('err', '已填 ' + res.filled + '/' + res.total + ' 题，未完成：' + (res.missed || []).join('、'), true);
            }
            break;
          case 'submit':
            // 显式提交，需二次确认
            if (typeof window.confirm === 'function') {
              const yes = window.confirm('确认提交试卷？提交后通常无法修改。');
              if (!yes) { this._setDock('idle', '已取消提交', true); break; }
            }
            {
              const r = engine ? await engine.submitNow() : null;
              if (r && r.ok) {
                let msg = r.resultVisible ? '已提交，结果已显示' : '已提交';
                if (r.grading && r.grading.score !== null) {
                  msg += ' · 得分 ' + r.grading.score +
                    (r.grading.wrongCount !== null ? '（错题 ' + r.grading.wrongCount + '）' : '') +
                    '；正确答案未下发，无法核对每题';
                }
                this._setDock('ok', msg, true);
              } else this._setDock('err', '提交可能失败：' + ((r && r.reason) || '未知原因'), true);
            }
            break;
          case 'pause':
            if (engine) { if (engine.state === State.PAUSED) engine.resume(); else engine.pause(); }
            break;
          case 'reset':
            if (engine) { engine.reset(); this.renderTable(engine.rows); }
            this._setDock('idle', '已重置答题进度', true);
            break;
          case 'harAnalyze':
            await this.analyzeHAR();
            break;
          case 'harExport':
            if (HarAPI.download()) this._setDock('ok', '已导出 HAR 文件', true);
            else this._setDock('err', '导出 HAR 失败', true);
            break;
          case 'cursorToggle':
            this._setDock('ok', '光标模拟已' + (Cursor.setEnabled(!Cursor.enabled) ? '开启' : '关闭'), true);
            break;
          case 'focusGuardToggle':
            this._setDock('ok', '焦点保持已' + (FocusGuard.setEnabled(!FocusGuard.enabled) ? '开启' : '关闭'), true);
            break;
          case 'stealthToggle':
            this._setDock('ok', '反检测已' + (Stealth.setEnabled(!Stealth.enabled) ? '开启' : '关闭'), true);
            break;
          case 'netGuardToggle': {
            const on = NetGuard.setEnabled(!NetGuard.enabled);
            this.renderNetList();
            this._setDock(on ? 'ok' : 'idle', on
              ? '请求拦截已开启：' + (NetGuard.mode === 'post' ? '写类请求不发出去' : NetGuard.mode === 'all' ? '全部请求不发出去' : '按关键词拦截') + '，在「请求拦截」区分析'
              : '请求拦截已关闭，请求正常发出', true);
            break;
          }
          case 'sessionAuto':
            this._setDock('ok', '自动接续已' + (Session.setAutoRestore(!Session.autoRestore) ? '开启' : '关闭'), true);
            break;
          case 'sessionMatch': {
            this._setDock('busy', '正在匹配同一场答题…', true);
            const rm = await Session.manualRestore();
            if (rm.ok) { this.renderTable((engine && engine.rows) || []); this._setDock('ok', '已接续本场（' + rm.why.join('、') + '）', true); }
            else this._setDock('err', '接续失败：' + (rm.reason || '无匹配'), true);
            break;
          }
          case 'sessionEnd':
            Session.clear();
            this._setDock('idle', '已结束并清除当前会话记录', true);
            break;
          case 'htmlAnalyze':
            this._setDock('busy', '正在检测页面题库…', true);
            await this.analyzeHTML();
            break;
          case 'htmlReport':
            if (!HtmlAnalyzer.last) this._setDock('err', '还没有检测结果，请先点“检测题库”', true);
            else if (HtmlAnalyzer.downloadReport()) this._setDock('ok', '已导出检测报告', true);
            else this._setDock('err', '导出检测报告失败', true);
            break;
          case 'manualBank': {
            const ta = this.panel.querySelector('[data-manual-answers]');
            const info = this.panel.querySelector('[data-manual-info]');
            const r = this.buildManualBank(ta ? ta.value : '');
            if (!r.ok) {
              if (info) info.textContent = r.reason;
              this._setDock('err', '手动题库：' + r.reason, true);
              break;
            }
            const eng = this._engine || engine;
            if (eng) { eng.cursor = 0; eng.fillCount = 0; }
            setRows(r.rows);
            this.renderTable(r.rows);
            try { Session.save(true); } catch (e) { /* 忽略 */ }
            const kinds = {};
            r.rows.forEach(x => { kinds[x.类型] = (kinds[x.类型] || 0) + 1; });
            const sum = Object.keys(kinds).map(k => k + ' ' + kinds[k]).join(' / ');
            const msg = '已生成 ' + r.rows.length + ' 题（' + sum + '）' +
              (r.rows.length < r.total ? '，其余 ' + (r.total - r.rows.length) + ' 题留空跳过' : '') +
              '，点“填答”开始';
            if (info) info.textContent = msg + (r.warnings.length ? '。注意：' + r.warnings.slice(0, 3).join('；') : '');
            this._setDock('ok', '手动题库：' + msg, true);
            log.ok('手动题库生成：' + r.rows.length + ' 题');
            break;
          }
          case 'fullSubmit':
            await this._doFullSubmit();
            break;
          case 'customSend':
            await this._doCustomSend();
            break;
          case 'resume':
            if (engine) engine.resume();
            this.hideBanner();
            break;
        }
      } catch (e) {
        log.err('面板操作失败', e);
        this._setDock('err', '操作失败：' + ((e && e.message) || e), true);
      }
      this.update(engine || this._engine);
    },

    /* ---------- 拖动条：拖窗 / 点按钮 二选一 ---------- */
    // 拖动条上也有按钮：按下按钮时先不动，位移超过阈值才转为拖窗口；
    // 没超过阈值就松手，按普通点击处理；拖动结束后短暂吞掉 click，避免误触发。
    _installDrag(p) {
      const handle = p.querySelector('[data-drag]');
      if (!handle) return;
      const THRESH = 5;
      const beginDrag = (sx, sy, fromButton) => {
        const r = p.getBoundingClientRect();
        const st = { sx: sx, sy: sy, left: r.left, top: r.top };
        this._busy = true;
        this._noGrow = false;
        p.classList.add('wx-dragging');
        p.style.cursor = 'move';
        const onMove = (ev) => {
          const vw = window.innerWidth, vh = window.innerHeight;
          const maxL = Math.max(4, vw - p.offsetWidth - 4);
          const maxT = Math.max(4, vh - p.offsetHeight - 4);
          const left = clamp(st.left + (ev.clientX - st.sx), 4, maxL);
          const top = clamp(st.top + (ev.clientY - st.sy), 4, maxT);
          p.style.left = Math.round(left) + 'px';
          p.style.top = Math.round(top) + 'px';
        };
        const onUp = () => {
          this._busy = false;
          p.classList.remove('wx-dragging');
          p.style.cursor = '';
          document.removeEventListener('pointermove', onMove, true);
          document.removeEventListener('pointerup', onUp, true);
          document.removeEventListener('pointercancel', onUp, true);
          if (fromButton) this._suppressClickUntil = Date.now() + 350;
        };
        document.addEventListener('pointermove', onMove, true);
        document.addEventListener('pointerup', onUp, true);
        document.addEventListener('pointercancel', onUp, true);
      };

      handle.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        const t = e.target;
        if (t && t.closest && t.closest('[data-close]')) return;
        const onBtn = !!(t && t.closest && t.closest('button'));
        if (!onBtn) {
          e.preventDefault();
          e.stopPropagation();
          beginDrag(e.clientX, e.clientY, false);
          return;
        }
        // 按钮上按下：先等待判定是“点击”还是“拖动窗口”
        const sx = e.clientX, sy = e.clientY;
        let moved = false;
        const onMove = (ev) => {
          if (moved) return;
          if (Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) < THRESH) return;
          moved = true;
          document.removeEventListener('pointermove', onMove, true);
          document.removeEventListener('pointerup', onUp, true);
          document.removeEventListener('pointercancel', onUp, true);
          beginDrag(sx, sy, true);
        };
        const onUp = () => {
          document.removeEventListener('pointermove', onMove, true);
          document.removeEventListener('pointerup', onUp, true);
          document.removeEventListener('pointercancel', onUp, true);
        };
        document.addEventListener('pointermove', onMove, true);
        document.addEventListener('pointerup', onUp, true);
        document.addEventListener('pointercancel', onUp, true);
      });
    },

    /* ---------- 四边 + 四角缩放 ---------- */
    _installResize(p) {
      ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'].forEach(dir => {
        const el = p.querySelector('.wx-grip-' + dir);
        if (!el) return;
        el.addEventListener('pointerdown', (e) => {
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          e.preventDefault();
          e.stopPropagation();
          const r = p.getBoundingClientRect();
          const st = { dir, sx: e.clientX, sy: e.clientY, left: r.left, top: r.top, w: r.width, h: r.height };
          this._busy = true;
          this._noGrow = false;
          p.classList.add('wx-resizing');
          p.style.cursor = this._cursorFor(dir);
          const onMove = (ev) => this._applyResize(st, ev.clientX, ev.clientY);
          const onUp = () => {
            this._busy = false;
            p.classList.remove('wx-resizing');
            p.style.cursor = '';
            document.removeEventListener('pointermove', onMove, true);
            document.removeEventListener('pointerup', onUp, true);
            document.removeEventListener('pointercancel', onUp, true);
            this._refreshScale(true);
          };
          document.addEventListener('pointermove', onMove, true);
          document.addEventListener('pointerup', onUp, true);
          document.addEventListener('pointercancel', onUp, true);
        });
      });
    },

    _cursorFor(dir) {
      const m = { n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize', ne: 'nesw-resize', sw: 'nesw-resize', nw: 'nwse-resize', se: 'nwse-resize' };
      return m[dir] || 'default';
    },

    _applyResize(st, x, y) {
      const p = this.panel;
      if (!p) return;
      const dir = st.dir;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      let left = st.left;
      let top = st.top;
      let w = st.w;
      let h = st.h;
      const dx = x - st.sx;
      const dy = y - st.sy;

      if (dir.indexOf('e') >= 0) w = st.w + dx;
      if (dir.indexOf('w') >= 0) w = st.w - dx;
      if (dir.indexOf('s') >= 0) h = st.h + dy;
      if (dir.indexOf('n') >= 0) h = st.h - dy;

      w = clamp(w, 220, Math.max(220, vw - 8));
      h = clamp(h, 130, Math.max(130, vh - 8));
      const fs = clamp(Math.min(w / 34, h / 23), this.minFontSize, this.maxFontSize);
      const lim = this._limits(fs);
      w = clamp(w, lim.minW, Math.max(lim.minW, vw - 8));
      h = clamp(h, lim.minH, Math.max(lim.minH, vh - 8));

      if (dir.indexOf('w') >= 0) left = st.left + st.w - w;
      if (dir.indexOf('n') >= 0) top = st.top + st.h - h;
      left = clamp(left, 4, Math.max(4, vw - w - 4));
      top = clamp(top, 6, Math.max(6, vh - h - 6));

      p.style.left = Math.round(left) + 'px';
      p.style.top = Math.round(top) + 'px';
      p.style.width = Math.round(w) + 'px';
      p.style.height = Math.round(h) + 'px';
      this._userSized = true;

      // 拖动过程中就同步字号，保证“缩到多小按钮都完整”
      this._adjustFontSize();
    },

    /* ---------- 视口 / 缩放联动 ---------- */
    _installViewportWatch() {
      if (this._onViewport) return;
      this._onViewport = () => { this._scheduleFit(); this._scheduleArrange(); };
      window.addEventListener('resize', this._onViewport, true);
      window.addEventListener('orientationchange', this._onViewport, true);
      if (window.visualViewport) window.visualViewport.addEventListener('resize', this._onViewport, true);
    },

    _observeSize() {
      if (!this.panel || typeof ResizeObserver === 'undefined') return;
      if (this._ro) return;
      this._ro = new ResizeObserver(() => this._scheduleFit());
      this._ro.observe(this.panel);
    },

    _scheduleFit() {
      if (!this.panel || this._fitRaf) return;
      this._fitRaf = requestAnimationFrame(() => { this._fitRaf = 0; this._refreshScale(true); });
    },

    /* ---------- UI 自动规整 ---------- */
    // 内容溢出就长高、留白过多就收一点、超界就挪回视口；用户手动拖过尺寸后只做“不溢出”保障
    _scheduleArrange() {
      if (!this.panel || this._arrangeRaf) return;
      const raf = (typeof requestAnimationFrame === 'function')
        ? requestAnimationFrame : (fn) => setTimeout(fn, 16);
      this._arrangeRaf = raf(() => { this._arrangeRaf = 0; this.autoArrange(); });
    },

    autoArrange() {
      const p = this.panel;
      if (!p || this._minimized || this._morphing || p.style.display === 'none' || !p.clientWidth) return false;
      const vw = window.innerWidth || 1024;
      const vh = window.innerHeight || 768;
      const maxW = Math.max(200, vw - 8);
      const maxH = Math.max(130, vh - 8);

      let r = p.getBoundingClientRect();
      // 1) 宽度先收进视口
      const w = clamp(r.width, Math.min(this._minW, maxW), maxW);
      if (Math.abs(w - r.width) > 0.5) { p.style.width = Math.round(w) + 'px'; r = p.getBoundingClientRect(); }

      // 2) 竖向按内容自适应：溢出补高度；用户没手动调过、留白明显时回收
      const sc = p.querySelector('[data-scroll]');
      let h = r.height;
      if (sc) {
        const over = sc.scrollHeight - sc.clientHeight;
        const slack = sc.clientHeight - sc.scrollHeight;
        // 自动长高最多到视口 88%，且不会把用户手动拖大的面板缩小；
        // 刚展开过折叠区块时（_noGrow）不追高，让内容在面板内滚动
        const growMax = Math.max(r.height, Math.round(vh * 0.88), this._minH);
        if (over > 4 && !this._noGrow) h = clamp(r.height + over + 2, this._minH, growMax);
        else if (slack > 24 && !this._userSized) h = clamp(r.height - Math.min(slack - 8, 90), this._minH, maxH);
      }
      if (Math.abs(h - r.height) > 0.5) { p.style.height = Math.round(h) + 'px'; r = p.getBoundingClientRect(); }

      // 3) 位置收进视口
      const left = clamp(r.left, 4, Math.max(4, vw - r.width - 4));
      const top = clamp(r.top, 6, Math.max(6, vh - r.height - 6));
      if (Math.abs(left - r.left) > 0.5) p.style.left = Math.round(left) + 'px';
      if (Math.abs(top - r.top) > 0.5) p.style.top = Math.round(top) + 'px';

      // 4) 字号与下限跟随新尺寸重算
      this._refreshScale(true);
      return true;
    },

    _refreshScale(force) {
      const p = this.panel;
      if (!p || this._minimized || this._morphing || p.style.display === 'none' || !p.clientWidth) return;
      if (this._fitting) return;
      this._fitting = true;
      try {
        this._adjustFontSize();
        this._measureMins();
        this._clampIntoView();
        this._fitActions();
        this._fitDisclaimer();
        if (force) {
          this._adjustFontSize();
          this._measureMins();
          this._clampIntoView();
          this._fitActions();
          this._fitDisclaimer();
        }
      } finally {
        this._fitting = false;
      }
    },

    // 字号随面板尺寸自适应；按钮内边距等均为 em，因此按钮同步缩放
    _adjustFontSize() {
      const p = this.panel;
      if (!p) return;
      const w = p.clientWidth;
      const h = p.clientHeight;
      if (!w || !h) return;
      const fs = clamp(Math.min(w / 34, h / 23), this.minFontSize, this.maxFontSize);
      if (Math.abs(fs - this._fs) < 0.2) return;
      this._fs = fs;
      p.style.setProperty('--wx-fs', fs.toFixed(2) + 'px');
    },

    // 面板下限：保证标题栏 + 底部常驻按钮区永远完整可见
    _limits(fs) {
      const vw = window.innerWidth || 1024;
      const vh = window.innerHeight || 768;
      return {
        minW: Math.max(250, Math.min(Math.round(fs * 16.5), Math.max(220, vw - 8))),
        minH: Math.max(150, Math.min(Math.round(fs * 6 + 70), Math.max(130, vh - 8)))
      };
    },

    // 头部按钮：宽度不够时逐级收紧内边距与字号，尽量保持一行
    _fitActions() {
      const p = this.panel;
      if (!p) return;
      const acts = p.querySelector('[data-acts]');
      if (!acts || !acts.clientWidth) return;
      acts.classList.remove('wx-tight', 'wx-tight2');
      if (acts.scrollWidth <= acts.clientWidth + 1) return;
      acts.classList.add('wx-tight');
      if (acts.scrollWidth > acts.clientWidth + 1) acts.classList.add('wx-tight2');
    },

    // 免责声明：允许换行；超过两行时自动缩小字号，避免显示不全
    _fitDisclaimer() {
      const p = this.panel;
      if (!p) return;
      const el = p.querySelector('[data-disc]');
      if (!el || !el.clientWidth) return;
      el.style.fontSize = '';
      const cs = getComputedStyle(el);
      const lh = parseFloat(cs.lineHeight) || (parseFloat(cs.fontSize) || 11) * 1.4;
      let size = parseFloat(cs.fontSize) || 11;
      let guard = 0;
      while (el.scrollHeight > lh * 2 + 1 && size > 9 && guard++ < 12) {
        size -= 0.5;
        el.style.fontSize = size.toFixed(1) + 'px';
      }
    },

    _measureMins() {      const p = this.panel;
      if (!p) return;
      const fs = this._fs || 12;
      const header = p.querySelector('.wx-header');
      const dock = p.querySelector('.wx-dock');
      const hh = (header && header.offsetHeight) || 0;
      const dh = (dock && dock.offsetHeight) || 0;
      const vw = window.innerWidth || 1024;
      const vh = window.innerHeight || 768;
      this._minW = Math.max(250, Math.min(Math.round(fs * 16.5), Math.max(220, vw - 8)));
      this._minH = Math.max(150, Math.min(Math.round(hh + dh + fs * 5), Math.max(130, vh - 8)));
    },

    _clampIntoView() {
      const p = this.panel;
      if (!p) return;
      if (this._minimized) {
        // 长条模式只保证不超出视口，不套用展开态的最小尺寸
        const vw0 = window.innerWidth || 1024;
        const vh0 = window.innerHeight || 768;
        const r0 = p.getBoundingClientRect();
        p.style.left = Math.round(clamp(r0.left, 4, Math.max(4, vw0 - r0.width - 4))) + 'px';
        p.style.top = Math.round(clamp(r0.top, 6, Math.max(6, vh0 - r0.height - 6))) + 'px';
        return;
      }
      const vw = window.innerWidth || 1024;
      const vh = window.innerHeight || 768;
      const r = p.getBoundingClientRect();
      const minW = Math.min(this._minW, Math.max(200, vw - 8));
      const minH = Math.min(this._minH, Math.max(120, vh - 8));
      const w = clamp(Math.max(r.width, minW), minW, Math.max(minW, vw - 8));
      const h = clamp(Math.max(r.height, minH), minH, Math.max(minH, vh - 8));
      if (Math.abs(w - r.width) > 0.5) p.style.width = Math.round(w) + 'px';
      if (Math.abs(h - r.height) > 0.5) p.style.height = Math.round(h) + 'px';
      const left = clamp(r.left, 4, Math.max(4, vw - w - 4));
      const top = clamp(r.top, 6, Math.max(6, vh - h - 6));
      if (Math.abs(left - r.left) > 0.5) p.style.left = Math.round(left) + 'px';
      if (Math.abs(top - r.top) > 0.5) p.style.top = Math.round(top) + 'px';
    },

    /* ---------- 题库列表 ---------- */
    renderTable(rows) {
      const p = this.panel;
      if (!p) return;
      rows = rows || [];
      const empty = p.querySelector('[data-table-empty]');
      const table = p.querySelector('[data-table]');
      const body = p.querySelector('[data-table-body]');
      if (!table || !body) return;
      if (!rows.length) {
        if (empty) empty.style.display = 'block';
        table.style.display = 'none';
        this._tableShown = false;
        return;
      }
      if (empty) empty.style.display = 'none';
      table.style.display = 'table';
      this._tableShown = true;
      const limit = Math.max(1, CONFIG.limits.tableLimit || 200);
      const shown = rows.slice(0, limit);
      const html = shown.map(r => {
        const stem = String(r.题干 || '');
        const short = stem.length > 40 ? stem.slice(0, 40) + '…' : stem;
        return '<tr>' +
          '<td>' + escapeHtml(r.题号) + '</td>' +
          '<td title="' + escapeHtml(stem) + '">' + escapeHtml(short) + '</td>' +
          '<td>' + escapeHtml(r.正确答案 || '') + '</td>' +
          '</tr>';
      }).join('');
      body.innerHTML = html + (rows.length > shown.length
        ? '<tr><td colspan="3" style="color:#8b98a8">… 共 ' + rows.length + ' 题，仅显示前 ' + shown.length + ' 题</td></tr>'
        : '');
    },

    showBanner(text) {
      const p = this.panel;
      if (!p) return;
      const b = p.querySelector('[data-banner]');
      const t = p.querySelector('[data-banner-text]');
      if (t) t.textContent = text;
      if (b) {
        b.style.display = 'flex';
        // 通知条现在常驻在面板根部、不需要滚动定位；只在它确实位于滚动区内时才滚过去
        const sc = p.querySelector('[data-scroll]');
        if (sc && sc.contains(b)) { try { b.scrollIntoView({ block: 'nearest' }); } catch (e) { /* 忽略 */ } }
      }
    },

    hideBanner() {
      const p = this.panel;
      if (!p) return;
      const b = p.querySelector('[data-banner]');
      if (b) b.style.display = 'none';
    },

    /* ---------- 请求体字段编辑 ---------- */
    renderBodyFields(tpl) {
      const p = this.panel;
      if (!p) return;
      const wrap = p.querySelector('[data-simple-fields]');
      if (!wrap) return;
      this._fieldReg = [];
      wrap.textContent = '';
      if (!tpl || typeof tpl !== 'object') {
        const d = document.createElement('div');
        d.className = 'wx-muted';
        d.textContent = this._rawBody ? '请求体不是 JSON，将按原始文本提交' : '无请求体可编辑';
        wrap.appendChild(d);
        return;
      }
      const LIMIT = 260;
      const html = [];
      const isContainer = (v) => v !== null && typeof v === 'object';
      const isFlat = (v) => {
        if (!isContainer(v)) return false;
        if (Array.isArray(v)) return v.every(x => !isContainer(x));
        return Object.keys(v).every(k => !isContainer(v[k]));
      };
      const labelOf = (tokens) => tokens.map((t, i) => (typeof t === 'number' ? '[' + t + ']' : (i ? '.' + t : String(t)))).join('');
      const pushField = (tokens, val, depth) => {
        if (this._fieldReg.length >= LIMIT) return;
        let type = 'string';
        let display = '';
        if (isContainer(val)) {
          type = 'json';
          try { display = JSON.stringify(val); } catch (e) { display = String(val); }
        } else if (val === null) {
          type = 'null';
        } else {
          type = typeof val;
          display = String(val);
        }
        const idx = this._fieldReg.length;
        this._fieldReg.push({ tokens, type });
        html.push('<div class="wx-field" style="margin-left:' + Math.min(depth, 5) * 10 + 'px">' +
          '<label class="wx-label">' + escapeHtml(labelOf(tokens)) + '</label>' +
          '<input class="wx-input" id="warpx-bodyfield-' + idx + '" name="warpx-bodyfield-' + idx + '" autocomplete="off" data-field="' + idx + '" value="' + escapeHtml(display) + '"></div>');
      };
      const walk = (val, tokens, depth) => {
        if (this._fieldReg.length >= LIMIT) return;
        if (!isContainer(val) || isFlat(val)) {
          if (tokens.length) pushField(tokens, val, depth);
          return;
        }
        if (tokens.length) {
          html.push('<div class="wx-group" style="margin-left:' + Math.min(depth, 5) * 10 + 'px">' +
            '<div class="wx-group-title">' + escapeHtml(labelOf(tokens)) + '</div>');
          depth += 1;
        }
        const keys = Array.isArray(val) ? val.map((_, i) => i) : Object.keys(val);
        for (const k of keys) walk(val[k], tokens.concat([k]), depth);
        if (tokens.length) html.push('</div>');
      };

      if (isFlat(tpl)) {
        const keys = Array.isArray(tpl) ? tpl.map((_, i) => i) : Object.keys(tpl);
        for (const k of keys) pushField([k], tpl[k], 0);
      } else {
        walk(tpl, [], 0);
      }

      if (!this._fieldReg.length) {
        const d = document.createElement('div');
        d.className = 'wx-muted';
        d.textContent = '无可编辑字段';
        wrap.appendChild(d);
        return;
      }
      wrap.innerHTML = html.join('');
      if (this._fieldReg.length >= LIMIT) {
        const d = document.createElement('div');
        d.className = 'wx-muted';
        d.textContent = '字段过多，仅显示前 ' + LIMIT + ' 项';
        wrap.appendChild(d);
      }
    },

    collectBody() {
      const p = this.panel;
      if (!p || !this._lastTpl || !this._fieldReg.length) return null;
      const root = this._clone(this._lastTpl);
      if (!root || typeof root !== 'object') return null;
      p.querySelectorAll('[data-simple-fields] input[data-field]').forEach(el => {
        const reg = this._fieldReg[Number(el.dataset.field)];
        if (!reg || !reg.tokens.length) return;
        this._setAt(root, reg.tokens, this._coerce(reg.type, el.value));
      });
      return root;
    },

    _coerce(type, raw) {
      if (type === 'number') {
        const n = Number(raw);
        return raw.trim() !== '' && isFinite(n) ? n : raw;
      }
      if (type === 'boolean') {
        const t = String(raw).trim().toLowerCase();
        return t === 'true' || t === '1';
      }
      if (type === 'null') return null;
      if (type === 'json') {
        try { return JSON.parse(raw); } catch (e) { return raw; }
      }
      return raw;
    },

    _setAt(root, tokens, val) {
      let cur = root;
      for (let i = 0; i < tokens.length - 1; i++) {
        const k = tokens[i];
        const next = tokens[i + 1];
        if (cur[k] === null || typeof cur[k] !== 'object') cur[k] = typeof next === 'number' ? [] : {};
        cur = cur[k];
      }
      cur[tokens[tokens.length - 1]] = val;
    },

    _clone(v) {
      try { return JSON.parse(JSON.stringify(v)); } catch (e) { return v; }
    },

    /* ---------- HAR 状态 / 底部常驻按钮 ---------- */
    refreshSubmitInfo(force) {
      const p = this.panel;
      if (!p) return;
      const infoEl = p.querySelector('[data-full-info]');
      const urlEl = p.querySelector('[data-f-url]');
      const methodEl = p.querySelector('[data-f-method]');
      const headersEl = p.querySelector('[data-f-headers]');
      const entry = HARRecorder.lastSubmitEntry();
      this._entryRef = entry;

      if (!entry) {
        if (infoEl) { infoEl.textContent = '等待抓取提交请求…'; infoEl.title = ''; }
        if (this._lastEntrySig !== '') {
          this._lastEntrySig = '';
          this._lastTpl = null;
          this._rawBody = '';
          this.renderBodyFields(null);
          [urlEl, methodEl, headersEl].forEach(el => {
            if (!el) return;
            el.value = '';
            el.disabled = true;
            delete el.dataset.touched;
          });
        }
        if (!this._sending) this._setButtonsEnabled(false);
        this._refreshDockFromState();
        return;
      }

      const req = entry.request || {};
      const text = (req.postData && req.postData.text) || '';
      const sig = (req.method || '') + '|' + (req.url || '') + '|' + text.length + '|' + text.slice(0, 80);
      if (force || sig !== this._lastEntrySig) {
        this._lastEntrySig = sig;
        this._rawBody = text;
        let tpl = null;
        try { tpl = text ? JSON.parse(text) : null; } catch (e) { tpl = null; }
        this._lastTpl = (tpl && typeof tpl === 'object') ? tpl : null;
        this.renderBodyFields(this._lastTpl);
        if (urlEl && !urlEl.dataset.touched) urlEl.value = req.url || '';
        if (methodEl && !methodEl.dataset.touched) methodEl.value = req.method || 'POST';
        if (headersEl && !headersEl.dataset.touched) {
          const h = {};
          (req.headers || []).forEach(x => { if (x && x.name) h[x.name] = x.value; });
          if (!Object.keys(h).some(k => k.toLowerCase() === 'content-type')) h['content-type'] = 'application/json';
          headersEl.value = JSON.stringify(h, null, 2);
        }
      }
      [urlEl, methodEl, headersEl].forEach(el => { if (el) el.disabled = false; });
      if (infoEl) {
        const line = (req.method || 'POST') + ' ' + (req.url || '');
        if (infoEl.textContent !== line) infoEl.textContent = line;
        infoEl.title = req.url || '';
      }
      if (!this._sending) this._setButtonsEnabled(true);
      this._refreshDockFromState();
    },

    _setButtonsEnabled(enabled) {
      const p = this.panel;
      if (!p) return;
      const hasEntry = !!HARRecorder.lastSubmitEntry();
      ['fullSubmit', 'customSend'].forEach(act => {
        const b = p.querySelector('[data-act="' + act + '"]');
        if (b) b.disabled = !(enabled && hasEntry);
      });
    },

    _setDock(kind, text, manual) {
      this._dockState = { kind: kind || 'idle', text: String(text || '') };
      if (manual) this._dockManualUntil = Date.now() + 6000;
      this._renderDock();
    },

    _renderDock() {
      const p = this.panel;
      if (!p) return;
      const line = p.querySelector('[data-har-state]');
      const dot = p.querySelector('[data-har-dot]');
      const key = this._dockState.kind + '|' + this._dockState.text;
      if (key === this._dockRendered) return;
      this._dockRendered = key;
      if (line) { line.textContent = this._dockState.text; line.title = this._dockState.text; }
      if (dot) dot.className = 'wx-dot ' + (this._dockState.kind === 'idle' ? '' : this._dockState.kind);
    },

    _refreshDockFromState() {
      if (Date.now() < this._dockManualUntil) return;
      const entry = HARRecorder.lastSubmitEntry();
      if (!entry) { this._setDock('idle', 'HAR 未捕获提交请求'); return; }
      if (this._harAnalyzed) {
        this._setDock('ok', 'HAR 已分析 · 已捕获提交请求' + (this._harCandidateCount ? '（候选 ' + this._harCandidateCount + ' 条）' : ''));
      } else {
        this._setDock('ready', '已捕获提交请求，可重放上次提交（不保证正确；点“HAR分析”解析题库）');
      }
    },

    /* ---------- HAR 分析 ---------- */
    async analyzeHAR() {
      const entries = HARRecorder.entries;
      if (!entries.length) {
        this._setDock('err', '尚未捕获任何请求，请先刷新页面并完成一次提交操作', true);
        return;
      }
      let res = { candidates: [], errors: [], hintUsed: false, hintMatched: 0 };
      const hints = this._readHints();
      try { res = HARAnalyzer.analyze(entries, hints); } catch (e) { log.err('HAR 分析失败', e); }
      // 严格模式下若一条记录都没命中，自动放宽一次，避免线索拼写有误导致空结果
      let strictFallback = false;
      if (hints && hints.strict && !res.candidates.length && !res.hintMatched) {
        strictFallback = true;
        try { res = HARAnalyzer.analyze(entries, Object.assign({}, hints, { strict: false })); }
        catch (e) { /* 忽略 */ }
      }
      let applied = 0, appliedSource = '';
      let sawQuestionOnly = false, sawUserSubmission = false;
      const engine = this._engine;
      if (engine && (!engine.rows || !engine.rows.length)) {
        for (const c of res.candidates) {
          if (c._pureIndex) { if (c._userSubmission) sawUserSubmission = true; continue; }
          // 答案覆盖率不足的数组是“只有题干+选项的题目数据”，不是可用题库
          if (!(c.answerRate >= 0.3)) { sawQuestionOnly = true; continue; }
          let r = null;
          try { r = runOnBank(c.data, c.fields, true); } catch (e) { r = null; }
          if (r && r.rows && r.rows.length) {
            if (engine) engine.cursor = 0;
            setRows(r.rows);
            store().bank = c.data;
            applied = r.rows.length;
            appliedSource = c.source === 'request' ? '请求体（用户作答，对错未知）' : '响应';
            this.renderTable(r.rows);
            log.ok('已从 HAR 解析题库：' + applied + ' 题（来源：' + appliedSource + '）');
            break;
          }
        }
      }
      // 扫描判卷响应：提取“得分”等可用信息（只回得分时无法得知正确答案）
      // 若使用者填写了得分，则优先锁定分数一致的那条判卷响应
      let gradingNote = '';
      try {
        const pick = this._pickGrading(entries, hints && hints.score);
        if (pick && pick.best) {
          const g = pick.best;
          if (pick.matched) {
            gradingNote = '判卷得分 ' + g.score + '，已按你填的分数 ' + pick.want + ' 精确匹配到该判卷响应' +
              (g.wrongCount !== null ? '（错题 ' + g.wrongCount + ' 题）' : '');
          } else if (pick.want !== null) {
            gradingNote = '共捕获 ' + pick.count + ' 条判卷响应，均未匹配你填的分数 ' + pick.want +
              '；已展示最近一条得分 ' + g.score + '（响应未下发正确答案）';
          } else {
            gradingNote = '判卷得分 ' + g.score + (g.wrongCount !== null ? '，错题 ' + g.wrongCount + ' 题' : '') + '（响应未下发正确答案）';
          }
        }
      } catch (e) { /* 忽略 */ }
      const entry = HARRecorder.lastSubmitEntry();
      this._harAnalyzed = !!(entry || res.candidates.length);
      this._harCandidateCount = res.candidates.length;
      this.refreshSubmitInfo(true);
      const extra = [];
      if (applied) extra.push('题库 ' + applied + ' 题（' + appliedSource + '）');
      if (gradingNote) extra.push(gradingNote);
      if (sawQuestionOnly && !applied) extra.push('题目接口只有题干+选项、无答案字段，不能作题库');
      if (sawUserSubmission && !applied) extra.push('捕获的整数数组是你自己的作答，非正确答案');
      if (res.hintUsed) {
        if (strictFallback) extra.push('严格模式下没有记录命中线索，已自动放宽展示');
        else if (res.hintMatched) extra.push('线索命中 ' + res.hintMatched + ' 条记录，已优先展示');
        else extra.push('已填线索，但没有任何记录命中，请检查拼写');
      }
      const tail = extra.length ? '：' + extra.join('；') : '';
      if (entry || res.candidates.length) {
        this._setDock(applied ? 'ok' : 'ready', 'HAR 分析完成，候选 ' + res.candidates.length + ' 条' + tail, true);
      } else {
        this._setDock('err', '未在 HAR 中找到可用的提交请求或题库' + tail, true);
      }
    },

    // 在已捕获的判卷响应里挑出得分最可信的一条：
    // 填了分数则优先精确匹配该分数；没填则取最近一条带得分的响应。
    _pickGrading(entries, hintScoreRaw) {
      const raw = (hintScoreRaw === undefined || hintScoreRaw === null) ? '' : String(hintScoreRaw).trim();
      const want = raw === '' ? null : Number(raw);
      const wantOk = want !== null && isFinite(want);
      let best = null, matched = null, count = 0;
      for (let i = entries.length - 1; i >= 0; i--) {
        const e = entries[i];
        if (!e || e._warpXSelf) continue;
        const respText = e.response && e.response.content && e.response.content.text;
        if (!respText) continue;
        let data; try { data = JSON.parse(respText); } catch (err) { continue; }
        const g = this._extractGrading(data);
        if (!g || g.score === null) continue;
        count++;
        if (!best) best = g;
        if (wantOk && !matched && Math.abs(g.score - want) < 0.51) matched = g;
      }
      return { want: wantOk ? want : null, best: matched || best, matched: !!matched, count };
    },

    // 从判卷响应中提取“得分/错题数”等明确字段。只回得分时正确答案无从得知，不做任何反推。
    _extractGrading(obj, depth = 0) {      if (depth > 6 || !obj || typeof obj !== 'object') return null;
      const out = { score: null, wrongCount: null };
      const scan = (node, d) => {
        if (d > 6 || !node || typeof node !== 'object') return;
        if (Array.isArray(node)) { for (const v of node) scan(v, d + 1); return; }
        for (const k of Object.keys(node)) {
          const v = node[k];
          const kl = String(k).toLowerCase();
          if (out.score === null && /^(score|totalscore|finalscore|marks|points|grade|得分|分数|成绩)$/.test(kl) && typeof v === 'number' && isFinite(v)) out.score = v;
          if (out.wrongCount === null && /^(wrongcount|wrongnum|errorcount|mistakecount|错题数)$/.test(kl) && typeof v === 'number' && isFinite(v)) out.wrongCount = v;
          if (v && typeof v === 'object') scan(v, d + 1);
        }
      };
      scan(obj, 0);
      return (out.score !== null || out.wrongCount !== null) ? out : null;
    },

    /* ---------- 发送 ---------- */
    async _doFullSubmit() {
      if (!this.panel || this._sending) return;
      const entry = HARRecorder.lastSubmitEntry();
      if (!entry) { this._setDock('err', '未捕获提交请求，无法发送', true); return; }
      // 防抖：3 秒内重复点击不重复发送
      const now = Date.now();
      if (this._lastReplayAt && now - this._lastReplayAt < 3000) {
        this._setDock('idle', '请勿连续重放（3 秒防抖）', true); return;
      }
      // 发送前如实告知风险并二次确认
      const req = entry.request || {};
      const headers = {};
      (req.headers || []).forEach(x => { if (x && x.name) headers[x.name] = x.value; });
      const tokens = HarAPI.detectReplayTokens(req.url || '', headers, (req.postData && req.postData.text) || '');
      let warn = '即将重放“你上次提交的请求”。\n\n注意：重放只是原样重发你上次的答案——上次答错了重放还是错，不会变成满分。';
      if (tokens.length) warn += '\n\n检测到疑似一次性凭证/签名（' + tokens.join('、') + '），服务端很可能拒绝本次重放。';
      warn += '\n\n确认发送？';
      if (typeof window.confirm === 'function' && !window.confirm(warn)) {
        this._setDock('idle', '已取消重放', true); return;
      }
      this._lastReplayAt = now;
      this._sending = true;
      this._setButtonsEnabled(false);
      this._setDock('busy', '正在重放上次提交…', true);
      try {
        const r = await HarAPI.fullSubmit();
        if (r && r.rejected) {
          this._setDock('err', '重放被服务端拒绝（' + r.rejected + '）：一次性 token/签名/session 校验所致，无法绕过', true);
        } else if (r && r.ok) {
          this._setDock('ok', '已重放上次提交（HTTP ' + r.status + '）。结果以服务端判卷为准，重放不保证正确', true);
        } else {
          this._setDock('err', r ? '重放失败（HTTP ' + r.status + '）' : '重放失败', true);
        }
        return r;
      } catch (e) {
        log.err('重放异常', e);
        this._setDock('err', '重放异常：' + ((e && e.message) || e), true);
      } finally {
        this._sending = false;
        this.refreshSubmitInfo(false);
      }
    },

    async _doCustomSend() {
      if (!this.panel || this._sending) return;
      const p = this.panel;
      const entry = HARRecorder.lastSubmitEntry();
      const urlEl = p.querySelector('[data-f-url]');
      const methodEl = p.querySelector('[data-f-method]');
      const headersEl = p.querySelector('[data-f-headers]');
      const url = ((urlEl && urlEl.value) || (entry && entry.request && entry.request.url) || '').trim();
      if (!url) { this._setDock('err', '缺少请求 URL（展开“高级”填写）', true); return; }
      const method = (((methodEl && methodEl.value) || (entry && entry.request && entry.request.method) || 'POST').trim() || 'POST').toUpperCase();

      let headers;
      const rawHeaders = headersEl ? headersEl.value.trim() : '';
      if (rawHeaders) {
        try { headers = JSON.parse(rawHeaders); }
        catch (e) { this._setDock('err', 'Headers 不是合法 JSON', true); return; }
        if (!headers || typeof headers !== 'object' || Array.isArray(headers)) {
          this._setDock('err', 'Headers 必须是 JSON 对象', true);
          return;
        }
      } else {
        headers = {};
        ((entry && entry.request && entry.request.headers) || []).forEach(x => { if (x && x.name) headers[x.name] = x.value; });
      }

      let body;
      const collected = this.collectBody();
      if (collected !== null) body = collected;
      else if (this._rawBody) body = this._rawBody;

      this._sending = true;
      this._setButtonsEnabled(false);
      this._setDock('busy', '正在发送自定义请求…', true);
      try {
        const r = await HarAPI.customSend({ url, method, headers, body });
        if (r && r.ok) this._setDock('ok', '自定义请求已发送（HTTP ' + r.status + '）', true);
        else this._setDock('err', r ? '自定义请求失败（HTTP ' + r.status + '）' : '自定义请求失败', true);
        return r;
      } catch (e) {
        log.err('自定义请求异常', e);
        this._setDock('err', '自定义请求异常：' + ((e && e.message) || e), true);
      } finally {
        this._sending = false;
        this._setButtonsEnabled(true);
      }
    },

    /* ---------- 显隐 / 轮询 ---------- */
    _anim(ms) {
      const p = this.panel;
      if (!p) return;
      p.classList.add('wx-animating');
      clearTimeout(this._animT);
      this._animT = setTimeout(() => {
        const el = this.panel;
        if (el) el.classList.remove('wx-animating');
      }, ms || 260);
    },

    show() {
      const p = this.panel;
      if (!p) return;
      const first = !this.visible;
      this.visible = true;
      this._noGrow = false;
      clearTimeout(this._hideT);
      p.style.display = 'flex';
      if (first) {
        // 先回到初始态再打开，过渡才有起点
        p.classList.remove('wx-open');
        void p.offsetWidth;
        p.classList.add('wx-open');
      }
      this.refreshSubmitInfo(false);
      this._refreshScale(true);
      this.update(this._engine);
    },
    hide(instant) {
      const p = this.panel;
      if (!p || !this.visible) return;
      this.visible = false;
      if (instant) {
        p.classList.remove('wx-open');
        p.style.display = 'none';
        return;
      }
      p.classList.remove('wx-open');
      clearTimeout(this._hideT);
      this._hideT = setTimeout(() => {
        const el = this.panel;
        if (el && !this.visible) el.style.display = 'none';
      }, 220);
    },

    toggle(show) {
      if (show === undefined) show = !this.visible;
      if (show) this.show(); else this.hide();
      return this.visible;
    },

    // 彻底拆掉面板与所有 UI 侧监听（关闭 warpX 时调用）
    // panelRef：关闭动画结束后才真正移除的那个面板；期间又开了新面板就不拆
    destroy(panelRef) {
      if (panelRef && this.panel && this.panel !== panelRef) return;
      const p = panelRef || this.panel;
      clearInterval(this._poll);
      this._poll = 0;
      this._refs = null;      // 面板节点即将销毁，缓存的引用一并失效
      clearTimeout(this._hideT);
      clearTimeout(this._animT);
      clearTimeout(this._morphT);
      clearTimeout(this._morphInT);
      if (this._fitRaf) { cancelAnimationFrame(this._fitRaf); this._fitRaf = 0; }
      if (this._arrangeRaf) { cancelAnimationFrame(this._arrangeRaf); this._arrangeRaf = 0; }
      if (this._ro) { try { this._ro.disconnect(); } catch (e) { /* 忽略 */ } this._ro = null; }
      if (this._onViewport) {
        window.removeEventListener('resize', this._onViewport, true);
        window.removeEventListener('orientationchange', this._onViewport, true);
        if (window.visualViewport) window.visualViewport.removeEventListener('resize', this._onViewport, true);
        this._onViewport = null;
      }
      if (p && p.parentNode) p.parentNode.removeChild(p);
      [UI_STYLE_ID, UI_CQ_ID].forEach((id) => {
        const st = document.getElementById(id);
        if (st && st.parentNode) st.parentNode.removeChild(st);
      });

      this.panel = null;
      this.visible = false;
      this._minimized = false;
      this._morphing = false;
      this._noGrow = false;
      this._restoreRect = null;
      this._tableShown = false;
      this._dockRendered = '';
      this._dockState = { kind: 'idle', text: 'HAR 未捕获提交请求' };
      this._htmlReportText = '';
      this.htmlVisible = false;
      this.hintsVisible = false;
      this.advancedVisible = false;
      this._engine = null;
      this._entryRef = undefined;
      this._lastEntrySig = '';
    },

    _setText(el, text) {
      if (el && el.textContent !== text) el.textContent = text;
    },

    // 绑定一次面板根节点上的常用节点，避免 400ms 一次的轮询里反复 querySelector
    _ref(name) {
      const p = this.panel;
      if (!p) return null;
      if (!this._refs || this._refs.root !== p) {
        const root = p;
        this._refs = {
          root,
          state: root.querySelector('[data-state]'),
          progress: root.querySelector('[data-progress]'),
          fill: root.querySelector('[data-fill]'),
          har: root.querySelector('[data-har]'),
          bankCount: root.querySelector('[data-bank-count]'),
          session: root.querySelector('[data-session-state]')
        };
      }
      return this._refs[name] || null;
    },

    update(engine) {
      const p = this.panel;
      if (!p) return;
      engine = engine || this._engine;
      const rows = (engine && engine.rows) || [];
      this._setText(this._ref('state'), engine ? engine.state : 'idle');
      this._setText(this._ref('progress'), ((engine && engine.cursor) || 0) + ' / ' + rows.length);
      this._setText(this._ref('fill'), String((engine && engine.fillCount) || 0));
      this._setText(this._ref('har'), String(HARRecorder.entries.length));
      this._setText(this._ref('bankCount'), String(rows.length));
      const sess = Session.id
        ? ('会话 ' + Session.id + ' · ' + (((Session.meta && Session.meta.origins) || []).length) + ' 域' + (Session.pending ? '（有可接续记录，点“接续本场”）' : ''))
        : '会话 未接续';
      this._setText(this._ref('session'), sess);
      if (rows.length && !this._tableShown) this.renderTable(rows);

      const entry = HARRecorder.lastSubmitEntry();
      if (entry !== this._entryRef) this.refreshSubmitInfo(true);
      else this._refreshDockFromState();
    }
  };

  /* ============ 启动 ============ */
  // engine 提前声明：setRows() 等上面的工具函数要引用它（let 有 TDZ，声明必须早于任何调用）

  let _noAnswerNoticeShown = false;
  function safeDetect() {
    let d = null;
    try { d = BankDetector.detect(); } catch (e) { log.warn('题库探测异常', e); return null; }
    if (!d) {
      // 题目接口只有题干+选项、没有答案字段时，明确告知而不是静默“未检测到题库”
      const notice = BankDetector.lastNotice;
      if (notice && !_noAnswerNoticeShown) {
        _noAnswerNoticeShown = true;
        log.warn(notice);
        try { if (typeof UI !== 'undefined' && UI.showBanner) UI.showBanner(notice); } catch (e) { /* 忽略 */ }
      }
      return null;
    }
    let r = null;
    try { r = runOnBank(d.bank, d.fields, false); } catch (e) { r = null; }
    if (!r || r.errors.length || !r.rows.length) {
      try { r = runOnBank(d.bank, d.fields, true); } catch (e) { r = null; }
    }
    if (!r || !r.rows.length) return null;
    return { rows: r.rows, source: d.sourceLabel || 'auto', bank: d.bank, fields: d.fields };
  }

  function installBridge() {
    window.addEventListener('message', async (ev) => {
      if (ev.source !== window || !ev.data || ev.data.type !== 'WARPX_MSG_TO_MAIN') return;
      const id = ev.data.id;
      const action = ev.data.action;
      let data = { ok: false };
      try {
        if (action === 'status') {
          const light = !!ev.data.light;
          const tg = (appActive && !light) ? DomProbe.resolveTargets() : null;
          // 顶层没有题目时，顺带问一下内嵌框架：popup 里“题目 N 个”才对得上实际在答的页面
          let frameInfo = null;
          if (appActive && !light) {
            try { frameInfo = await FrameAgent.count(); } catch (e) { frameInfo = null; }
          }
          data = {
            ready: appActive,
            active: appActive,
            uiVisible: !!(UI.panel && UI.visible),
            state: engine ? engine.state : 'idle',
            cursor: engine ? engine.cursor : 0,
            total: engine && engine.rows ? engine.rows.length : 0,
            har: HARRecorder.entries.length,
            groups: tg ? (tg.questionGroups || []).length : 0,
            frames: frameInfo,
            version: CONFIG.version,
            page: {
              title: document.title || '',
              host: (typeof location !== 'undefined' && location.host) || '',
              url: (typeof location !== 'undefined' && location.href) ? location.href.split('#')[0] : ''
            },
            html: (HtmlAnalyzer.last && {
              bytes: HtmlAnalyzer.last.bytes,
              blocks: HtmlAnalyzer.last.inline.blocks.length
            }) || null
          };
        } else if (action === 'activate') {
          data = App.activate();
        } else if (action === 'deactivate') {
          data = App.deactivate();
        } else if (action === 'ui') {
          // 显示 -> 开启并展开；隐藏 -> 只收面板，监听保持
          data = ev.data.show ? App.activate() : App.hidePanel();
          data = { ok: true, active: appActive, visible: !!(UI.panel && UI.visible), from: action };
        } else if (action === 'htmlAnalyze') {
          const rep = await UI.analyzeHTML();
          data = rep ? {
            ok: true,
            bytes: rep.bytes,
            blocks: rep.inline.blocks.length,
            questionCount: rep.findings.questionCount,
            summary: rep.text.split('\n').slice(0, 4).join(' / ')
          } : { ok: false, error: '题库检测失败' };
        } else {
          data = { ok: false, error: 'unknown action:' + String(action) };
        }
      } catch (e) {
        data = { ok: false, error: String((e && e.message) || e) };
      }
      try { window.postMessage({ type: 'WARPX_MSG_TO_ISOLATED', id, data }, '*'); } catch (e) { /* 忽略 */ }
    });
  }

  function pingReady() {
    try { window.postMessage({ type: 'WARPX_READY' }, '*'); } catch (e) { /* 忽略 */ }
  }

  // 页面看起来像答题页时才有必要扫 window（避免在普通网站上反复遍历）
  function looksLikeQuizPage() {
    try {
      return !!document.querySelector(
        'input[type=radio],input[type=checkbox],select,textarea,' +
        '[role=radio],[role=checkbox],.option,[data-o],[data-option],fieldset,[data-question]'
      );
    } catch (e) { return false; }
  }

  // 持续探测：题库没了就一直测，直到拿到为止（指数退避，最长 15 秒一次）
  function installDetectRetry() {
    let delay = 1500;
    let stopped = false;
    let timer = null;
    const stop = () => { stopped = true; if (timer) { clearTimeout(timer); timer = null; } };

    // 探测一次并落地；成功返回 true。定时器与 MutationObserver 两条路径共用。
    const tryApply = (reason) => {
      const d = safeDetect();
      if (!d) return false;
      setRows(d.rows);
      store().bank = d.bank;
      store().fields = d.fields;
      if (UI.panel) UI.renderTable(d.rows);
      log.ok(reason + '探测到题库：' + d.rows.length + ' 题');
      try { Session.save(); } catch (e) { /* 忽略 */ }
      stop();
      return true;
    };
    const done = () => !!(engine && engine.rows && engine.rows.length);

    const tick = () => {
      timer = null;
      if (stopped || !engine || done()) { stop(); return; }
      // 只在该页面确实像答题页时才扫；不像的话继续等（不消耗遍历成本）
      if (looksLikeQuizPage() && tryApply('延迟')) return;
      delay = Math.min(15000, Math.round(delay * 1.4));
      timer = setTimeout(tick, delay);
    };
    timer = setTimeout(tick, delay);

    // SPA：题目一渲染就立刻再测一次，不必等定时器
    let pending = false;
    try {
      const mo = new MutationObserver(() => {
        if (stopped) { try { mo.disconnect(); } catch (e) { /* 忽略 */ } return; }
        if (pending || !engine || done()) return;
        if (!looksLikeQuizPage()) return;
        pending = true;
        setTimeout(() => {
          pending = false;
          if (stopped || !engine || done()) return;
          if (tryApply('DOM 变化后')) { try { mo.disconnect(); } catch (e) { /* 忽略 */ } }
        }, 400);
      });
      mo.observe(document.documentElement, { childList: true, subtree: true });
    } catch (e) { /* 忽略 */ }

    return stop;
  }

  /* ============ 开关：面板打开才挂监听 ============ */
  // 页面上默认只留消息桥；HAR 监听、题库探测、热键、验证码守卫、面板全部等“开启”后再装。
  let stopDetectRetry = null;
  let appActive = false;

  const App = {
    _closeT: null,
    get active() { return appActive; },
    get visible() { return !!(UI.panel && UI.visible); },

    activate() {
      try {
        clearTimeout(this._closeT);
        this._closeT = null;
        if (!engine) { engine = new AutoEngine([]); store().engine = engine; }
        if (!appActive) {
          Cursor.init();
          Focus.install();
          if (CONFIG.har.enabled) HARRecorder.start();
          const d = safeDetect();
          if (d) this._applyDetected(d);
          if (!stopDetectRetry) stopDetectRetry = installDetectRetry();
          Hotkey.install(engine);
          HumanChallengeGuard.install(engine);
          appActive = true;
          try { document.documentElement.setAttribute('data-warpx-main', '1'); } catch (e) { /* 忽略 */ }
          pingReady();
          log.ok('warpX 已开启：HAR 监听与页面检测已启用');
          if (CONFIG.auto.enabled) setTimeout(() => { if (appActive && engine) engine.fillOnly(); }, 1200);
        }
        UI.mount(engine);
        UI.show();
        // 跨域会话接续：尝试匹配同一场答题并恢复题库/进度/提交模板
        try {
          Session.load()
            .then(() => this._postState())
            .catch(() => { /* 会话恢复失败不影响开启流程 */ });
        } catch (e) { /* 忽略 */ }
        this._postState();
        return { ok: true, active: true, visible: true };
      } catch (e) {
        log.err('开启 warpX 失败', e);
        return { ok: false, error: String((e && e.message) || e) };
      }
    },

    // 彻底关闭：停监听、退热键、拆面板、清题库与 HAR 缓冲
    deactivate() {
      try {
        if (engine) { engine.stop(); engine.cursor = 0; engine.fillCount = 0; }
        setRows([]);
        HARRecorder.stop();
        HARRecorder.clear();
        Hotkey.uninstall();
        HumanChallengeGuard.uninstall();
        if (stopDetectRetry) { try { stopDetectRetry(); } catch (e) { /* 忽略 */ } stopDetectRetry = null; }
        Focus.uninstall();
        // 关闭前把会话快照落盘（不删除）：换域名重新开启时可自动接续同一场
        try { Session.save(true); } catch (e) { /* 忽略 */ }
        // 先播收起动画，淡出结束后再真正移除面板与样式
        const dying = UI.panel;
        UI.hide();
        clearTimeout(this._closeT);
        this._closeT = setTimeout(() => {
          this._closeT = null;
          try { UI.destroy(dying); } catch (e) { /* 忽略 */ }
        }, 240);
        const s = store();
        s.rows = [];
        s.bank = null;
        s.fields = null;
        HtmlSource.last = null;
        HtmlAnalyzer.last = null;
        _noAnswerNoticeShown = false;
        appActive = false;
        try { document.documentElement.removeAttribute('data-warpx-main'); } catch (e) { /* 忽略 */ }
        this._postState();
        log.warn('warpX 已关闭：监听、面板与暂存数据已清理');
        return { ok: true, active: false, visible: false };
      } catch (e) {
        log.err('关闭 warpX 失败', e);
        return { ok: false, error: String((e && e.message) || e) };
      }
    },

    // 只收面板：保留监听，供 popup 再次打开
    hidePanel() {
      UI.hide();
      this._postState();
      return { ok: true, active: appActive, visible: false };
    },

    _applyDetected(d) {
      if (!engine) return;
      setRows(d.rows);
      store().bank = d.bank;
      store().fields = d.fields;
      if (UI.panel) UI.renderTable(d.rows);
      try { Session.save(); } catch (e) { /* 忽略 */ }
    },

    _postState() {
      try { window.postMessage({ type: 'WARPX_STATE', active: appActive, visible: this.visible }, '*'); }
      catch (e) { /* 忽略 */ }
    }
  };

  // 简易环境识别：仅用于日志与兼容提示，不参与功能分支
  function detectEnv() {
    const ua = (typeof navigator !== 'undefined' && navigator.userAgent) || '';
    const pick = (re) => { const m = ua.match(re); return m ? m[1] : '?'; };
    if (/Edg\//.test(ua)) return { name: 'Edge', version: pick(/Edg\/([\d.]+)/), isChromium: true };
    if (/OPR\//.test(ua)) return { name: 'Opera', version: pick(/OPR\/([\d.]+)/), isChromium: true };
    if (/Firefox\//.test(ua)) return { name: 'Firefox', version: pick(/Firefox\/([\d.]+)/), isFirefox: true };
    if (!/Chrome|CriOS/.test(ua) && /Safari/.test(ua)) return { name: 'Safari', version: pick(/Version\/([\d.]+)/), isSafari: true };
    if (/Chrome\//.test(ua)) return { name: 'Chrome', version: pick(/Chrome\/([\d.]+)/), isChromium: true };
    return { name: 'Unknown', version: '?' };
  }

  function boot() {
    // 子框架：不渲染面板、不装 HAR/NetGuard，只装一个执行端，等顶层委派填答。
    // 题目整体在内嵌框架里的站点（含跨域）全靠这条路径。
    if (!IS_TOP) {
      try {
        engine = new AutoEngine([]);
        store().engine = engine;
        FrameWorker.install();
      } catch (e) { log.warn('子框架就绪失败', e); }
      return;
    }
    try {
      // 运行环境自检：区分 Chromium / Firefox / Safari，便于定位"读不到页面题库"的兼容问题
      const env = detectEnv();
      if (env.isFirefox) log.info('检测到 Firefox ' + env.version + '；world:MAIN 需要 128+');
      else if (env.isSafari) log.info('检测到 Safari ' + env.version + '；world:MAIN 需要 18.4+，更早版本由脚本注入兜底');

      engine = new AutoEngine([]);
      store().engine = engine;
      installBridge();
      try { FrameAgent.install(); } catch (e) { /* 忽略 */ }
      [0, 60, 200, 600, 1500, 3000].forEach(ms => setTimeout(pingReady, ms));
      log.ok('warpX 已载入 v' + CONFIG.version + '（' + env.name + ' ' + env.version + '）：未开启，点扩展图标打开面板后开始监听');
      if (CONFIG.ui.panel) App.activate();
    } catch (e) {
      log.err('warpX 启动失败', e);
    }
  }

  // 调试 / 自动化测试入口
  Object.defineProperty(window, '__WARPX__', {
    value: {
      version: CONFIG.version,
      config: CONFIG,
      ui: UI,
      har: HARRecorder,
      api: HarAPI,
      engine: () => engine,
      rows: () => (engine && engine.rows) || [],
      show: () => App.activate(),
      hide: () => App.hidePanel(),
      toggle: (v) => (v === undefined ? (App.visible ? App.hidePanel() : App.activate()) : (v ? App.activate() : App.hidePanel())),
      activate: () => App.activate(),
      deactivate: () => App.deactivate(),
      active: () => appActive,
      analyze: () => UI.analyzeHAR(),
      analyzeHTML: () => UI.analyzeHTML(),
      cursor: Cursor,
      focus: Focus,
      focusState: () => Focus.state(),
      setCursor: (on) => Cursor.setEnabled(on),
      focusGuard: FocusGuard,
      focusGuardState: () => FocusGuard.state(),
      setFocusGuard: (on) => FocusGuard.setEnabled(on),
      frame: FrameAgent,
      frameWorker: FrameWorker,
      frames: () => FrameAgent.count(),
      session: Session,
      sessionState: () => Session.state(),
      endSession: () => Session.clear(),
      setSessionAuto: (on) => Session.setAutoRestore(on),
      restoreSession: async () => Session.manualRestore(),
      stealth: Stealth,
      stealthState: () => Stealth.state(),
      setStealth: (on) => Stealth.setEnabled(on),
      html: () => HtmlSource.last,
      htmlReport: () => (HtmlAnalyzer.last ? HtmlAnalyzer.last.text : ''),
      downloadReport: () => HtmlAnalyzer.downloadReport(),
      arrange: () => UI.autoArrange(),
      minimize: () => { UI.minimize(); return UI._minimized; },
      restore: () => { UI.restore(); return UI._minimized; },
      refresh: () => UI.refreshSubmitInfo(true),
      _test: {
        runOnBank, scoreArray, analyzeQuestion, detectBanks, parseOptions,
        detectNumericBase, resolveAnswer, normalizeType, HARAnalyzer, BankDetector, DomProbe,
        HtmlSource, HtmlAnalyzer,
        packRows, unpackRows, FRAME_MSG, FRAME_RES,
        normalizeHints: (h) => HARAnalyzer.normalizeHints(h),
        scoreEntry: (entry, h) => HARAnalyzer._scoreEntry(entry, HARAnalyzer.normalizeHints(h)),
        pickGrading: (entries, score) => UI._pickGrading(entries, score),
        extractGrading: (obj) => UI._extractGrading(obj)
      }
    },
    enumerable: false,
    configurable: true
  });

  if (typeof document !== 'undefined' && document.documentElement) {
    if (document.body) boot();
    else document.addEventListener('DOMContentLoaded', boot, { once: true });
  }
})();

