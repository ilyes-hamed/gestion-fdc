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
      p.dx = 0; p.dy = 0; p.vy = 0; p.vx = 0; p.rot = 0; p.vr = 0; p.rest = false; p.go = false; p.lat = 0;
      p.rel = 700 + Math.random() * 1500; p.rum = rnd(0.8, 2.6);
      p.mass = Math.min(1.8, Math.max(.7, Math.sqrt(p.w * p.h) / 150));
    });
    ghosts.forEach(function (g) { g.classList.add("egg-ghost"); });
    unclip.forEach(function (u) { u.classList.add("egg-unclip"); });

    var BIN = 24, nb = Math.ceil(Math.max(vw, mainOK ? main.scrollWidth + mRect.left : vw) / BIN) + 3;
    var H = { main: new Array(nb).fill(0), scr: new Array(nb).fill(0) };
    var floorMain = mainOK ? main.scrollHeight : vh, floorScr = vh;
    function ground(p) {
      var f = p.inMain ? floorMain : floorScr, hh = p.inMain ? H.main : H.scr;
      var a = Math.max(0, Math.floor((p.cx + p.dx - p.w * .4) / BIN)), b = Math.min(nb - 1, Math.floor((p.cx + p.dx + p.w * .4) / BIN)), m = 0;
      for (var k = a; k <= b; k++) if (hh[k] > m) m = hh[k];
      return { y: f - m, m: m, a: a, b: b, hh: hh };
    }
    function put(p) { p.e.style.translate = p.dx.toFixed(1) + "px " + p.dy.toFixed(1) + "px"; p.e.style.rotate = p.rot.toFixed(2) + "deg"; }
    function settle(p) {   // pose une pièce sur le tas
      var g = ground(p); p.dy = g.y - (p.top + p.h); p.rest = true; p.vy = p.vx = p.vr = 0;
      var inc = Math.min(p.h * .5, 34); for (var k = g.a; k <= g.b; k++) g.hh[k] = Math.max(g.hh[k], g.m + inc);
      p.rot = rnd(-16, 16) * (p.w > 200 ? .45 : 1); p.lat = performance.now(); landed.push(p); p.e.style.zIndex = String(2 + landed.length); put(p);
    }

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

    /* ---------- 1) effondrement physique ---------- */
    var landed = [], G = 2600, t0 = 0, last = 0, acc = 0, finished = false, FIX = 1 / 60;
    function allRest() { for (var i = 0; i < P.length; i++) if (!P[i].rest) return false; return true; }
    function sim(dt, el) {
      for (var i = 0; i < P.length; i++) {
        var p = P[i]; if (p.rest) continue;
        if (el < p.rel) continue;
        if (!p.go) { p.go = true; p.vr = rnd(-60, 60) / p.mass; p.vx = rnd(-70, 70); p.vy = rnd(0, 40); }
        p.vy += G * dt; p.dy += p.vy * dt; p.dx += p.vx * dt; p.rot += p.vr * dt;
        var wl = (p.inMain ? mRect.left : 0) + p.w / 2, wr = (p.inMain ? mRect.left + main.clientWidth : vw) - p.w / 2;
        if (p.cx + p.dx < wl) { p.dx = wl - p.cx; p.vx = Math.abs(p.vx) * .35; } else if (p.cx + p.dx > wr) { p.dx = wr - p.cx; p.vx = -Math.abs(p.vx) * .35; }
        var g = ground(p), bottom = p.top + p.h + p.dy;
        if (bottom >= g.y) {
          p.dy = g.y - (p.top + p.h);
          if (p.vy > 450) { p.vy = -p.vy * .24; p.vr *= .55; p.vx *= .55; p.dy -= 1; }
          else {
            var lo = 1e9, dirn = 0, hl = 0, hr = 0, c1 = 0, c2 = 0;
            for (var q = 1; q <= 4; q++) { hl += g.hh[Math.max(0, g.a - q)] || 0; hr += g.hh[Math.min(nb - 1, g.b + q)] || 0; }
            hl /= 4; hr /= 4; lo = Math.min(hl, hr);
            if (g.m - lo > 44 && (p.slide = (p.slide || 0) + 1) < 60 && p.w < 420) { dirn = hl < hr ? -1 : 1; p.vx = dirn * rnd(140, 260); p.vy = 0; p.vr += dirn * rnd(30, 110); p.dy -= 1; }
            else { settle(p); continue; }
          }
        }
      }
    }
    function frame(now) {
      if (finished) return;
      var dt = Math.min(0.1, (now - last) / 1000); last = now; acc += dt; var el = now - t0, n = 0;
      // grondement avant la chute
      for (var i = 0; i < P.length; i++) {
        var q = P[i]; if (q.go || q.rest) continue;
        var amp = Math.min(3.2, el / 300) * q.rum;
        q.e.style.translate = ((Math.random() - .5) * amp * 2).toFixed(1) + "px " + ((Math.random() - .5) * amp).toFixed(1) + "px"; q.e.style.rotate = ((Math.random() - .5) * amp * .5).toFixed(2) + "deg";
      }
      while (acc >= FIX && n < 6) { sim(FIX, el - (acc - FIX) * 1000); acc -= FIX; n++; }
      if (acc > FIX * 6) acc = 0;
      for (var j = 0; j < P.length; j++) { var p = P[j]; if (p.go && !p.rest) put(p); }
      if (mainOK && el > 450 && maxScroll > 0) { var s = main.scrollTop, mx = main.scrollHeight - main.clientHeight; main.scrollTop = s + (mx - s) * Math.min(1, dt * 2.6) + 0.6; }
      if ((allRest() && el > 1500) || el > 10000) {
        P.forEach(function (p) { if (!p.rest) { p.go = true; settle(p); } });   // les retardataires se posent sur le tas
        finished = true; if (mainOK) main.scrollTop = main.scrollHeight; return setTimeout(stage2, 500);
      }
      requestAnimationFrame(frame);
    }
    if (calm || !P.length) setTimeout(stage2, 60); else requestAnimationFrame(function (n0) { t0 = last = n0; frame(n0); });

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
