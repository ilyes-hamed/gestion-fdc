/* Petit secret : 3 clics sur le logo « FDC » → tout s'effondre, puis Yoco répare. Aucun effet sur les données. */
(function () {
  "use strict";
  var TXT = {
    fr: { oops: "Oups…", fix: "Ne t'inquiète pas, Yoco est là pour réparer ta bêtise !", bravo: "Bravo, tout est réparé !", sub: "Yoco a tout remis en place" },
    en: { oops: "Oops…", fix: "Don't worry, Yoco is here to fix your mess!", bravo: "Well done, everything is fixed!", sub: "Yoco put everything back" },
    pl: { oops: "Ups…", fix: "Spokojnie, Yoco naprawi twoją wpadkę!", bravo: "Brawo, wszystko naprawione!", sub: "Yoco wszystko poukładał" },
    it: { oops: "Ops…", fix: "Non preoccuparti, Yoco è qui per rimediare al tuo pasticcio!", bravo: "Bravo, tutto è riparato!", sub: "Yoco ha rimesso tutto a posto" }
  };
  var busy = false, clicks = [];
  function T() { var l = (window.FDCI18N && FDCI18N.lang) || "fr"; return TXT[l] || TXT.fr; }
  function still() { return document.documentElement.getAttribute("data-motion") === "off" || !Element.prototype.animate; }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function pieces() {
    var vh = window.innerHeight, vw = window.innerWidth, out = [];
    var all = document.body.querySelectorAll("*");
    for (var i = 0; i < all.length; i++) {
      var e = all[i], tg = e.tagName;
      if (tg === "SCRIPT" || tg === "STYLE" || tg === "LINK" || tg === "OPTION" || e.closest("#egg")) continue;
      var r = e.getBoundingClientRect();
      if (r.width < 6 || r.height < 6 || r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw) continue;
      var leaf = e.children.length === 0 || /^(BUTTON|INPUT|SELECT|IMG|SVG|TABLE)$/.test(tg);
      if (!leaf) { var cs = getComputedStyle(e); leaf = (cs.backgroundColor !== "rgba(0, 0, 0, 0)" && cs.backgroundColor !== "transparent") || cs.boxShadow !== "none" || cs.backgroundImage !== "none"; }
      if (!leaf) continue;
      out.push({ e: e, top: r.top });
    }
    if (out.length > 260) { out.sort(function () { return Math.random() - .5; }); out.length = 260; }
    return out;
  }
  function run() {
    if (busy) return; busy = true;
    var t = T(), calm = still(), de = document.documentElement, list = calm ? [] : pieces(), anims = [];
    de.style.overflow = "hidden";
    var ov = document.createElement("div"); ov.id = "egg"; ov.setAttribute("data-notr", ""); ov.setAttribute("role", "dialog"); ov.setAttribute("aria-live", "polite");
    ov.innerHTML = '<div class="egg-box"><div class="egg-oops">' + t.oops + '</div><button type="button" class="egg-btn">' + t.fix + '</button></div>';
    var box = ov.firstChild, btn = ov.querySelector(".egg-btn");
    function cleanup() { anims.forEach(function (a) { try { a.cancel(); } catch (e) { } }); de.style.overflow = ""; ov.remove(); busy = false; }
    // 1) tremblement puis chute
    var vh = window.innerHeight;
    if (!calm) {
      document.body.animate([{ transform: "translate(0,0)" }, { transform: "translate(-7px,3px)" }, { transform: "translate(6px,-4px)" }, { transform: "translate(-5px,2px)" }, { transform: "translate(0,0)" }], { duration: 420, iterations: 1 });
      list.forEach(function (p) {
        var d = vh - p.top + rnd(120, 420), rot = rnd(-70, 70), dx = rnd(-90, 90);
        anims.push(p.e.animate([{ transform: "translate(0,0) rotate(0)" }, { transform: "translate(" + dx * .3 + "px," + -rnd(6, 26) + "px) rotate(" + rot * .15 + "deg)", offset: .12 }, { transform: "translate(" + dx + "px," + d + "px) rotate(" + rot + "deg)" }],
          { duration: rnd(800, 1500), delay: 380 + p.top / vh * 520 + rnd(0, 260), easing: "cubic-bezier(.55,.05,.85,.45)", fill: "forwards" }));
      });
    }
    var wait = calm ? 0 : 2300;
    setTimeout(function () {
      document.body.appendChild(ov);
      requestAnimationFrame(function () { ov.classList.add("on"); btn.focus({ preventScroll: true }); });
    }, wait);
    // 2) réparation au clic
    btn.addEventListener("click", function () {
      btn.disabled = true; box.classList.add("fixing");
      var maxEnd = 0;
      if (!calm) list.forEach(function (p, i) {
        var a = anims[i]; if (!a) return;
        var cur = getComputedStyle(p.e).transform, delay = 120 + (p.top / vh) * 650 + rnd(0, 250), dur = rnd(750, 1100);
        try { a.commitStyles && 0; } catch (e) { }
        var back = p.e.animate([{ transform: cur === "none" ? "translate(0,0)" : cur }, { transform: "translate(0,0) rotate(0)" }], { duration: dur, delay: delay, easing: "cubic-bezier(.3,1.5,.55,1)", fill: "both" });
        a.cancel(); anims[i] = back; maxEnd = Math.max(maxEnd, delay + dur);
      });
      setTimeout(function () {
        for (var i = 0; i < anims.length; i++) { try { anims[i].cancel(); } catch (e) { } }
        anims = [];
        box.classList.remove("fixing"); box.classList.add("bravo");
        box.innerHTML = '<div class="egg-ok">✓</div><div class="egg-bravo">' + t.bravo + '</div><div class="egg-sub">' + t.sub + ' 💛</div>';
        if (!calm) for (var k = 0; k < 22; k++) {
          var s = document.createElement("i"); s.className = "egg-conf"; s.textContent = ["✨", "⭐", "💛", "🎉", "🧹", "🛏️"][k % 6];
          s.style.cssText = "left:" + rnd(5, 95) + "%;animation-delay:" + rnd(0, .7).toFixed(2) + "s;animation-duration:" + rnd(1.6, 2.6).toFixed(2) + "s;font-size:" + rnd(16, 30).toFixed(0) + "px";
          ov.appendChild(s);
        }
        de.style.overflow = "";
        setTimeout(cleanup, calm ? 2200 : 3200);
        ov.addEventListener("click", cleanup, { once: true });
      }, calm ? 200 : maxEnd + 250);
    }, { once: true });
  }
  document.addEventListener("click", function (ev) {
    if (!ev.target.closest || !ev.target.closest(document.body.classList.contains("l-phone") ? ".logo, #main h1, main h1, h1" : ".logo")) return;
    var n = Date.now(); clicks = clicks.filter(function (x) { return n - x < 900; }); clicks.push(n);
    if (clicks.length >= 3) { clicks = []; run(); }
  });
})();
