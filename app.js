/* 황금부동산 — 매물 목록/상세 스크립트
   데이터: data/listings.json (sync_from_miniapp.py 로 생성), site-config.json (상호·연락처·푸터 정보) */

(function () {
  "use strict";

  var PAGE = 30;
  var KAKAO_FALLBACK = "https://open.kakao.com/o/sOMTHR1i";
  var CFG = {};
  var state = {
    all: [],
    shown: 0,
    types: [],          // 복수 선택. 비어 있으면 '전체' (예: ["창고","공장"])
    dong: "",
    deal: "",
    depMin: null, depMax: null,
    rentMin: null, rentMax: null,
    areaMin: null, areaMax: null,
    floor: "",
    opts: {},
    kw: "",
    sort: "area_asc",
    filtered: [],
    scrollY: 0,
    pins: {},           // slug -> [lat, lng] (data/pin-coords.json)
    dongs: {}           // loc  -> [lat, lng] (data/dong-coords.json, 좌표 없을 때 동 중심)
  };
  var detailMap = null;

  var FLOOR_LABEL = { "": "전체", "1": "1층", "b": "지하", "2up": "2층 이상" };
  var OPT_LABEL = {
    parking: "주차", yard: "마당·단독", truck: "대형차·진입",
    new: "신축", avail: "즉시입주", photo: "사진 있는 매물만"
  };
  var TYPE_SHORT = { "창고": "창고", "공장": "공장", "상가·사무실": "상가", "토지": "토지", "기타": "기타" };
  var TYPE_VALUES = ["창고", "공장", "상가·사무실", "토지", "기타"];   // 탭 순서

  /* ------------------------------------------------------------ 유형 복수 선택 */
  function typesAll() { return state.types.length === 0; }
  /* 탭 순서로 정리하고, 다섯 유형을 다 고르면 '전체'와 같으므로 비운다 */
  function normalizeTypes(list) {
    var src = list || [];
    var out = TYPE_VALUES.filter(function (t) { return src.indexOf(t) >= 0; });
    return out.length >= TYPE_VALUES.length ? [] : out;
  }
  function typesFromHash(v) {
    if (!v || v === "all") return [];
    return String(v).split(",").map(function (s) {
      try { return decodeURIComponent(s); } catch (e) { return s; }
    });
  }
  function typeHash() {
    return "#type=" + state.types.join(",");      // 예: #type=창고,공장
  }
  function typeTitle() {
    return state.types.length ? state.types.join(" · ") + " 매물" : "실시간 매물";
  }

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  /* ------------------------------------------------------------ 숫자·문자 */
  function fmt(n) { // 만원 단위 → '2억 5,000만'
    if (n === null || n === undefined || isNaN(n)) return "-";
    n = Math.round(n);
    if (n === 0) return "0";
    var eok = Math.floor(n / 10000);
    var man = n % 10000;
    var out = "";
    if (eok) out += eok.toLocaleString("ko-KR") + "억";
    if (man) out += (out ? " " : "") + man.toLocaleString("ko-KR") + "만";
    return out || "0";
  }
  function areaText(py) {
    if (!py) return "";
    var m2 = Math.round(py * 3.3058);
    return py.toLocaleString("ko-KR") + "평 (" + m2.toLocaleString("ko-KR") + "㎡)";
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function kakaoURL() {
    return CFG.kakao_url || KAKAO_FALLBACK;
  }
  function telHref() {
    return CFG.phone_href || ("tel:" + String(CFG.phone || "010-2660-2010").replace(/[^0-9+]/g, ""));
  }
  function smsHref() {
    return CFG.sms_href || ("sms:" + String(CFG.phone || "010-2660-2010").replace(/[^0-9+]/g, ""));
  }

  /* ------------------------------------------------------------ 사진 없을 때 도형 */
  var PH = {
    "창고": '<path d="M30 62V40l22-12 22 12v22" /><path d="M30 44h44" /><path d="M40 62V48h12v14" /><path d="M58 62V48h10v14" />',
    "공장": '<path d="M28 62V34l12 6v-6l12 6v-6l12 6v22z" /><path d="M56 44h12v18" /><path d="M34 62v-8h8v8" />',
    "상가·사무실": '<path d="M28 30h48v32H28z" /><path d="M28 42h48" /><path d="M38 42v20" /><path d="M50 42v20" /><path d="M62 42v20" />',
    "토지": '<path d="M30 58l7-20h18l7 20z" /><path d="M52 38V26" /><path d="M52 26h10l-3 5 3 5H52" /><path d="M26 62h52" />',
    "기타": '<path d="M30 32h40v30H30z" /><path d="M30 42h40" /><path d="M38 56h8" /><path d="M52 56h8" />'
  };
  function placeholder(type) {
    var d = PH[type] || PH["창고"];
    var svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300" width="300" height="300">' +
      '<defs><pattern id="g" width="12" height="12" patternUnits="userSpaceOnUse">' +
      '<path d="M12 0H0v12" fill="none" stroke="#e4e4e8" stroke-width="1"/></pattern></defs>' +
      '<rect width="300" height="300" fill="#f7f7f8"/>' +
      '<rect x="0" y="0" width="300" height="300" fill="url(#g)" opacity=".5"/>' +
      '<g transform="translate(122,96) scale(1.15)" fill="none" stroke="#c2c2c8" stroke-width="2.6" ' +
      'stroke-linecap="round" stroke-linejoin="round">' + d + "</g></svg>";
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }
  function photoOf(it) {
    return (it.photos && it.photos.length) ? it.photos[0] : placeholder(it.type);
  }

  /* ------------------------------------------------------------ 설정 반영 */
  function applyConfig(cfg) {
    CFG = cfg || {};
    var tel = (CFG.phone || "010-2660-2010").replace(/[^0-9+]/g, "");
    if (!CFG.phone_href) CFG.phone_href = "tel:" + tel;
    if (!CFG.sms_href) CFG.sms_href = "sms:" + tel;
    $$("[data-config]").forEach(function (el) {
      var k = el.getAttribute("data-config");
      var v = cfg[k];
      if (v) el.textContent = v;
    });
    $$("[data-config-href]").forEach(function (el) {
      var k = el.getAttribute("data-config-href");
      if (cfg[k]) el.setAttribute("href", cfg[k]);
      else if (k === "phone_href" && cfg.phone) el.setAttribute("href", "tel:" + cfg.phone.replace(/[^0-9+]/g, ""));
      else if (k === "sms_href" && cfg.phone) el.setAttribute("href", "sms:" + cfg.phone.replace(/[^0-9+]/g, ""));
    });
    if (cfg.brand) document.title = cfg.brand + (cfg.tagline ? " · " + cfg.tagline : "");
    // 값이 비어 있는 푸터 항목은 줄째로 숨긴다
    $$("#footerInfo [data-row]").forEach(function (row) {
      var dd = row.querySelector("dd");
      if (!dd || !dd.textContent.trim()) row.hidden = true;
    });
  }

  /* ------------------------------------------------------------ 오늘 새로 등록된 매물 */
  /* 오늘 날짜(한국시간 YYYY-MM-DD). 자정이 지나면 new_on 과 달라져 자동으로 일반 매물로 돌아간다. */
  function kstToday() {
    return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
  }
  function isToday(it) {
    return !!it && !!it.new_on && it.new_on === kstToday();
  }
  /* 자정 직후 열린 화면도 날짜가 바뀌면 다시 정렬·칠하게 한다 */
  function scheduleMidnightRefresh() {
    var now = Date.now();
    var k = new Date(now + 9 * 3600 * 1000);
    var nextKstMidnight = Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate() + 1) - 9 * 3600 * 1000;
    var ms = Math.max(1000, nextKstMidnight - now + 500);
    setTimeout(function () {
      lastRenderSig = "";
      applyFilters();
      scheduleMidnightRefresh();
    }, ms);
  }

  /* ------------------------------------------------------------ 필터 */
  function numOrNull(v) {
    var s = String(v == null ? "" : v).replace(/[,\s]/g, "");
    if (!s) return null;
    var n = parseFloat(s);
    return isNaN(n) ? null : n;
  }
  function bound(v) { var n = numOrNull(v); return (n === null || n <= 0) ? null : n; }
  function hasRange(min, max) { return min !== null || max !== null; }
  function inRange(v, min, max) {
    if (!hasRange(min, max)) return true;
    if (v === null || v === undefined || v === "" || isNaN(v)) return false;
    if (min !== null && v < min) return false;
    if (max !== null && v > max) return false;
    return true;
  }
  function rangeText(min, max) {
    if (min !== null && max !== null) return fmt(min) + "~" + fmt(max);
    if (max !== null) return fmt(max) + " 이하";
    if (min !== null) return fmt(min) + " 이상";
    return "";
  }
  function areaRangeText(min, max) {
    function n(v) { return v.toLocaleString("ko-KR"); }
    if (min !== null && max !== null) return n(min) + "~" + n(max) + "평";
    if (max !== null) return n(max) + "평 이하";
    if (min !== null) return n(min) + "평 이상";
    return "";
  }

  /* 층수: floors 배열 + area_text/title 표기에서 함께 읽는다 (한 번만 계산)
     — floor_total은 '3층 / 917㎡'처럼 면적이 섞여 오는 경우가 있어 쓰지 않는다 */
  function floorsOf(it) {
    if (it.__floors) return it.__floors;
    var seen = {}, out = [];
    function add(n) { if (n && !seen[n]) { seen[n] = 1; out.push(n); } }
    (it.floors || []).forEach(function (f) { add(+f); });
    var text = [it.area_text, it.title].join(" ");
    var re = /((?:지하|[Bb])\s*)?(\d{1,2})\s*층/g, m;
    while ((m = re.exec(text))) add(m[1] ? -parseInt(m[2], 10) : parseInt(m[2], 10));
    it.__floors = out;
    return out;
  }

  function hayOf(it) {
    if (it.__hay == null) {
      it.__hay = [it.title, it.desc, it.area_text, it.floor_total, it.yongdo, it.avail]
        .join(" ").toLowerCase();
    }
    return it.__hay;
  }

  /* 특징·옵션 칩 매칭 (title · desc · feat · badges · avail · photos) */
  var OPT_TESTS = {
    parking: function (it) {
      return (!!it.feat && Number(it.feat.parking) > 0) || /주차/.test(hayOf(it));
    },
    yard: function (it) {
      return (!!it.feat && !!it.feat.yard) || /마당|단독/.test(hayOf(it));
    },
    truck: function (it) {
      return (!!it.feat && (Number(it.feat.truckTon) > 0 || !!it.feat.freightTon)) ||
        /대형차|진입|트럭|톤/.test(hayOf(it));
    },
    "new": function (it) {
      return (it.badges || []).indexOf("신축") >= 0 || /신축/.test(hayOf(it));
    },
    avail: function (it) {
      return (it.badges || []).indexOf("즉시입주") >= 0 || /즉시/.test(hayOf(it));
    },
    photo: function (it) {
      return !!(it.photos && it.photos.length);
    }
  };

  function activeOptKeys() {
    return Object.keys(OPT_LABEL).filter(function (k) { return !!state.opts[k]; });
  }

  var lastRenderSig = "";

  function applyFilters() {
    var kw = state.kw.trim().toLowerCase();
    var optKeys = activeOptKeys();
    var out = state.all.filter(function (it) {
      if (!typesAll() && state.types.indexOf(it.type) < 0) return false;
      if (state.dong && it.loc !== state.dong) return false;
      if (state.deal && (it.deal || "").indexOf(state.deal) < 0) return false;
      if (!inRange(it.deposit == null ? null : it.deposit, state.depMin, state.depMax)) return false;
      if (!inRange(it.rent == null ? null : it.rent, state.rentMin, state.rentMax)) return false;
      if (!inRange(it.area_py == null ? null : it.area_py, state.areaMin, state.areaMax)) return false;
      if (state.floor) {
        var fs = floorsOf(it);
        if (state.floor === "1") {
          if (fs.indexOf(1) < 0) return false;
        } else if (state.floor === "b") {
          if (!fs.some(function (f) { return f < 0; })) return false;
        } else if (state.floor === "2up") {
          if (!fs.some(function (f) { return f >= 2; })) return false;
        }
      }
      for (var i = 0; i < optKeys.length; i++) {
        if (!OPT_TESTS[optKeys[i]](it)) return false;
      }
      if (kw) {
        var hay = [it.title, it.desc, it.loc, it.region, it.type, it.yongdo, it.floor_total]
          .join(" ").toLowerCase();
        if (kw.split(/\s+/).some(function (t) { return t && hay.indexOf(t) < 0; })) return false;
      }
      return true;
    });

    out.sort(function (a, b) {
      switch (state.sort) {
        case "area_asc":
          // 오늘 새로 등록된 매물을 항상 맨 위로, 그 안에서 작은 평수 → 큰 평수 (평수 없으면 뒤)
          return ((isToday(a) ? 0 : 1) - (isToday(b) ? 0 : 1)) ||
            (a.area_py == null ? 1e9 : a.area_py) - (b.area_py == null ? 1e9 : b.area_py);
        case "rent":
          return (a.rent == null ? 1e9 : a.rent) - (b.rent == null ? 1e9 : b.rent);
        case "dep":
          return (a.deposit == null ? 1e9 : a.deposit) - (b.deposit == null ? 1e9 : b.deposit);
        case "area":
          return (b.area_py || 0) - (a.area_py || 0);
        default:
          return String(b.updated || "").localeCompare(String(a.updated || "")) || a.title.localeCompare(b.title);
      }
    });

    state.filtered = out;

    // 결과·조건이 그대로면 DOM을 다시 그리지 않는다.
    // (범위 입력칸에서 빠져나오는 blur→change때 칩을 다시 그리면, 누르던 × 의 클릭이 사라진다)
    var sig = state.types.join(",") + "|" + state.sort + "|" +
      out.map(function (it) { return it.slug; }).join(",") + "|" +
      conditionList().map(function (c) { return c.label; }).join(",");
    if (sig === lastRenderSig) return;
    lastRenderSig = sig;

    state.shown = Math.min(PAGE, out.length);
    renderHead();
    renderGrid();
    renderActiveBar();
  }

  function renderHead() {
    var label = typeTitle();
    if (state.dong) label = shortLoc(state.dong) + " " + label;
    $("#listTitle").textContent = label;
    $("#resultCount").textContent = state.filtered.length.toLocaleString("ko-KR");
    var ac = $("#advResultCount");
    if (ac) ac.textContent = state.filtered.length.toLocaleString("ko-KR");

    var bits = [];
    if (state.dong) bits.push(shortLoc(state.dong));
    if (state.deal) bits.push(state.deal);
    if (hasRange(state.depMin, state.depMax)) bits.push("보증 " + rangeText(state.depMin, state.depMax));
    if (hasRange(state.rentMin, state.rentMax)) bits.push("월 " + rangeText(state.rentMin, state.rentMax));
    if (hasRange(state.areaMin, state.areaMax)) bits.push("면적 " + areaRangeText(state.areaMin, state.areaMax));
    if (state.floor) bits.push(FLOOR_LABEL[state.floor]);
    activeOptKeys().forEach(function (k) { bits.push(OPT_LABEL[k]); });
    if (state.kw) bits.push('"' + state.kw + '"');
    $("#resultNote").textContent = bits.length ? "· " + bits.join(" · ") : "";

    var n = conditionList().length;
    var badge = $("#advCountBadge");
    if (badge) {
      badge.hidden = n === 0;
      badge.textContent = n;
    }
  }

  /* --------------------------------------------- 적용 중인 조건 요약 칩 */
  function conditionList() {
    var list = [];
    if (state.dong) list.push({ label: shortLoc(state.dong), clear: function () { state.dong = ""; } });
    if (state.deal) list.push({ label: state.deal, clear: function () { state.deal = ""; } });
    if (hasRange(state.depMin, state.depMax)) list.push({
      label: "보증금 " + rangeText(state.depMin, state.depMax),
      clear: function () { state.depMin = null; state.depMax = null; }
    });
    if (hasRange(state.rentMin, state.rentMax)) list.push({
      label: "월세 " + rangeText(state.rentMin, state.rentMax),
      clear: function () { state.rentMin = null; state.rentMax = null; }
    });
    if (hasRange(state.areaMin, state.areaMax)) list.push({
      label: "면적 " + areaRangeText(state.areaMin, state.areaMax),
      clear: function () { state.areaMin = null; state.areaMax = null; }
    });
    if (state.floor) list.push({
      label: FLOOR_LABEL[state.floor],
      clear: function () { state.floor = ""; }
    });
    activeOptKeys().forEach(function (k) {
      list.push({ label: OPT_LABEL[k], clear: function () { delete state.opts[k]; } });
    });
    if (state.kw) list.push({ label: '"' + state.kw + '"', clear: function () { state.kw = ""; $("#kw").value = ""; } });
    return list;
  }

  function renderActiveBar() {
    var bar = $("#activeBar"), ul = $("#activeList");
    if (!bar || !ul) return;
    var list = conditionList();
    bar.hidden = list.length === 0;
    ul.innerHTML = list.map(function (c, i) {
      return '<li class="cond"><span>' + esc(c.label) + '</span>' +
        '<button type="button" class="cond__x" data-i="' + i + '" aria-label="' + esc(c.label) + ' 조건 해제">×</button></li>';
    }).join("");
    ul.onclick = function (e) {
      var b = e.target.closest("button[data-i]");
      if (!b) return;
      var c = list[+b.getAttribute("data-i")];
      if (!c) return;
      c.clear();
      refreshFilterUI();
    };
  }

  /* --------------------------------------------- 조건 UI ↔ 상태 동기화 */
  function setSelect(sel, v) {
    if (!sel) return;
    var ok = Array.prototype.some.call(sel.options, function (o) { return o.value === v; });
    sel.value = ok ? v : "";
  }

  function syncInputs(force) {
    function put(id, v) {
      var el = $(id);
      if (el && (force || document.activeElement !== el)) el.value = (v === null ? "" : v);
    }
    put("#aDepMin", state.depMin); put("#aDepMax", state.depMax);
    put("#aRentMin", state.rentMin); put("#aRentMax", state.rentMax);
    put("#aAreaMin", state.areaMin); put("#aAreaMax", state.areaMax);
  }

  function syncSelects() {
    setSelect($("#fDong"), state.dong);
    setSelect($("#fDeal"), state.deal);
    setSelect($("#fSort"), state.sort);
  }

  /* 메인 필터바 '📷 사진만' 체크 ↔ state.opts.photo 양방향 동기화 */
  function syncPhotoToggle() {
    var on = !!state.opts.photo;
    var cb = $("#fPhoto");
    if (cb) cb.checked = on;
    var pill = $("#fPhotoPill");
    if (pill) pill.classList.toggle("is-on", on);
  }

  function syncChips() {
    $$("#floorChips .chip").forEach(function (b) {
      var on = b.getAttribute("data-floor") === state.floor;
      b.classList.toggle("is-on", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    $$("#optChips .chip").forEach(function (b) {
      var on = !!state.opts[b.getAttribute("data-opt")];
      b.classList.toggle("is-on", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    syncPhotoToggle();
  }

  function readRangeInputs() {
    state.depMin = bound($("#aDepMin").value);
    state.depMax = bound($("#aDepMax").value);
    state.rentMin = bound($("#aRentMin").value);
    state.rentMax = bound($("#aRentMax").value);
    state.areaMin = bound($("#aAreaMin").value);
    state.areaMax = bound($("#aAreaMax").value);
  }

  function refreshFilterUI(force) {
    syncInputs(force);
    syncSelects();
    syncChips();
    applyFilters();
  }

  function resetAllFilters() {
    state.dong = ""; state.deal = ""; state.kw = "";
    state.depMin = state.depMax = null;
    state.rentMin = state.rentMax = null;
    state.areaMin = state.areaMax = null;
    state.floor = ""; state.opts = {}; state.sort = "area_asc";
    $("#kw").value = "";
    $("#fDong").value = "";
    $("#fDeal").value = "";
    $("#fSort").value = "area_asc";
    refreshFilterUI(true);
  }

  /* 상세 조건검색 패널 열기/닫기 */
  function setAdvOpen(open, focusKw) {
    var panel = $("#advPanel"), btn = $("#advToggle"), icon = $("#searchBtn");
    if (!panel || !btn) return;
    panel.hidden = !open;
    document.body.classList.toggle("adv-open", open);
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    if (icon) icon.setAttribute("aria-expanded", open ? "true" : "false");
    if (!open) return;
    if (focusKw) {
      var kw = $("#kw");
      if (kw) setTimeout(function () { kw.focus({ preventScroll: true }); }, 40);
    }
    // 패널 머리가 헤더·탭 바로 밑에 오도록 스크롤 (아니면 패널이 화면 밖으로 나간다)
    var head = ($("#header").offsetHeight || 0) + ($("#tabsBar").offsetHeight || 0);
    var r = panel.getBoundingClientRect();
    if (r.top < head + 4 || r.bottom > window.innerHeight - 8) {
      window.scrollTo({ top: Math.max(0, r.top + window.scrollY - head - 6), behavior: "smooth" });
    }
  }

  /* ------------------------------------------------------------ 카드 */
  function cardNo(it) { return "No." + String(it.slug || "").slice(0, 5).toUpperCase(); }
  function shortLoc(loc) {
    return String(loc || "").replace(/^경기\s*/, "");
  }
  function dongOf(it) {
    return shortLoc(it.loc).replace(/\s*일대$/, "");
  }
  function pyText(py) {
    if (py < 100 && py % 1) return py.toFixed(1);
    return Math.round(py).toLocaleString("ko-KR");
  }
  function areaLine(it) {
    if (!it.area_py) return "";
    var m2 = Math.round(it.area_py * 3.3058);
    var label = (it.type === "토지" || it.type === "기타") ? "면적 " : "전용 ";
    return label + m2.toLocaleString("ko-KR") + "㎡(" + pyText(it.area_py) + "평)";
  }
  function floorLine(it) {
    var fs = floorsOf(it);
    if (!fs.length) return "";
    var low = Math.min.apply(null, fs), high = Math.max.apply(null, fs);
    function f(v) { return v < 0 ? "지하" + Math.abs(v) : String(v); }
    var m = /^(\d{1,2})층$/.exec(it.floor_total || "");
    var total = m ? parseInt(m[1], 10) : null;
    if (fs.length === 1 && total && total > Math.abs(low) + 0) return f(low) + "/" + total + "층";
    if (low === high) return f(low) + "층";
    return f(low) + "~" + f(high) + "층";
  }
  function featText(it) {
    var s = String(it.desc || it.title || "").replace(/\s+/g, " ").trim();
    return s;
  }
  function priceHTML(it) {
    var out = [];
    var hasPairs = !!(it.pairs && it.pairs.length);
    if (it.sale) {
      out.push('<span class="deal">매매</span><strong>' + esc(fmt(it.sale)) + "</strong>");
      if (hasPairs) {
        out.push('<span class="sep">/</span><span class="deal">월</span><strong>' + esc(fmt(it.rent)) + "</strong>");
        if (it.pairs.length > 1) out.push('<span class="etc">외 ' + (it.pairs.length - 1) + "</span>");
      }
      return out.join("");
    }
    if (hasPairs) {
      if (it.deposit) {
        out.push('<span class="deal">월세</span><strong>' + esc(fmt(it.deposit)) + "</strong>");
        out.push('<span class="sep">/</span><strong>' + esc(fmt(it.rent)) + "</strong>");
      } else {
        out.push('<span class="deal">월세</span><strong>' + esc(fmt(it.rent)) + "</strong>");
        out.push('<span class="etc">보증금 없음</span>');
      }
      if (it.pairs.length > 1) out.push('<span class="etc">외 ' + (it.pairs.length - 1) + "</span>");
      return out.join("");
    }
    if (it.deposit != null || it.rent != null) {
      out.push('<span class="deal">임대</span><strong class="is-text">조건 문의</strong>');
      return out.join("");
    }
    return '<strong class="is-text">조건 문의</strong>';
  }
  function badgesHTML(it) {
    return (it.badges || []).map(function (b) {
      var cls = b === "추천" ? "badge--accent" : "badge--green";
      return '<span class="badge ' + cls + '">' + esc(b) + "</span>";
    }).join("");
  }

  /* 카드 전체가 상세(#listing/slug)로 가는 링크 (빌드업 세로형 4열 카드) */
  function cardHTML(it) {
    var href = "#listing/" + encodeURIComponent(it.slug);
    var media = photoOf(it);
    var badges = badgesHTML(it);
    if (isToday(it)) badges = '<span class="badge badge--today">오늘</span>' + badges;
    var dealWord = (it.deal || (it.sale ? "매매" : "임대")).replace("임대/매매", "임대·매매");
    var typeLabel = TYPE_SHORT[it.type] || it.type;
    var head = (it.title && it.title.length > 4) ? it.title : ("[" + typeLabel + "] " + dongOf(it) + " " + dealWord);
    var locText = shortLoc(it.loc).replace(/\s*일대$/, "");
    var areaBit = it.area_py ? ('<span><b>면적</b>' + pyText(it.area_py) + '평</span>') : "";
    var floorText = floorLine(it);
    var floorBit = floorText ? ('<span><b>층수</b>' + esc(floorText) + '</span>') : ('<span><b>유형</b>' + esc(typeLabel) + '</span>');

    return '' +
      '<a class="card' + (isToday(it) ? " item--today" : "") + '" href="' + href + '" aria-label="' + esc(it.title) + ' 매물 소개 보기">' +
        '<span class="card__media">' +
          '<img src="' + media + '" alt="' + esc(it.type + " " + dongOf(it)) + ' 매물 사진" loading="lazy" decoding="async">' +
          (badges ? '<span class="card__badges">' + badges + "</span>" : "") +
        "</span>" +
        '<span class="card__body">' +
          '<span class="card__no">매물번호 ' + esc(cardNo(it).replace(/^No\./, "")) + "</span>" +
          '<span class="card__title">' + esc(head) + "</span>" +
          '<span class="card__loc">' +
            '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" aria-hidden="true"><path d="M12 21s-6-5.3-6-10a6 6 0 1 1 12 0c0 4.7-6 10-6 10Z" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="11" r="2" stroke="currentColor" stroke-width="1.8"/></svg>' +
            esc(locText) +
          "</span>" +
          '<span class="card__specs">' + areaBit + floorBit + "</span>" +
          '<span class="card__price">' + priceHTML(it) + "</span>" +
        "</span>" +
      "</a>";
  }

  function renderGrid() {
    var slice = state.filtered.slice(0, state.shown);
    $("#grid").innerHTML = slice.map(cardHTML).join("");
    $("#empty").hidden = state.filtered.length > 0;
    var rest = state.filtered.length - state.shown;
    var btn = $("#moreBtn");
    btn.hidden = rest <= 0;
    $("#moreCount").textContent = rest > 0 ? "(+" + rest.toLocaleString("ko-KR") + ")" : "";
  }

  /* ------------------------------------------------------------ 상세 */
  function slugFromHash() {
    var h = (location.hash || "").replace(/^#/, "");
    var m = h.match(/^listing\/(.+)$/);
    return m ? decodeURIComponent(m[1]) : null;
  }

  function featRows(f) {
    var rows = [];
    if (!f) return rows;
    if (f.parking) rows.push(["주차", Number(f.parking) + "대"]);
    if (f.height) rows.push(["층고", Number(f.height) + "m"]);
    if (f.powerKw) rows.push(["전력", Number(f.powerKw).toLocaleString("ko-KR") + "kW"]);
    if (f.truckTon) rows.push(["차량 진입", f.truckTon + "톤"]);
    if (f.freight) rows.push(["화물 엘리베이터", f.freightTon ? f.freightTon + "톤" : "있음"]);
    else if (f.freightTon) rows.push(["화물 엘리베이터", f.freightTon + "톤"]);
    if (f.elevator) rows.push(["엘리베이터", "있음"]);
    if (f.mfg) rows.push(["제조", "가능"]);
    if (f.yard) rows.push(["마당", "있음"]);
    if (f.cold) rows.push(["냉동·냉장", "있음"]);
    if (f.wc) rows.push(["화장실", Number(f.wc) + "개"]);
    if (f.dir) rows.push(["방향", String(f.dir)]);
    if (f.str) rows.push(["구조", String(f.str)]);
    return rows;
  }

  function descHTML(it) {
    var raw = String(it.desc || "").trim();
    var paras = raw ? raw.split(/\n+/).map(function (s) { return s.trim(); }).filter(Boolean) : [];
    if (!paras.length) paras = [String(it.title || "").trim()];

    var long = raw.replace(/\s+/g, " ").length > 520 || paras.length > 6;
    var body = paras.map(function (p) {
      return "<p>" + esc(p) + "</p>";
    }).join("");

    var floorLines = String(it.area_text || "").split("\n").map(function (s) { return s.trim(); }).filter(Boolean);
    var floorsHTML = floorLines.length > 1
      ? '<div class="desc__floors"><h4>면적 상세</h4><ul>' +
        floorLines.map(function (l) { return "<li>" + esc(l) + "</li>"; }).join("") + "</ul></div>"
      : "";

    if (!raw && !paras[0]) {
      return '<section class="desc"><div class="desc__card"><h3>매물 소개</h3>' +
        '<p class="desc__empty">상세 소개글은 준비 중입니다. 조건·현장 확인은 전화나 카톡으로 문의해 주세요.</p></div></section>';
    }

    return '<section class="desc"><div class="desc__card">' +
      "<h3>매물 소개</h3>" +
      '<div class="desc__body' + (long ? " is-clamped" : "") + '" id="descBody">' + body + "</div>" +
      (long ? '<button class="desc__more" id="descMore" type="button">매물 소개 더 보기</button>' : "") +
      floorsHTML +
      "</div></section>";
  }

  function detailHTML(it) {
    var photos = (it.photos && it.photos.length) ? it.photos : [placeholder(it.type)];
    var badges = (it.badges || []).map(function (b) {
      var cls = b === "추천" ? "badge--accent" : (b === "신축" ? "badge--green" : "");
      return '<span class="badge ' + cls + '">' + esc(b) + "</span>";
    }).join("");

    var priceRows = "";
    if (it.sale) {
      priceRows += '<div class="pricebox__row"><dt>매매가</dt><dd class="big">' + fmt(it.sale) + "원</dd></div>";
    }
    if (it.pairs && it.pairs.length) {
      it.pairs.forEach(function (p, i) {
        var dt = it.pairs.length > 1 ? "조건 " + (i + 1) : "보증금 / 월세";
        var cls = (i === 0 && !it.sale) ? "big" : "";
        priceRows += '<div class="pricebox__row"><dt>' + dt + "</dt>" +
          '<dd class="' + cls + '">' + fmt(p[0]) + " / " + fmt(p[1]) + "</dd></div>";
      });
    } else if (!it.sale) {
      priceRows += '<div class="pricebox__row"><dt>임대 조건</dt><dd class="big is-text">문의</dd></div>';
    }

    var specs = [];
    specs.push(["매물 유형", it.type]);
    specs.push(["거래 방식", it.sale ? (it.pairs && it.pairs.length ? "매매·임대" : "매매") : "임대"]);
    if (it.area_py) specs.push(["전용·연면적", areaText(it.area_py)]);
    if (it.land_m2) specs.push(["대지면적", it.land_m2.toLocaleString("ko-KR") + "㎡ (" + Math.round(it.land_m2 / 3.3058) + "평)"]);
    if (it.gfa_m2) specs.push(["건축 연면적", it.gfa_m2.toLocaleString("ko-KR") + "㎡ (" + Math.round(it.gfa_m2 / 3.3058) + "평)"]);
    var fl = floorLine(it);
    if (fl) specs.push(["해당 층", fl]);
    if (it.floor_total && /^\d{1,2}층$/.test(it.floor_total)) specs.push(["층수", it.floor_total]);
    if (it.yongdo) specs.push(["용도", it.yongdo]);
    if (it.built) specs.push(["사용승인일", it.built]);
    if (it.avail) specs.push(["입주 가능일", it.avail]);
    featRows(it.feat).forEach(function (r) { specs.push(r); });
    specs.push(["위치", shortLoc(it.loc) + " 일대"]);

    var specHTML = specs.map(function (r) {
      return '<div class="row"><dt>' + esc(r[0]) + "</dt><dd>" + esc(r[1]) + "</dd></div>";
    }).join("");

    var gallery = photos.map(function (p, i) {
      return '<button type="button" data-i="' + i + '" class="' + (i === 0 ? "is-on" : "") + '" aria-label="사진 ' + (i + 1) + '">' +
        '<img src="' + p + '" alt="" loading="lazy"></button>';
    }).join("");

    return '' +
      '<div class="dhead">' +
        '<span class="badge">' + esc(it.type) + "</span>" +
        '<span class="badge">' + esc(it.sale ? (it.pairs && it.pairs.length ? "매매·임대" : "매매") : "임대") + "</span>" + badges +
        '<span class="badge">' + cardNo(it) + "</span>" +
      "</div>" +
      '<h1 class="dtitle">' + esc(it.title) + "</h1>" +
      '<p class="dloc"><b>' + esc(shortLoc(it.loc)) + "</b><span>· 정확한 위치는 문의 시 안내해 드립니다</span></p>" +

      '<div class="dlayout">' +
        '<div class="gallery">' +
          '<div class="gallery__main"><img id="galleryMain" src="' + photos[0] + '" alt="' + esc(it.title) + ' 사진"></div>' +
          (photos.length > 1 ? '<div class="gallery__thumbs" id="thumbs">' + gallery + "</div>" : "") +
        "</div>" +
        "<div>" +
          '<div class="pricebox">' + priceRows +
            '<p class="pricebox__note">부가세·관리비는 별도일 수 있습니다. 조건은 임대인 사정에 따라 조정될 수 있습니다.</p>' +
          "</div>" +
          '<div class="dactions">' +
            '<a class="btn btn--dark" href="' + esc(telHref()) + '">전화 문의</a>' +
            '<a class="btn btn--line" href="' + esc(smsHref()) + '">문자 문의</a>' +
            '<a class="btn btn--kakao" href="' + esc(kakaoURL()) + '" target="_blank" rel="noopener">카톡 문의</a>' +
          "</div>" +
          '<section class="specs"><h3>매물 정보</h3><dl>' + specHTML + "</dl></section>" +
        "</div>" +
      "</div>" +

      descHTML(it) +

      '<div class="agent">' +
        "<div><strong>문의 · " + esc(CFG.legal_name || "(주)황금부동산중개법인") + "</strong><br><span>매물번호 " + cardNo(it) + " · " + esc(shortLoc(it.loc)) + "</span></div>" +
        '<a href="' + esc(telHref()) + '">' + esc(CFG.phone || "010-2660-2010") + "</a>" +
      "</div>" +
      relatedHTML(it) +
      mapHTML(it);
  }

  /* ------------------------------------------------------------ 위치 지도 */
  function mapHTML(it) {
    var pin = state.pins[it.slug];
    var dong = state.dongs[it.loc];
    if (!pin && !dong) return "";
    var foot;
    if (pin) {
      foot = '<p class="dmap__note">표기된 핀은 해당 매물의 위치 좌표입니다. 정확한 지번은 문의 시 안내해 드립니다.</p>' +
        '<a class="dmap__link" href="https://map.kakao.com/link/map/' + encodeURIComponent("매물위치") +
        "," + pin[0] + "," + pin[1] + '" target="_blank" rel="noopener">카카오맵으로 보기</a>';
    } else {
      foot = '<p class="dmap__note">동 단위 대략 위치입니다.</p>';
    }
    return '<section class="dmap"><h3>위치 지도</h3>' +
      '<div class="dmap__card"><div class="dmap__canvas" id="detailMap"></div>' +
      '<div class="dmap__foot">' + foot + "</div></div></section>";
  }

  function pinIcon() {
    return L.divIcon({
      className: "dmap__pin",
      html: '<svg width="26" height="34" viewBox="0 0 26 34" aria-hidden="true">' +
        '<path d="M13 1C6.4 1 1 6.4 1 13c0 8.6 12 20 12 20s12-11.4 12-20C25 6.4 19.6 1 13 1Z" fill="#b9382e" stroke="#fff" stroke-width="2"/>' +
        '<circle cx="13" cy="13" r="4.6" fill="#fff"/></svg>',
      iconSize: [26, 34],
      iconAnchor: [13, 34],
      popupAnchor: [0, -30]
    });
  }

  function removeDetailMap() {
    if (detailMap) {
      try { detailMap.remove(); } catch (e) { /* 이미 제거된 경우 */ }
      detailMap = null;
    }
  }

  function initDetailMap(it) {
    removeDetailMap();
    if (typeof L === "undefined") return;
    var el = $("#detailMap");
    if (!el) return;
    var pin = state.pins[it.slug];
    var dong = state.dongs[it.loc];
    var lat, lng, zoom;
    if (pin) { lat = pin[0]; lng = pin[1]; zoom = 16; }
    else if (dong) { lat = dong[0]; lng = dong[1]; zoom = 14; }
    else return;

    detailMap = L.map(el, { scrollWheelZoom: false }).setView([lat, lng], zoom);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
    }).addTo(detailMap);
    if (pin) {
      L.marker([lat, lng], { icon: pinIcon(), keyboard: false, title: "매물 위치" }).addTo(detailMap);
    } else {
      L.circle([lat, lng], {
        radius: 300, color: "#b9382e", weight: 2, opacity: 0.55,
        fillColor: "#b9382e", fillOpacity: 0.12
      }).addTo(detailMap);
    }
    setTimeout(function () { if (detailMap) detailMap.invalidateSize(); }, 60);
  }

  function relatedHTML(it) {
    var near = state.all.filter(function (x) {
      return x.loc === it.loc && x.slug !== it.slug;
    }).slice(0, 4);
    if (!near.length) return "";
    return '<section class="related"><h3>' + esc(shortLoc(it.loc)) + ' 다른 매물</h3><div class="grid">' +
      near.map(cardHTML).join("") + "</div></section>";
  }

  function bindDescMore() {
    var btn = $("#descMore"), box = $("#descBody");
    if (!btn || !box) return;
    btn.addEventListener("click", function () {
      var clamped = box.classList.toggle("is-clamped");
      btn.textContent = clamped ? "매물 소개 더 보기" : "접기";
    });
  }

  function showDetail(slug) {
    var it = state.all.filter(function (x) { return x.slug === slug; })[0];
    removeDetailMap();
    $("#listView").hidden = true;
    $("#detailView").hidden = false;
    document.body.classList.add("is-detail");
    var body = $("#detailBody");

    if (!it) {
      body.innerHTML = '<div class="empty">매물을 찾을 수 없습니다. 목록으로 돌아가 주세요.<br><br><a class="btn btn--line" href="#">매물 목록</a></div>';
      window.scrollTo(0, 0);
      return;
    }
    body.innerHTML = detailHTML(it);
    document.title = it.title + " · " + (CFG.brand || "황금부동산");
    window.scrollTo(0, 0);
    bindDescMore();
    initDetailMap(it);

    var thumbs = $("#thumbs");
    if (thumbs) {
      thumbs.addEventListener("click", function (e) {
        var b = e.target.closest("button[data-i]");
        if (!b) return;
        var i = +b.getAttribute("data-i");
        var photos = it.photos && it.photos.length ? it.photos : [placeholder(it.type)];
        $("#galleryMain").src = photos[i];
        $$("#thumbs button").forEach(function (x) { x.classList.remove("is-on"); });
        b.classList.add("is-on");
      });
    }
  }

  function showList(restore) {
    removeDetailMap();
    $("#listView").hidden = false;
    $("#detailView").hidden = true;
    document.body.classList.remove("is-detail");
    document.title = $("#listView").getAttribute("data-title") || document.title;
    if (restore && state.scrollY) window.scrollTo(0, state.scrollY);
    syncBottomNav();
  }

  function route() {
    var h = (location.hash || "").replace(/^#/, "");
    if (h.indexOf("listing/") === 0) {
      if (!state.scrollY) state.scrollY = window.scrollY;
      setAdvOpen(false);
      showDetail(slugFromHash());
      return;
    }
    var mt = h.match(/^type=(.+)$/);
    if (mt) {
      setTypes(typesFromHash(mt[1]));
      showList(false);
      window.scrollTo(0, $("#listView").offsetTop);
      return;
    }
    showList(true);
  }

  /* ------------------------------------------------------------ 필터 UI */
  function syncTabs() {
    function mark(a) {
      var t = a.getAttribute("data-type");
      var on = (t === "all") ? typesAll() : state.types.indexOf(t) >= 0;
      a.classList.toggle("is-on", on);
      a.setAttribute("aria-current", on ? "true" : "false");
    }
    $$("#tabs .tab").forEach(mark);
    $$("#drawerTypes a").forEach(mark);
  }

  function setTypes(list) {
    state.types = normalizeTypes(list);
    syncTabs();
    applyFilters();
    syncBottomNav();
  }

  /* 유형 하나를 켜고 끈다. '전체'를 누르면 모두 해제. */
  function toggleType(t) {
    if (!t || t === "all") { setTypes([]); return; }
    var next = state.types.slice();
    var i = next.indexOf(t);
    if (i >= 0) next.splice(i, 1); else next.push(t);
    setTypes(next);
  }

  /* 지금 선택을 URL 해시(#type=창고,공장)에 반영 */
  function writeTypeHash() {
    history.replaceState(null, "", typesAll() ? location.pathname : typeHash());
  }

  function buildCounts() {
    var counts = { all: state.all.length };
    state.all.forEach(function (it) { counts[it.type] = (counts[it.type] || 0) + 1; });
    $$("[data-count]").forEach(function (el) {
      var k = el.getAttribute("data-count");
      el.textContent = (counts[k] || 0).toLocaleString("ko-KR");
    });
  }

  function buildDongOptions() {
    var counts = {};
    state.all.forEach(function (it) { counts[it.loc] = (counts[it.loc] || 0) + 1; });
    var list = Object.keys(counts).sort(function (a, b) {
      var ca = counts[a], cb = counts[b];
      if (cb !== ca) return cb - ca;
      return a.localeCompare(b);
    });
    var sel = $("#fDong");
    var hsel = $("#heroDong");
    list.forEach(function (loc) {
      var o = document.createElement("option");
      o.value = loc;
      o.textContent = shortLoc(loc) + " (" + counts[loc] + ")";
      sel.appendChild(o);
      if (hsel) {
        var o2 = o.cloneNode(true);
        hsel.appendChild(o2);
      }
    });
  }

  /* ------------------------------------------------------------ 하단 바 · 상담 배너 · 드로어 */
  function syncBottomNav() {
    var listBtn = $("#bnavList"), filterBtn = $("#bnavFilter");
    if (listBtn) listBtn.classList.toggle("is-on", !document.body.classList.contains("is-detail"));
    if (filterBtn) filterBtn.classList.toggle("is-on", false);
  }

  function bindChrome() {
    // 메뉴 드로어
    var drawer = $("#drawer"), menuBtn = $("#menuBtn");
    function closeDrawer() {
      if (!drawer || drawer.hidden) return;
      drawer.hidden = true;
      menuBtn.setAttribute("aria-expanded", "false");
      document.body.style.overflow = "";
    }
    function openDrawer() {
      drawer.hidden = false;
      menuBtn.setAttribute("aria-expanded", "true");
    }
    menuBtn.addEventListener("click", function () {
      if (drawer.hidden) openDrawer(); else closeDrawer();
    });
    $$("#drawerTypes a").forEach(function (a) {
      a.addEventListener("click", function (e) {
        e.preventDefault();
        toggleType(a.getAttribute("data-type"));
        writeTypeHash();
        closeDrawer();
        showList(false);
        window.scrollTo(0, 0);
      });
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") closeDrawer();
    });

    // 상단 검색 아이콘 → 조건검색 패널
    function jumpToAdv() {
      if (document.body.classList.contains("is-detail")) {
        history.pushState(null, "", location.pathname);
        showList(true);
      }
      setAdvOpen(true, true);
      var panel = $("#advPanel");
      if (panel) panel.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    $("#searchBtn").addEventListener("click", jumpToAdv);
    var gnbSearch = $("#gnbSearch");
    if (gnbSearch) gnbSearch.addEventListener("click", jumpToAdv);
    var gnbHome = $("#gnbHome");
    if (gnbHome) gnbHome.addEventListener("click", function (e) {
      e.preventDefault();
      resetAllFilters();
      setTypes([]);
      history.replaceState(null, "", location.pathname);
      showList(false);
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
    var gnbAll = $("#gnbAll");
    if (gnbAll) gnbAll.addEventListener("click", function (e) {
      e.preventDefault();
      showList(false);
      var target = $("#tabsBar");
      if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
    });

    // 히어로 통합 검색바 동기화
    var heroForm = $("#heroSearchForm");
    if (heroForm) {
      heroForm.addEventListener("submit", function () {
        var deal = $("#heroDeal").value;
        var type = $("#heroType").value;
        var dong = $("#heroDong").value;
        var kw = $("#heroKw").value;
        state.deal = deal;
        $("#fDeal").value = deal;
        state.dong = dong;
        $("#fDong").value = dong;
        state.kw = kw;
        $("#kw").value = kw;
        setTypes(type ? [type] : []);
        applyFilters();
        var target = $("#tabsBar");
        if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
      });
      ["#heroDeal", "#heroType", "#heroDong"].forEach(function (id) {
        var el = $(id);
        if (!el) return;
        el.addEventListener("change", function () {
          heroForm.dispatchEvent(new Event("submit", { cancelable: true }));
        });
      });
    }

    // 하단 고정 바
    $("#bnavList").addEventListener("click", function () {
      if (document.body.classList.contains("is-detail")) {
        history.pushState(null, "", location.pathname);
        showList(true);
        return;
      }
      setTypes([]);
      history.replaceState(null, "", location.pathname);
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
    $("#bnavFilter").addEventListener("click", function () {
      if (document.body.classList.contains("is-detail")) {
        history.pushState(null, "", location.pathname);
        showList(true);
      }
      setAdvOpen(true, false);
      var head = ($("#header").offsetHeight || 0) + ($("#tabsBar").offsetHeight || 0);
      var panel = $("#advPanel");
      window.scrollTo({ top: Math.max(0, panel.offsetTop - head - 4), behavior: "smooth" });
    });
  }

  function bind() {
    $$("#tabs .tab").forEach(function (a) {
      a.addEventListener("click", function (e) {
        e.preventDefault();
        toggleType(a.getAttribute("data-type"));
        writeTypeHash();
        showList(false);
        window.scrollTo({ top: 0, behavior: "auto" });
      });
    });

    var t = null;
    $("#kw").addEventListener("input", function (e) {
      clearTimeout(t);
      var v = e.target.value;
      t = setTimeout(function () { state.kw = v; applyFilters(); }, 180);
    });
    $("#searchForm").addEventListener("submit", function () {
      state.kw = $("#kw").value;
      applyFilters();
      setAdvOpen(false);
      window.scrollTo({ top: 0, behavior: "smooth" });
    });

    $("#fDong").addEventListener("change", function () { state.dong = this.value; applyFilters(); });
    $("#fDeal").addEventListener("change", function () { state.deal = this.value; applyFilters(); });
    $("#fSort").addEventListener("change", function () { state.sort = this.value; applyFilters(); });

    // 메인 필터바 '📷 사진만' 체크 (상세 패널의 '사진 있는 매물만' 칩과 같은 state.opts.photo)
    $("#fPhoto").addEventListener("change", function () {
      if (this.checked) state.opts.photo = true; else delete state.opts.photo;
      syncChips();
      applyFilters();
    });

    // 상세 조건: 범위 입력칸
    var rt = null;
    ["#aDepMin", "#aDepMax", "#aRentMin", "#aRentMax", "#aAreaMin", "#aAreaMax"].forEach(function (id) {
      var el = $(id);
      if (!el) return;
      el.addEventListener("input", function () {
        readRangeInputs();
        clearTimeout(rt);
        rt = setTimeout(applyFilters, 160);
      });
      el.addEventListener("change", function () {
        readRangeInputs();
        // 입력칸에서 빠져나오는 순간의 재그리기는 한 박자 미룬다.
        // (바로 그리면 누르고 있던 조건 칩 × 나 카드가 사라져 클릭이 사라진다)
        clearTimeout(rt);
        rt = setTimeout(applyFilters, 0);
      });
      el.addEventListener("keydown", function (e) {
        if (e.key === "Enter") { e.preventDefault(); this.blur(); }
      });
    });

    // 층수 · 특징/옵션 칩
    $("#floorChips").addEventListener("click", function (e) {
      var b = e.target.closest(".chip");
      if (!b) return;
      state.floor = b.getAttribute("data-floor");
      syncChips();
      applyFilters();
    });
    $("#optChips").addEventListener("click", function (e) {
      var b = e.target.closest(".chip");
      if (!b) return;
      var k = b.getAttribute("data-opt");
      if (state.opts[k]) delete state.opts[k]; else state.opts[k] = true;
      syncChips();
      applyFilters();
    });

    // 상세 조건검색 열기/닫기
    $("#advToggle").addEventListener("click", function () {
      setAdvOpen(this.getAttribute("aria-expanded") !== "true");
    });
    $("#advApply").addEventListener("click", function () {
      setAdvOpen(false);
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
    $("#advReset").addEventListener("click", resetAllFilters);
    $("#activeReset").addEventListener("click", resetAllFilters);

    $("#resetBtn").addEventListener("click", function () {
      resetAllFilters();
      setTypes([]);
      history.replaceState(null, "", location.pathname);
    });

    $("#moreBtn").addEventListener("click", function () {
      state.shown = Math.min(state.shown + PAGE, state.filtered.length);
      renderGrid();
    });

    $("#backLink").addEventListener("click", function (e) {
      e.preventDefault();
      history.pushState(null, "", location.pathname);
      showList(true);
    });

    window.addEventListener("hashchange", route);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !$("#detailView").hidden) {
        history.pushState(null, "", location.pathname);
        showList(true);
      }
    });
  }

  /* ------------------------------------------------------------ 시작 */
  function boot() {
    var cfgP = fetch("site-config.json").then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; });
    var dataP = fetch("data/listings.json").then(function (r) { return r.json(); });
    var pinsP = fetch("data/pin-coords.json").then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; });
    var dongsP = fetch("data/dong-coords.json").then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; });

    Promise.all([cfgP, dataP, pinsP, dongsP]).then(function (res) {
      applyConfig(res[0] || {});
      state.pins = res[2] || {};
      state.dongs = res[3] || {};
      var doc = res[1] || {};
      state.all = (doc.listings || []).slice();
      state.all.sort(function (a, b) {
        return String(b.updated || "").localeCompare(String(a.updated || ""));
      });
      $("#listView").setAttribute("data-title", document.title);
      $("#year").textContent = new Date().getFullYear();
      buildCounts();
      buildDongOptions();
      bind();
      bindChrome();
      syncChips();
      setTypes([]);
      route();
      scheduleMidnightRefresh();
      var meta = doc.meta || {};
      var stamp = $("#dataStamp");
      if (stamp && meta.generated_at) stamp.textContent = meta.generated_at.slice(0, 10).replace(/-/g, ".");
    }).catch(function (err) {
      $("#grid").innerHTML = '<p class="empty">매물 데이터를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</p>';
      console.error(err);
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
