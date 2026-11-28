/* Petit secret : 3 clics sur le logo « FDC » (ou sur le titre de la page sur téléphone) → toute la page s'effondre
   (gravité, rebonds, tas de débris), Yoco est coincé sous les vrais débris ; on le retrouve, on le glisse dans la zone
   « Dépose ici », puis tout remonte (les derniers tombés d'abord). Purement visuel : aucune donnée n'est touchée. */
(function () {
  "use strict";
  var TXT = {
    fr: { fix: "Ne t'inquiète pas, Yoco est là pour réparer ta bêtise !", hint: "Yoco est coincé sous les débris… retrouve-le !", zone: "Dépose ici", bravo: "Bravo, tout est réparé !", sub: "Yoco a tout remis en place" },
    en: { fix: "Don't worry, Yoco is here to fix your mess!", hint: "Yoco is stuck under the debris… find him!", zone: "Drop here", bravo: "Well done, everything is fixed!", sub: "Yoco put everything back" },
    pl: { fix: "Spokojnie, Yoco naprawi twoją wpadkę!", hint: "Yoco utknął pod gruzem… znajdź go!", zone: "Upuść tutaj", bravo: "Brawo, wszystko naprawione!", sub: "Yoco wszystko poukładał" },
    it: { fix: "Non preoccuparti, Yoco è qui per rimediare al tuo pasticcio!", hint: "Yoco è bloccato sotto le macerie… trovalo!", zone: "Rilascia qui", bravo: "Bravo, tutto è riparato!", sub: "Yoco ha rimesso tutto a posto" }
  };
  var busy = false, clicks = [];
  function T() { var l = (window.FDCI18N && FDCI18N.lang) || "fr"; return TXT[l] || TXT.fr; }
  function calmMode() { return document.documentElement.getAttribute("data-motion") === "off" || !Element.prototype.animate || !("translate" in document.documentElement.style); }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  var SKIP = /^(SCRIPT|STYLE|LINK|OPTION|HEAD|META|BR|PATH|CIRCLE|RECT|LINE|G|DEFS|USE|TITLE|COLGROUP|COL)$/i;
  var LEAFTAG = /^(BUTTON|INPUT|SELECT|IMG|SVG|CANVAS|TEXTAREA|VIDEO)$/;

  function run() {
    if (busy) return; busy = true;
    var t = T(), calm = calmMode(), de = document.documentElement, body = document.body;
    var main = document.getElementById("main"), vh = window.innerHeight, vw = window.innerWidth;
    var mainOK = !!(main && main.scrollHeight > 0);
    var mRect = mainOK ? main.getBoundingClientRect() : { top: 0, bottom: vh, left: 0 };
    var st0 = mainOK ? main.scrollTop : 0, maxScroll = mainOK ? Math.max(0, main.scrollHeight - main.clientHeight) : 0;
    var sb0 = mainOK ? main.style.scrollBehavior : "", rsb0 = de.style.scrollBehavior, pos0 = mainOK ? main.style.position : "", pe0 = body.style.pointerEvents;
    if (mainOK) main.style.scrollBehavior = "auto"; de.style.scrollBehavior = "auto";
    var P = [], ghosts = [], unclip = [];

    /* ---------- collecte : on descend jusqu'à des morceaux « de la taille d'un bloc » ---------- */
    function hasDeco(cs) { return (cs.backgroundColor !== "rgba(0, 0, 0, 0)" && cs.backgroundColor !== "transparent") || cs.boxShadow !== "none" || cs.backgroundImage !== "none" || parseFloat(cs.borderTopWidth) > 0 || parseFloat(cs.borderBottomWidth) > 0 || parseFloat(cs.borderLeftWidth) > 0; }
    function inlineOnly(e) {
      for (var i = 0; i < e.children.length; i++) { var c = e.children[i]; if (!/^(BR|B|I|EM|STRONG|SMALL|SPAN|CODE|A|MARK|U|WBR|SUB|SUP)$/.test(c.tagName) || c.children.length > 0) return false; }
      return true;
    }
    function walk(root, depth) {
      var kids = root.children;
      for (var i = 0; i < kids.length; i++) {
        var e = kids[i], tg = e.tagName;
        if (SKIP.test(tg) || e.id === "egg" || e.hidden) continue;
        var cs = getComputedStyle(e);
        if (cs.display === "none" || cs.visibility === "hidden" || cs.position === "fixed") continue;
        var r = e.getBoundingClientRect();
        if (r.width < 4 || r.height < 4) { if (e.children.length) walk(e, depth + 1); continue; }
        if (e !== main && e.id !== "side" && !SKIP.test(tg) && (cs.overflowX !== "visible" || cs.overflowY !== "visible") && e.children.length) unclip.push(e);
        var deco = hasDeco(cs), isRow = /^(TR|TBODY|THEAD|TFOOT|TABLE)$/.test(tg);
        var leaf = e.children.length === 0 || LEAFTAG.test(tg) || inlineOnly(e);
        var small = !isRow && r.height <= 120 && (r.width <= 420 || deco);
        if (leaf || small) {
          var inMain = mainOK && main.contains(e);
          if (/^(TD|TH)$/.test(tg)) ghosts.push(e);
          P.push({ e: e, inMain: inMain, top: inMain ? r.top - mRect.top + st0 : r.top, h: r.height, w: r.width, cx: r.left + r.width / 2, left: r.left, disp: cs.display, pos: cs.position, vis: r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw });
        } else {
          if (deco && e !== main && e.id !== "side" && r.width < vw * 0.99) ghosts.push(e);   // le contenant disparaît, son contenu tombe
          if (depth < 14) walk(e, depth + 1);
        }
      }
    }
    if (!calm) {
      walk(body, 0);
      if (P.length > 950) {                                 // trop nombreux : on garde tout ce qui est à l'écran
        var v = P.filter(function (p) { return p.vis; }), o = P.filter(function (p) { return !p.vis; });
        o.sort(function () { return Math.random() - .5; }); P = v.concat(o.slice(0, Math.max(0, 950 - v.length)));
      }
    }
    P.forEach(function (p, idx) {
      var s = p.e.style; p.sd = s.display; p.st = s.translate; p.sr = s.rotate; p.sp = s.position; p.sz = s.zIndex;
      if (p.disp === "inline") s.display = "inline-block";              // translate ne marche pas sur les éléments « inline »
      if (p.pos === "static") s.position = "relative";
      s.zIndex = "2";
      p.dx = 0; p.dy = 0; p.rot = 0; p.rest = false; p.lat = 0;
      p.rel = 700 + Math.random() * 1500; p.rum = rnd(0.8, 2.6);
      p.mass = Math.min(1.8, Math.max(.7, Math.sqrt(p.w * p.h) / 150));
    });
    ghosts.forEach(function (g) { g.classList.add("egg-ghost"); });
    unclip.forEach(function (u) { u.classList.add("egg-unclip"); });

    /* ---------- plan d'effondrement : où chaque morceau va se poser (tas dense, sans porte-à-faux) ---------- */
    var BIN = 20, nb = Math.ceil(Math.max(vw, mainOK ? main.scrollWidth + mRect.left : vw) / BIN) + 3;
    var H = { main: new Array(nb).fill(0), scr: new Array(nb).fill(0) };
    var floorMain = mainOK ? main.scrollHeight : vh, floorScr = vh, G = 2600, landed = [];
    var sideEl = document.getElementById("side"), sideR = sideEl ? sideEl.getBoundingClientRect() : null;
    P.forEach(function (p) {
      p.wl = p.inMain ? mRect.left : 0; p.wr = p.inMain ? mRect.left + main.clientWidth : vw;
      if (!p.inMain && sideR && sideEl.contains(p.e)) { p.wl = sideR.left; p.wr = sideR.right; }
      p.est = p.rel + Math.sqrt(2 * Math.max(0, (p.inMain ? floorMain : floorScr) - (p.top + p.h)) / G) * 1000;
    });
    P.slice().sort(function (x, y) { return x.est - y.est; }).forEach(function (p) {
      var f = p.inMain ? floorMain : floorScr, hh = p.inMain ? H.main : H.scr, half = Math.min(p.w, p.wr - p.wl) / 2, best = null;
      for (var c = 0; c < 16; c++) {
        var x = c === 0 ? p.cx : c < 7 ? p.cx + rnd(-1, 1) * (150 + c * 60) : rnd(p.wl + half, Math.max(p.wl + half + 1, p.wr - half));
        x = Math.max(p.wl + half, Math.min(p.wr - half, x));
        var a = Math.max(0, Math.floor((x - half) / BIN)), b = Math.min(nb - 1, Math.floor((x + half) / BIN)), m = 0, lo = 1e9;
        for (var k = a; k <= b; k++) { if (hh[k] > m) m = hh[k]; if (hh[k] < lo) lo = hh[k]; }
        var score = m + (m - lo) * .7 + Math.abs(x - p.cx) * .012;
        if (!best || score < best.score) best = { x: x, a: a, b: b, m: m, score: score };
      }
      var rest = f - best.m - (p.top + p.h);                       // distance de chute jusqu'au tas
      p.tx = best.x - p.cx; p.ty = Math.max(0, rest);
      for (var q = best.a; q <= best.b; q++) hh[q] = Math.max(hh[q], best.m + p.h * .3);
      p.T = Math.max(.18, Math.sqrt(2 * p.ty / G)); p.tilt = rnd(-14, 14) * (p.w > 200 ? .45 : 1); p.spin = rnd(-60, 60) / p.mass;
      p.bnc = rnd(7, 18); p.land = p.rel + p.T * 1000; p.rest = false;
    });
    var tEnd = 0; P.forEach(function (p) { tEnd = Math.max(tEnd, p.land + 450); });
    landed = P.slice().sort(function (x, y) { return x.land - y.land; });
    landed.forEach(function (p, i) { p.lat = p.land; p.z = 2 + i; });
    function put(p) { p.e.style.translate = p.dx.toFixed(1) + "px " + p.dy.toFixed(1) + "px"; p.e.style.rotate = p.rot.toFixed(2) + "deg"; }

    /* ---------- verrouillage de la page ---------- */
    var ov = document.createElement("div"); ov.id = "egg"; ov.setAttribute("data-notr", ""); ov.setAttribute("role", "dialog"); body.appendChild(ov);
    body.style.pointerEvents = "none";                                 // la page n'est plus cliquable pendant le secret
    function stop(ev) { ev.preventDefault(); }
    var lock = { wheel: stop, touchmove: function (ev) { if (!(ev.target.closest && ev.target.closest(".egg-btn"))) ev.preventDefault(); }, keydown: function (ev) { if (/^(ArrowUp|ArrowDown|PageUp|PageDown|Home|End)$/.test(ev.key)) ev.preventDefault(); } };
    window.addEventListener("wheel", lock.wheel, { passive: false }); window.addEventListener("touchmove", lock.touchmove, { passive: false }); window.addEventListener("keydown", lock.keydown);
    var btn = null, ghostBtn = null;
    function restoreAll() {
      P.forEach(function (p) { var s = p.e.style; s.translate = p.st; s.rotate = p.sr; s.display = p.sd; s.position = p.sp; s.zIndex = p.sz; });
      ghosts.forEach(function (g) { g.classList.remove("egg-ghost"); }); unclip.forEach(function (u) { u.classList.remove("egg-unclip"); });
    }
    function cleanup() {
      window.removeEventListener("wheel", lock.wheel); window.removeEventListener("touchmove", lock.touchmove); window.removeEventListener("keydown", lock.keydown);
      restoreAll(); if (btn) btn.remove(); if (ghostBtn) ghostBtn.remove();
      if (mainOK) { main.style.scrollBehavior = sb0; main.style.position = pos0; } de.style.scrollBehavior = rsb0; body.style.pointerEvents = pe0; ov.remove(); busy = false;
    }

    /* ---------- 1) effondrement : chute avec gravité vers la position prévue, petit rebond, puis repos ---------- */
    var t0 = 0, finished = false;
    function frame(now) {
      if (finished) return;
      var el = now - t0, dt = 0.016;
      for (var i = 0; i < P.length; i++) {
        var p = P[i]; if (p.rest) continue;
        if (el < p.rel) {                                               // grondement avant de céder
          var amp = Math.min(3.2, el / 300) * p.rum;
          p.e.style.translate = ((Math.random() - .5) * amp * 2).toFixed(1) + "px " + ((Math.random() - .5) * amp).toFixed(1) + "px"; p.e.style.rotate = ((Math.random() - .5) * amp * .5).toFixed(2) + "deg";
          continue;
        }
        var t = (el - p.rel) / 1000;
        if (t < p.T) {
          var u = t / p.T;
          p.dy = p.ty * u * u; p.dx = p.tx * u; p.rot = p.tilt * Math.pow(u, .7) + p.spin * Math.sin(Math.PI * u);
          if (!p.z0) { p.z0 = 1; p.e.style.zIndex = String(p.z); }
        } else {
          var w = (t - p.T) / .38;
          if (w >= 1) { p.dy = p.ty; p.dx = p.tx; p.rot = p.tilt; p.rest = true; }
          else { p.dy = p.ty - p.bnc * Math.sin(Math.PI * w) * (1 - w); p.dx = p.tx; p.rot = p.tilt + (p.spin * .05) * Math.sin(Math.PI * 3 * w) * (1 - w); }
        }
        put(p);
      }
      if (mainOK && el > 450 && maxScroll > 0) { var s0 = main.scrollTop, mx = main.scrollHeight - main.clientHeight; main.scrollTop = s0 + (mx - s0) * Math.min(1, 0.045 * 2.4) + 0.6; }
      if (el > tEnd + 300) {
        P.forEach(function (p) { p.dy = p.ty; p.dx = p.tx; p.rot = p.tilt; p.rest = true; put(p); });
        finished = true; if (mainOK) main.scrollTop = main.scrollHeight; return setTimeout(stage2, 500);
      }
      requestAnimationFrame(frame);
    }
    if (calm || !P.length) setTimeout(stage2, 60); else requestAnimationFrame(function (n0) { t0 = n0; frame(n0); });

    /* ---------- 2) Yoco caché sous les débris ---------- */
    function stage2() {
      var bw = Math.min(300, vw - 40);
      btn = document.createElement("button"); btn.type = "button"; btn.className = "egg-btn broken"; btn.setAttribute("data-notr", ""); btn.textContent = t.fix; btn.style.width = bw + "px";
      var hostMain = mainOK && !calm && landed.length;
      if (hostMain) {                                              // dans la page, SOUS les débris tombés
        main.style.position = "relative";
        var best = 0, bestM = -1;
        for (var k = 0; k < 24; k++) {
          var x = rnd(10, Math.max(11, main.clientWidth - bw - 10)), a0 = Math.floor((x + mRect.left) / BIN), b0 = Math.floor((x + mRect.left + bw) / BIN), s0 = 0, c0 = 0;
          for (var q0 = a0; q0 <= b0; q0++) { s0 += H.main[q0] || 0; c0++; }
          var m0 = s0 / Math.max(1, c0); if (m0 > bestM) { bestM = m0; best = x; }
        }
        btn.style.cssText += ";position:absolute;left:" + best.toFixed(0) + "px;top:" + (floorMain - 44 - rnd(0, 8)).toFixed(0) + "px;z-index:1;transform:rotate(" + rnd(-4, 4).toFixed(1) + "deg)";
        main.appendChild(btn);
      } else { btn.style.cssText += ";position:fixed;left:" + ((vw - bw) / 2) + "px;top:" + (vh - 110) + "px"; ov.appendChild(btn); }
      ov.insertAdjacentHTML("beforeend", '<div class="egg-hint">' + t.hint + '</div><div class="egg-zone"><span>' + t.zone + '</span></div>');
      var zone = ov.querySelector(".egg-zone"), hint = ov.querySelector(".egg-hint");
      requestAnimationFrame(function () { hint.classList.add("on"); });
      btn.style.pointerEvents = "auto";
      var jig = setTimeout(function () { if (btn && btn.isConnected && !ghostBtn) btn.classList.add("jig"); }, 6000);
      var z = zone.getBoundingClientRect(), zx = z.left + z.width / 2, zy = z.top + z.height / 2, drag = false, ox = 0, oy = 0, sx = 0, sy = 0, home = null;
      function near(r) { return Math.hypot(r.left + r.width / 2 - zx, r.top + r.height / 2 - zy) < Math.max(80, z.height); }
      function mkGhost(r) {
        var g = document.createElement("button"); g.type = "button"; g.className = "egg-btn broken drag"; g.setAttribute("data-notr", ""); g.textContent = t.fix;
        g.style.cssText += ";position:fixed;left:" + r.left + "px;top:" + r.top + "px;width:" + r.width + "px;pointer-events:auto;z-index:5"; return g;
      }
      btn.addEventListener("pointerdown", function (ev) {
        if (ghostBtn) return; clearTimeout(jig); btn.classList.remove("jig");
        var r = btn.getBoundingClientRect(); home = r; ghostBtn = mkGhost(r); ov.appendChild(ghostBtn); btn.style.visibility = "hidden";
        ghostBtn.setPointerCapture(ev.pointerId); drag = true; sx = ev.clientX; sy = ev.clientY; ox = oy = 0; zone.classList.add("show"); ev.preventDefault();
        ghostBtn.addEventListener("pointermove", mv); ghostBtn.addEventListener("pointerup", up); ghostBtn.addEventListener("pointercancel", up);
        ghostBtn.addEventListener("keydown", function (e2) { if (e2.key === "Enter") { snap(); } });
      });
      function mv(ev) {
        if (!drag) return; ox = ev.clientX - sx; oy = ev.clientY - sy;
        ghostBtn.style.transform = "translate(" + ox + "px," + oy + "px) rotate(" + Math.max(-7, Math.min(7, (ev.movementX || 0) * .7)) + "deg)"; zone.classList.toggle("hot", near(ghostBtn.getBoundingClientRect()));
      }
      function up() {
        if (!drag) return; drag = false;
        if (near(ghostBtn.getBoundingClientRect())) return snap();
        zone.classList.remove("show", "hot"); ghostBtn.style.transition = "transform .45s cubic-bezier(.3,1.4,.5,1)"; ghostBtn.style.transform = "translate(0,0)";
        var gb = ghostBtn; setTimeout(function () { if (gb === ghostBtn) { btn.style.visibility = ""; gb.remove(); ghostBtn = null; } }, 480);
      }
      function snap() {
        drag = false; var r = ghostBtn.getBoundingClientRect(), dx = zx - (r.left + r.width / 2), dy = zy - (r.top + r.height / 2);
        ghostBtn.style.transition = "transform .35s cubic-bezier(.3,1.5,.5,1)"; ghostBtn.style.transform = "translate(" + (ox + dx) + "px," + (oy + dy) + "px)";
        ghostBtn.classList.remove("broken", "drag"); ghostBtn.classList.add("gold"); ghostBtn.style.pointerEvents = "none"; hint.classList.remove("on"); zone.classList.remove("show", "hot");
        setTimeout(repair, 1000);
      }
      btn.addEventListener("keydown", function (ev) {            // accessibilité : Entrée = le déposer directement
        if (ev.key !== "Enter" || ghostBtn) return; var r = btn.getBoundingClientRect(); ghostBtn = mkGhost(r); ov.appendChild(ghostBtn); btn.style.visibility = "hidden"; ox = oy = 0; snap();
      });
      btn.tabIndex = 0; try { btn.focus({ preventScroll: true }); } catch (e) { }
    }

    /* ---------- 3) réparation : les derniers tombés remontent en premier ---------- */
    function repair() {
      var n = landed.length, maxEnd = 0, order = landed.slice().sort(function (a, b) { return b.lat - a.lat; });
      var camFrom = mainOK ? main.scrollTop : 0, camT0 = performance.now() + 250, camDur = 2300;
      ghosts.forEach(function (g) { g.classList.remove("egg-ghost"); });         // les contenants réapparaissent
      order.forEach(function (p, i) {
        var delay = 150 + (i / Math.max(1, n)) * 2500 + rnd(0, 120), dur = rnd(650, 950);
        p.e.style.translate = ""; p.e.style.rotate = "";
        p.anim = p.e.animate([{ translate: p.dx.toFixed(1) + "px " + p.dy.toFixed(1) + "px", rotate: p.rot.toFixed(1) + "deg" }, { translate: "0px -22px", rotate: (-p.rot * .12).toFixed(1) + "deg", offset: .72 }, { translate: "0px 0px", rotate: "0deg" }],
          { duration: dur, delay: delay, easing: "cubic-bezier(.3,.7,.35,1)", fill: "both" });
        maxEnd = Math.max(maxEnd, delay + dur);
      });
      if (mainOK && camFrom !== st0) (function cam(nw) {
        var k = Math.min(1, Math.max(0, (nw - camT0) / camDur)), e = 1 - Math.pow(1 - k, 3); main.scrollTop = camFrom + (st0 - camFrom) * e; if (k < 1) requestAnimationFrame(cam);
      })(performance.now());
      setTimeout(function () {
        P.forEach(function (p) { if (p.anim) { try { p.anim.cancel(); } catch (e) { } } });
        restoreAll(); if (mainOK) main.scrollTop = st0; if (btn) btn.remove(); if (ghostBtn) ghostBtn.remove(); btn = ghostBtn = null; body.style.pointerEvents = pe0;
        ov.innerHTML = '<div class="egg-dim"></div><div class="egg-box bravo"><div class="egg-ok">✓</div><div class="egg-bravo">' + t.bravo + '</div><div class="egg-sub">' + t.sub + ' 💛</div></div>'; ov.classList.add("bravo");
        requestAnimationFrame(function () { ov.classList.add("on"); });
        if (!calm) for (var k = 0; k < 26; k++) {
          var s = document.createElement("i"); s.className = "egg-conf"; s.textContent = ["✨", "⭐", "💛", "🎉", "🧹", "🛏️"][k % 6];
          s.style.cssText = "left:" + rnd(5, 95) + "%;animation-delay:" + rnd(0, .8).toFixed(2) + "s;animation-duration:" + rnd(1.6, 2.8).toFixed(2) + "s;font-size:" + rnd(16, 30).toFixed(0) + "px"; ov.appendChild(s);
        }
        ov.addEventListener("click", cleanup, { once: true }); setTimeout(cleanup, calm ? 2200 : 3400);
      }, calm ? 250 : maxEnd + 350);
    }
  }
  document.addEventListener("click", function (ev) {
    if (busy || !ev.target.closest) return;
    var sel = document.body.classList.contains("l-phone") ? ".logo, h1" : ".logo";
    if (!ev.target.closest(sel)) return;
    var n = Date.now(); clicks = clicks.filter(function (x) { return n - x < 900; }); clicks.push(n);
    if (clicks.length >= 3) { clicks = []; run(); }
  });
})();
