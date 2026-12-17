/* 황금부동산 — 매물 목록/상세 스크립트
   데이터: data/listings.json (sync_from_miniapp.py 로 생성), site-config.json (상호·연락처·푸터 정보) */

(function () {
  "use strict";

  var PAGE = 24;
  var KAKAO_FALLBACK = "https://open.kakao.com/o/sOMTHR1i";
  var CFG = {};
  var state = {
    all: [],
    shown: 0,
    type: "all",
    dong: "",
    deal: "",
    depMin: null, depMax: null,
    rentMin: null, rentMax: null,
    areaMin: null, areaMax: null,
    floor: "",
    opts: {},
    kw: "",
    sort: "new",
    filtered: [],
    scrollY: 0
  };

  /* 면적 드롭다운 ↔ 범위 입력 연동 값 */
  var AREA_PRESETS = {
    "lte30": [null, 30],
    "30-60": [30, 60],
    "60-100": [60, 100],
    "100-300": [100, 300],
    "gte300": [300, null]
  };
  var FLOOR_LABEL = { "": "전체", "1": "1층", "b": "지하", "2up": "2층 이상" };
  var OPT_LABEL = {
    parking: "주차", yard: "마당·단독", truck: "대형차·진입",
    new: "신축", avail: "즉시입주", photo: "사진 있는 매물만"
  };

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
  function won_of(it) {
    if (it.sale) return fmt(it.sale);
    if (it.pairs && it.pairs.length) return "월 " + fmt(it.rent);
    return "조건 문의";
  }
  function kakaoURL() {
    return CFG.kakao_url || KAKAO_FALLBACK;
  }

  /* ------------------------------------------------------------ 사진 없을 때 도형 */
  var PH = {
    "창고": '<path d="M30 62V40l22-12 22 12v22" /><path d="M30 44h44" /><path d="M40 62V48h12v14" /><path d="M58 62V48h10v14" />',
    "공장": '<path d="M28 62V34l12 6v-6l12 6v-6l12 6v22z" /><path d="M56 44h12v18" /><path d="M34 62v-8h8v8" />',
    "상가·사무실": '<path d="M28 30h48v32H28z" /><path d="M28 42h48" /><path d="M38 42v20" /><path d="M50 42v20" /><path d="M62 42v20" />',
    "토지·기타": '<path d="M30 58l7-20h18l7 20z" /><path d="M52 38V26" /><path d="M52 26h10l-3 5 3 5H52" /><path d="M26 62h52" />'
  };
  function placeholder(type) {
    var d = PH[type] || PH["창고"];
    var svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 315" width="420" height="315">' +
      '<defs><pattern id="g" width="13" height="13" patternUnits="userSpaceOnUse">' +
      '<path d="M13 0H0v13" fill="none" stroke="#e2e2e6" stroke-width="1"/></pattern></defs>' +
      '<rect width="420" height="315" fill="#f7f7f8"/>' +
      '<rect x="0" y="0" width="420" height="315" fill="url(#g)" opacity=".55"/>' +
      '<g transform="translate(158,92) scale(1.05)" fill="none" stroke="#c2c2c8" stroke-width="2.6" ' +
      'stroke-linecap="round" stroke-linejoin="round">' + d + "</g>" +
      '<text x="210" y="252" text-anchor="middle" font-family="Pretendard, sans-serif" font-size="15" ' +
      'fill="#8e8e96" letter-spacing="2">' + esc(type) + "</text></svg>";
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
    if (cfg.tagline) document.title = cfg.brand + " · " + cfg.tagline;
    // 값이 비어 있는 푸터 항목은 줄째로 숨긴다
    $$("#footerInfo [data-row]").forEach(function (row) {
      var dd = row.querySelector("dd");
      if (!dd || !dd.textContent.trim()) row.hidden = true;
    });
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
  /* 범위 표기: '3,000만~5,000만' / '3,000만 이하' / '3,000만 이상' */
  function rangeText(min, max) {
    if (min !== null && max !== null) return fmt(min) + "~" + fmt(max);
    if (max !== null) return fmt(max) + " 이하";
    if (min !== null) return fmt(min) + " 이상";
    return "";
  }
  /* 면적은 만원 단위가 아니므로 평 단위로 그대로 표기 */
  function areaRangeText(min, max) {
    function n(v) { return v.toLocaleString("ko-KR"); }
    if (min !== null && max !== null) return n(min) + "~" + n(max) + "평";
    if (max !== null) return n(max) + "평 이하";
    if (min !== null) return n(min) + "평 이상";
    return "";
  }

  /* 층수: floors 배열 + area_text/title 표기에서 함께 읽는다 (한 번만 계산)
     — floor_total은 '3층 / 917㎡'처럼 면적이 섮여 오는 경우가 있어 쓰지 않는다 */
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
      if (state.type !== "all" && it.type !== state.type) return false;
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
    var sig = state.type + "|" + state.sort + "|" +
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
    var label = state.type === "all" ? "전체 매물" : state.type + " 매물";
    if (state.dong) label = state.dong.replace(/^경기\s*/, "") + " " + label;
    $("#listTitle").textContent = label;
    $("#resultCount").textContent = state.filtered.length.toLocaleString("ko-KR");

    var bits = [];
    if (state.deal) bits.push(state.deal);
    if (hasRange(state.depMin, state.depMax)) bits.push("보증 " + rangeText(state.depMin, state.depMax));
    if (hasRange(state.rentMin, state.rentMax)) bits.push("월 " + rangeText(state.rentMin, state.rentMax));
    if (hasRange(state.areaMin, state.areaMax)) bits.push("면적 " + areaRangeText(state.areaMin, state.areaMax));
    if (state.floor) bits.push(FLOOR_LABEL[state.floor]);
    activeOptKeys().forEach(function (k) { bits.push(OPT_LABEL[k]); });
    if (state.kw) bits.push('"' + state.kw + '"');
    $("#resultNote").textContent = bits.length ? "· " + bits.join(" · ") : "";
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
    // 드롭다운은 '최소 없음 + 최대 = 프리셋'일 때만 그 값을 보여 준다
    setSelect($("#fDep"), (state.depMin === null && state.depMax !== null) ? String(state.depMax) : "");
    setSelect($("#fRent"), (state.rentMin === null && state.rentMax !== null) ? String(state.rentMax) : "");
    var key = "";
    Object.keys(AREA_PRESETS).forEach(function (k) {
      var p = AREA_PRESETS[k];
      if (state.areaMin === p[0] && state.areaMax === p[1]) key = k;
    });
    setSelect($("#fArea"), key);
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
    state.floor = ""; state.opts = {}; state.sort = "new";
    $("#kw").value = "";
    $("#fDong").value = "";
    $("#fDeal").value = "";
    $("#fSort").value = "new";
    refreshFilterUI(true);
  }

  /* 상세 조건검색 패널 열기/닫기 */
  function setAdvOpen(open) {
    var panel = $("#advPanel"), btn = $("#advToggle");
    if (!panel || !btn) return;
    panel.hidden = !open;
    document.body.classList.toggle("adv-open", open);
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    if (!open) return;
    // 없으면 패널이 화면 밖으로 나가거나 필터바에 가려지므로, 패널 머리를 필터바 바로 밑에 맞춘다
    var head = $("#header").offsetHeight + $("#filterbar").offsetHeight;
    var r = panel.getBoundingClientRect();
    if (r.top < head + 4 || r.bottom > window.innerHeight - 8) {
      window.scrollTo({ top: Math.max(0, r.top + window.scrollY - head - 8), behavior: "smooth" });
    }
  }

  /* ------------------------------------------------------------ 카드 */
  function cardNo(it) { return "No." + String(it.slug || "").slice(0, 5).toUpperCase(); }

  function cardHTML(it) {
    var badges = (it.badges || []).map(function (b, i) {
      var cls = b === "추천" ? "badge--accent" : (b === "신축" ? "badge--green" : "badge");
      return '<span class="badge ' + cls + '">' + esc(b) + "</span>";
    }).join("");

    var meta = [];
    if (it.area_py) meta.push(areaTextShort(it.area_py));
    var fl = "";
    var flText = "";
    if (it.floors && it.floors.length) {
      var low = Math.min.apply(null, it.floors), high = Math.max.apply(null, it.floors);
      var f1 = function (v) { return v < 0 ? "지하" + Math.abs(v) + "층" : v + "층"; };
      fl = (low === high) ? f1(low) : f1(low) + "~" + f1(high);
      flText = fl;
    }
    if (fl) meta.push(fl);
    if (it.floor_total && it.floor_total !== flText && it.floor_total !== (it.floors || []).join("층,") + "층") meta.push(it.floor_total);

    var img = photoOf(it);
    var dealLabel = it.sale ? (it.rent ? "임대·매매" : "매매") : "임대";
    var priceText = won_of(it);   // 가격이 없으면 "조건 문의" — 레드 아닌 회색으로
    var priceCls = (it.sale || (it.pairs && it.pairs.length)) ? "" : ' class="is-text"';

    var img = photoOf(it);
    return '' +
      '<article class="card">' +
        '<a class="card__media" href="#listing/' + encodeURIComponent(it.slug) + '" aria-label="' + esc(it.title) + ' 상세보기">' +
          '<img src="' + img + '" alt="' + esc(it.type + " " + it.title) + '" loading="lazy" decoding="async">' +
          '<span class="card__no">' + cardNo(it) + "</span>" +
          (badges ? '<span class="card__badges">' + badges + "</span>" : "") +
          '<span class="card__type"><span>' + esc(it.type) + '</span><span>' + esc(dealLabel) + "</span></span>" +
        "</a>" +
        '<div class="card__body">' +
          '<a href="#listing/' + encodeURIComponent(it.slug) + '"><h3 class="card__title">' + esc(it.title) + "</h3></a>" +
          '<p class="card__price"><span class="deal">' + dealLabel + "</span>" +
            "<strong" + priceCls + ">" + esc(priceText) + "</strong>" +
            (!it.sale && it.deposit != null ? '<span class="deal">보증 ' + fmt(it.deposit) + "</span>" : "") +
            (it.sale && it.pairs && it.pairs.length ? '<span class="deal">월 ' + fmt(it.rent) + "</span>" : "") +
            (!it.sale && it.pairs && it.pairs.length > 1 ? '<span class="deal">외 ' + (it.pairs.length - 1) + "</span>" : "") +
          "</p>" +
          '<p class="card__meta"><span class="loc">' + esc(shortLoc(it.loc)) + "</span>" +
            meta.map(function (m) { return "<span>" + esc(m) + "</span>"; }).join("") +
          "</p>" +
        "</div>" +
      "</article>";
  }

  function areaTextShort(py) {
    return py.toLocaleString("ko-KR") + "평";
  }
  function shortLoc(loc) {
    // '경기 하남시 초이동' → '하남시 초이동'
    return String(loc || "").replace(/^경기\s*/, "");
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
  function byeSlug() {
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
    specs.push(["매물 유형", it.type + (it.type_raw && it.type_raw !== it.type ? " (" + it.type_raw + ")" : "")]);
    specs.push(["거래 방식", it.sale ? (it.pairs && it.pairs.length ? "매매·임대" : "매매") : "임대"]);
    if (it.area_py) specs.push(["전용·연면적", areaText(it.area_py)]);
    if (it.land_m2) specs.push(["대지면적", it.land_m2.toLocaleString("ko-KR") + "㎡ (" + Math.round(it.land_m2 / 3.3058) + "평)"]);
    if (it.gfa_m2) specs.push(["건축 연면적", it.gfa_m2.toLocaleString("ko-KR") + "㎡ (" + Math.round(it.gfa_m2 / 3.3058) + "평)"]);
    if (it.floors && it.floors.length) {
      specs.push(["해당 층", it.floors.map(function (f) { return f < 0 ? "지하" + Math.abs(f) + "층" : f + "층"; }).join(", ")]);
    }
    if (it.floor_total) specs.push(["층수", it.floor_total]);
    if (it.yongdo) specs.push(["용도", it.yongdo]);
    if (it.built) specs.push(["사용승인일", it.built]);
    if (it.avail) specs.push(["입주 가능일", it.avail]);
    featRows(it.feat).forEach(function (r) { specs.push(r); });
    specs.push(["위치", shortLoc(it.loc) + " 일대"]);

    var specHTML = specs.map(function (r) {
      return '<div class="row"><dt>' + esc(r[0]) + "</dt><dd>" + esc(r[1]) + "</dd></div>";
    }).join("");

    var floorLines = (it.area_text || "").split("\n").filter(Boolean);
    var gallery = photos.map(function (p, i) {
      return '<button type="button" data-i="' + i + '" class="' + (i === 0 ? "is-on" : "") + '" aria-label="사진 ' + (i + 1) + '">' +
        '<img src="' + p + '" alt="" loading="lazy"></button>';
    }).join("");

    var tel = (CFG.phone || "010-2660-2010").replace(/[^0-9+]/g, "");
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
            '<a class="btn btn--dark" href="tel:' + tel + '">전화 문의</a>' +
            '<a class="btn btn--line" href="sms:' + tel + '">문자 문의</a>' +
            '<a class="btn btn--kakao" href="' + esc(kakaoURL()) + '" target="_blank" rel="noopener">카톡 문의</a>' +
          "</div>" +
          '<section class="specs"><h3>매물 정보</h3><dl>' + specHTML + "</dl></section>" +
        "</div>" +
      "</div>" +

      '<section class="desc">' +
        "<h3>상세 설명</h3>" +
        "<p>" + esc(it.desc || it.title) + "</p>" +
        (floorLines.length > 1 ? "<h3>면적 상세</h3><ul class=\"floorlist\">" +
          floorLines.map(function (l) { return "<li>" + esc(l) + "</li>"; }).join("") + "</ul>" : "") +
      "</section>" +

      '<div class="agent">' +
        "<div><strong>문의 · " + esc(CFG.legal_name || "(주)황금부동산중개법인") + "</strong><br><span>매물번호 " + cardNo(it) + " · " + esc(shortLoc(it.loc)) + "</span></div>" +
        '<a href="tel:' + tel + '">' + esc(CFG.phone || "010-2660-2010") + "</a>" +
      "</div>" +
      relatedHTML(it);
  }

  function relatedHTML(it) {
    var near = state.all.filter(function (x) {
      return x.loc === it.loc && x.slug !== it.slug;
    }).slice(0, 4);
    if (!near.length) return "";
    return '<section class="related"><h3>' + esc(shortLoc(it.loc)) + ' 다른 매물</h3><div class="grid">' +
      near.map(cardHTML).join("") + "</div></section>";
  }

  function showDetail(slug) {
    var it = state.all.filter(function (x) { return x.slug === slug; })[0];
    $("#listView").hidden = true;
    $("#detailView").hidden = false;
    $("#stickyBar").hidden = false;
    document.body.classList.add("has-stickybar");
    var body = $("#detailBody");

    if (!it) {
      body.innerHTML = '<div class="empty">매물을 찾을 수 없습니다. 목록으로 돌아가 주세요.<br><br><a class="btn btn--line" href="#">매물 목록</a></div>';
      window.scrollTo(0, 0);
      return;
    }
    body.innerHTML = detailHTML(it);
    document.title = it.title + " · 황금부동산";
    window.scrollTo(0, 0);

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
    $("#listView").hidden = false;
    $("#detailView").hidden = true;
    $("#stickyBar").hidden = true;
    document.body.classList.remove("has-stickybar");
    document.title = $("#listView").getAttribute("data-title") || document.title;
    if (restore && state.scrollY) window.scrollTo(0, state.scrollY);
  }

  function route() {
    var h = (location.hash || "").replace(/^#/, "");
    if (h.indexOf("listing/") === 0) {
      if (!state.scrollY) state.scrollY = window.scrollY;
      showDetail(byeSlug());
      return;
    }
    var mt = h.match(/^type=(.+)$/);
    if (mt) {
      setType(decodeURIComponent(mt[1]));
      showList(false);
      window.scrollTo(0, $("#listView").offsetTop);
      return;
    }
    showList(true);
  }

  /* ------------------------------------------------------------ 필터 UI */
  function setType(t) {
    state.type = t || "all";
    $$("#nav a").forEach(function (a) {
      a.classList.toggle("is-on", a.getAttribute("data-type") === state.type);
    });
    $$("#heroStats button").forEach(function (b) {
      b.classList.toggle("is-on", b.getAttribute("data-type") === state.type);
    });
    applyFilters();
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
    list.forEach(function (loc) {
      var o = document.createElement("option");
      o.value = loc;
      o.textContent = shortLoc(loc) + " (" + counts[loc] + ")";
      sel.appendChild(o);
    });
  }

  function buildStats() {
    var types = ["창고", "공장", "상가·사무실", "토지·기타"];
    var counts = { all: state.all.length };
    state.all.forEach(function (it) { counts[it.type] = (counts[it.type] || 0) + 1; });
    var html = '<li><button type="button" data-type="all" class="is-on">전체 <b>' + counts.all + "</b></button></li>";
    types.forEach(function (t) {
      html += '<li><button type="button" data-type="' + t + '">' + t + " <b>" + (counts[t] || 0) + "</b></button></li>";
    });
    $("#heroStats").innerHTML = html;
    $("#heroStats").addEventListener("click", function (e) {
      var b = e.target.closest("button[data-type]");
      if (!b) return;
      setType(b.getAttribute("data-type"));
      window.scrollTo(0, $("#listView").offsetTop);
    });
  }

  /* ------------------------------------------------------------ 카톡 상담 창 */
  function bindKakao() {
    var fab = $("#kakaoFab"), pop = $("#kakaoPop"), closeBtn = $("#kakaoClose");
    if (!fab || !pop) return;

    function open() {
      pop.hidden = false;
      fab.setAttribute("aria-expanded", "true");
      var go = $("#kakaoOpen");
      if (go) go.focus({ preventScroll: true });
    }
    function close(back) {
      if (pop.hidden) return;
      pop.hidden = true;
      fab.setAttribute("aria-expanded", "false");
      if (back) fab.focus({ preventScroll: true });
    }

    fab.addEventListener("click", function () {
      if (pop.hidden) open(); else close(false);
    });
    if (closeBtn) closeBtn.addEventListener("click", function () { close(true); });
    pop.addEventListener("click", function (e) {
      if (e.target.closest("a")) close(false);   // 링크를 누르면 창은 접는다
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") close(true);
    });
    document.addEventListener("click", function (e) {
      if (pop.hidden) return;
      if (e.target.closest && e.target.closest("#kakaoWidget")) return;
      close(false);
    });
  }

  function bind() {
    $$("#nav a").forEach(function (a) {
      a.addEventListener("click", function () {
        setType(a.getAttribute("data-type"));
        $("#nav").classList.remove("is-open");
        $("#menuBtn").setAttribute("aria-expanded", "false");
      });
    });

    $("#menuBtn").addEventListener("click", function () {
      var open = $("#nav").classList.toggle("is-open");
      this.setAttribute("aria-expanded", open ? "true" : "false");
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
      window.scrollTo(0, $("#listView").offsetTop);
    });

    $("#fDong").addEventListener("change", function () { state.dong = this.value; syncSelects(); applyFilters(); });
    $("#fDeal").addEventListener("change", function () { state.deal = this.value; syncSelects(); applyFilters(); });
    $("#fSort").addEventListener("change", function () { state.sort = this.value; applyFilters(); });

    // 상세 조건: 드롭다운 → 범위 입력칸 연동
    $("#fDep").addEventListener("change", function () {
      state.depMin = null;
      state.depMax = bound(this.value);
      syncInputs(); applyFilters();
    });
    $("#fRent").addEventListener("change", function () {
      state.rentMin = null;
      state.rentMax = bound(this.value);
      syncInputs(); applyFilters();
    });
    $("#fArea").addEventListener("change", function () {
      var p = AREA_PRESETS[this.value] || [null, null];
      state.areaMin = p[0];
      state.areaMax = p[1];
      syncInputs(); applyFilters();
    });

    // 상세 조건: 범위 입력칸 → 드롭다운 연동
    var rt = null;
    ["#aDepMin", "#aDepMax", "#aRentMin", "#aRentMax", "#aAreaMin", "#aAreaMax"].forEach(function (id) {
      var el = $(id);
      if (!el) return;
      el.addEventListener("input", function () {
        readRangeInputs();
        syncSelects();
        clearTimeout(rt);
        rt = setTimeout(applyFilters, 160);
      });
      el.addEventListener("change", function () {
        readRangeInputs();
        syncSelects();
        // 입력칸에서 빠져나오는 순간의 재그리기는 한 박자 미룬다.
        // (바로 그리면 누르고 있던 조건 칩 × 나 카드가 사라져 클릭이 싱킨다)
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

    // 상세 조건검색 토글
    $("#advToggle").addEventListener("click", function () {
      setAdvOpen(this.getAttribute("aria-expanded") !== "true");
    });
    $("#activeReset").addEventListener("click", function () {
      resetAllFilters();
    });

    $("#resetBtn").addEventListener("click", function () {
      resetAllFilters();
      state.type = "all";
      history.replaceState(null, "", location.pathname);
      setType("all");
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
      var pop = $("#kakaoPop");
      if (e.key === "Escape" && !$("#detailView").hidden && (!pop || pop.hidden)) {
        history.pushState(null, "", location.pathname);
        showList(true);
      }
    });
    window.addEventListener("scroll", function () {
      $("#header").classList.toggle("is-stuck", window.scrollY > 8);
    }, { passive: true });
  }

  /* ------------------------------------------------------------ 시작 */
  function boot() {
    var cfgP = fetch("site-config.json").then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; });
    var dataP = fetch("data/listings.json").then(function (r) { return r.json(); });

    Promise.all([cfgP, dataP]).then(function (res) {
      applyConfig(res[0] || {});
      var doc = res[1] || {};
      state.all = (doc.listings || []);
      $("#listView").setAttribute("data-title", document.title);
      $("#year").textContent = new Date().getFullYear();
      buildStats();
      buildDongOptions();
      bind();
      bindKakao();
      syncChips();
      setType("all");
      route();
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
