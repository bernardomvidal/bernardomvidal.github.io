/* Pesquisa do site. O índice é gerado no build a partir das páginas publicadas, partido por secção
   (pesquisa/<secção>.json, listados em pesquisa/indice.json), e só é descarregado quando se pesquisa:
   as secções chegam em paralelo e os resultados aparecem à medida; com um filtro, só vem essa secção.
   Tudo corre aqui: o que se escreve não sai do navegador. */
(function () {
  "use strict";
  var POR_PAGINA = 20, PASSAGENS = 3, JANELA = 110;
  var VAZIAS = ("a o e as os de da do das dos em na no nas nos ao aos à às um uma uns umas para por com " +
    "que se ou é sem sob").split(" ");

  var form, campo, estado, lista, filtros, mais;
  var dados = null, aCarregar = null, resultados = [], filtro = "", mostrados = 0, adiado = 0;
  /* dados: { seccoes: [{id, nome, ficheiro, v, paginas, estado}], paginas: [[url, título, secção]], segmentos } */

  /* minúsculas e sem acentos; «º»/«ª» passam a «o»/«a» (NFKD) */
  function norm(s) { return s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }
  /* versão com mapa de posições, para destacar no texto original */
  function normMapa(s) {
    var out = "", mapa = [];
    for (var i = 0; i < s.length; i++) {
      var n = norm(s[i]);
      for (var k = 0; k < n.length; k++) mapa.push(i);
      out += n;
    }
    mapa.push(s.length);
    return { t: out, m: mapa };
  }
  function letra(c) { return !!c && /[a-z0-9]/.test(c); }
  function esc(s) {
    return s.replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; });
  }

  /* termos: expressões entre aspas (retas ou «») e palavras soltas, sem as palavras vazias */
  function termos(q) {
    var out = [], resto = q.replace(/["«“]([^"»”]+)["»”]/g, function (_, f) {
      var t = norm(f).replace(/\s+/g, " ").trim();
      if (t) out.push(t);
      return " ";
    });
    var palavras = norm(resto).split(/[^a-z0-9.\-]+/).map(function (w) { return w.replace(/^[.\-]+|[.\-]+$/g, ""); })
      .filter(Boolean);
    var cheias = palavras.filter(function (w) { return VAZIAS.indexOf(w) < 0; });
    return out.concat(cheias.length ? cheias : palavras);
  }

  /* ocorrências de t em h a começar no início de uma palavra */
  function ocorrencias(h, t, max) {
    var n = 0, i = h.indexOf(t);
    while (i >= 0 && n < max) {
      if (!letra(h[i - 1])) n++;
      i = h.indexOf(t, i + 1);
    }
    return n;
  }
  function primeira(h, t) {
    var i = h.indexOf(t);
    while (i >= 0 && letra(h[i - 1])) i = h.indexOf(t, i + 1);
    return i;
  }

  function manifesto() {
    if (aCarregar) return aCarregar;
    aCarregar = fetch(form.getAttribute("data-indice"), { cache: "no-cache" }).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.json();
    }).then(function (m) {
      m.seccoes.forEach(function (sc) { sc.estado = "por carregar"; });
      dados = { seccoes: m.seccoes, paginas: [], segmentos: [] };
      if (filtro && !seccao(filtro)) filtro = "";
      return dados;
    }).catch(function () {
      aCarregar = null;
      estado.textContent = "Não foi possível carregar o índice da pesquisa. Tente recarregar a página.";
    });
    return aCarregar;
  }

  function seccao(id) {
    for (var i = 0; i < dados.seccoes.length; i++) if (dados.seccoes[i].id === id) return dados.seccoes[i];
    return null;
  }

  /* descarrega as secções de que a pesquisa precisa (a do filtro, ou todas), em paralelo */
  function garantir() {
    if (!dados) return;
    dados.seccoes.forEach(function (sc) {
      if (sc.estado !== "por carregar" || (filtro && sc.id !== filtro)) return;
      sc.estado = "a carregar";
      fetch(sc.ficheiro + "?v=" + sc.v).then(function (r) {
        if (!r.ok) throw new Error(r.status);
        return r.json();
      }).then(function (d) {
        var base = dados.paginas.length;
        d.paginas.forEach(function (p) { p[2] = sc.id; p.n = norm(p[1]); dados.paginas.push(p); });
        d.segmentos.forEach(function (sg) { sg[0] += base; sg.n = norm(sg[3]); sg.nt = norm(sg[2] || ""); dados.segmentos.push(sg); });
        sc.estado = "pronta";
        atualizar();
      }).catch(function () {
        sc.estado = "erro";
        atualizar();
      });
    });
  }

  function pendentes() {
    return dados ? dados.seccoes.filter(function (sc) {
      return (!filtro || sc.id === filtro) && (sc.estado === "a carregar" || sc.estado === "por carregar");
    }) : [];
  }

  function procurar(q) {
    var ts = termos(q), porPagina = {}, frase = norm(q).replace(/["«»“”]/g, "").replace(/\s+/g, " ").trim();
    if (!ts.length) return [];
    dados.segmentos.forEach(function (s, idx) {
      var pag = dados.paginas[s[0]], pts = 0;
      for (var k = 0; k < ts.length; k++) {
        var t = ts[k], noTexto = ocorrencias(s.n, t, 20), noTit = ocorrencias(pag.n, t, 1), naParte = ocorrencias(s.nt, t, 1);
        if (!noTexto && !noTit && !naParte) return;          // todas as palavras têm de estar na passagem
        pts += Math.min(noTexto, 6) + 8 * noTit + 4 * naParte;
      }
      if (ts.length > 1 && frase && s.n.indexOf(frase) >= 0) pts += 10;
      if (ts.some(function (t) { return ocorrencias(s.n, t, 1); }) === false) pts -= 2;   // só no título
      var g = porPagina[s[0]] || (porPagina[s[0]] = { pag: pag, pts: 0, segs: [] });
      g.segs.push({ s: s, pts: pts, idx: idx });
    });
    var grupos = Object.keys(porPagina).map(function (k) {
      var g = porPagina[k];
      g.segs.sort(function (a, b) { return b.pts - a.pts || a.idx - b.idx; });
      g.pts = g.segs[0].pts + Math.min(g.segs.length - 1, 10) * 0.5;
      g.titulo = !!frase && primeira(g.pag.n, frase) >= 0;        // a pesquisa está no título: a página vem à frente
      if (g.titulo) g.pts = 1000 + g.pts / 100;
      if (g.pag[2] === "rjal") g.pts += g.titulo ? 1 : 0.5;  // em empate, a obra central primeiro
      return g;
    });
    grupos.sort(function (a, b) { return b.pts - a.pts || a.pag[1].localeCompare(b.pag[1], "pt"); });
    grupos.ts = ts;
    return grupos;
  }

  /* excerto à volta da primeira ocorrência, com todas as ocorrências destacadas */
  function excerto(texto, ts) {
    var nm = normMapa(texto), h = nm.t, pos = -1, k, i;
    for (k = 0; k < ts.length; k++) {
      i = primeira(h, ts[k]);
      if (i >= 0 && (pos < 0 || i < pos)) pos = i;
    }
    var ini = 0, fim = texto.length;
    if (pos >= 0) {
      var o = nm.m[pos];
      ini = Math.max(0, o - JANELA);
      fim = Math.min(texto.length, o + JANELA * 1.6);
    } else fim = Math.min(texto.length, JANELA * 2);
    if (ini > 0) { var e = texto.indexOf(" ", ini); if (e > 0 && e < ini + 20) ini = e + 1; }
    if (fim < texto.length) { var f = texto.lastIndexOf(" ", fim); if (f > fim - 20) fim = f; }
    var marcas = [];
    ts.forEach(function (t) {
      var j = h.indexOf(t);
      while (j >= 0) {
        if (!letra(h[j - 1])) {
          var a = nm.m[j], b = nm.m[j + t.length];
          if (a >= ini && b <= fim) marcas.push([a, b]);
        }
        j = h.indexOf(t, j + 1);
      }
    });
    marcas.sort(function (x, y) { return x[0] - y[0] || (y[1] - y[0]) - (x[1] - x[0]); });   // a mais longa primeiro
    var out = ini > 0 ? "… " : "", cur = ini;
    marcas.forEach(function (m) {
      if (m[0] < cur) return;
      out += esc(texto.slice(cur, m[0])) + "<mark>" + esc(texto.slice(m[0], m[1])) + "</mark>";
      cur = m[1];
    });
    out += esc(texto.slice(cur, fim)) + (fim < texto.length ? " …" : "");
    return out;
  }

  function ligacao(pag, s) {
    /* só a âncora: um fragmento de texto (#:~:text=) saltaria para a primeira ocorrência da página,
       que pode não ser a passagem encontrada */
    return pag[0] + (s[1] ? "#" + encodeURIComponent(s[1]) : "");
  }

  /* «3 Epígrafe» de um parágrafo #anot-3-5 passa a «3.5 Epígrafe»: distingue as passagens da mesma nota */
  function rotulo(s) {
    var m = /^anot-(\d+)-(\d+)$/.exec(s[1] || "");
    return m && s[2].indexOf(m[1] + " ") === 0 ? m[1] + "." + m[2] + s[2].slice(m[1].length) : s[2];
  }

  function desenharFiltros() {
    var conta = {}, total = resultados.length;
    resultados.forEach(function (g) { conta[g.pag[2]] = (conta[g.pag[2]] || 0) + 1; });
    filtros.innerHTML = "";
    if (!campo.value.trim() || !dados) { filtros.hidden = true; return; }
    /* secções com resultados, e as que ainda estão a chegar (contagem «…») */
    var lista_ = [["", "Todas", filtro ? "" : total]].concat(dados.seccoes.filter(function (sc) {
      return conta[sc.id] || sc.id === filtro || sc.estado === "a carregar" || (!filtro && sc.estado === "por carregar");
    }).map(function (sc) { return [sc.id, sc.nome, sc.estado === "pronta" ? conta[sc.id] || 0 : "…"]; }));
    lista_.forEach(function (f) {
      var bt = document.createElement("button");
      bt.type = "button";
      bt.setAttribute("aria-pressed", String(f[0] === filtro));
      bt.innerHTML = esc(f[1]) + (f[2] !== "" ? ' <span class="n">' + f[2] + "</span>" : "");
      bt.addEventListener("click", function () {
        filtro = f[0];
        guardarUrl();
        garantir();
        desenharFiltros();
        desenhar(true);
      });
      filtros.appendChild(bt);
    });
    filtros.hidden = false;
  }

  function visiveis() { return filtro ? resultados.filter(function (g) { return g.pag[2] === filtro; }) : resultados; }

  function desenhar(deInicio) {
    var vs = visiveis(), ts = resultados.ts || [];
    if (deInicio) { lista.innerHTML = ""; mostrados = 0; }
    var ate = Math.min(vs.length, mostrados + POR_PAGINA);
    for (var i = mostrados; i < ate; i++) {
      var g = vs[i], li = document.createElement("li"), principal = g.segs[0];
      var h = '<p class="res-sec">' + esc(seccao(g.pag[2]).nome) + "</p>" +
        '<h2><a href="' + esc(g.titulo ? g.pag[0] : ligacao(g.pag, principal.s)) + '">' + esc(g.pag[1]) + "</a></h2>";
      g.segs.slice(0, PASSAGENS).forEach(function (sg, n) {
        h += '<p class="res-trecho">' + (sg.s[2] ? '<a class="res-parte" href="' + esc(ligacao(g.pag, sg.s)) +
          '">' + esc(rotulo(sg.s)) + "</a> " : "") + excerto(sg.s[3], ts) + "</p>";
      });
      if (g.segs.length > PASSAGENS) {
        h += '<p class="res-outras">e mais ' + (g.segs.length - PASSAGENS) + " passage" +
          (g.segs.length - PASSAGENS === 1 ? "m" : "ns") + " nesta página</p>";
      }
      li.innerHTML = h;
      lista.appendChild(li);
    }
    mostrados = ate;
    mais.hidden = mostrados >= vs.length;
    var n = vs.length, falta = pendentes(), erro = dados && dados.seccoes.some(function (sc) {
      return sc.estado === "erro" && (!filtro || sc.id === filtro);
    });
    estado.textContent = !ts.length ? "" :
      (falta.length && !n ? "" : n === 0 ? "Sem resultados. Experimente menos palavras ou outra forma da palavra." :
        n + (n === 1 ? " página encontrada." : " páginas encontradas.")) +
      (falta.length ? (n ? " " : "") + "A carregar: " + falta.map(function (sc) { return sc.nome; }).join(", ") + "…" : "") +
      (erro ? " Uma parte do índice não carregou; recarregue a página." : "");
  }

  function guardarUrl() {
    var q = campo.value.trim(), url = new URL(location.href);
    if (q) url.searchParams.set("q", q); else url.searchParams.delete("q");
    if (filtro) url.searchParams.set("s", filtro); else url.searchParams.delete("s");
    history.replaceState(null, "", url);
    document.title = (q ? "«" + q.replace(/["«»“”]/g, "").trim() + "» — " : "") + document.title.replace(/^«.*?» — /, "");
  }

  /* volta a procurar com o que já chegou, sem encolher a lista que já estava à vista */
  function atualizar() {
    var q = campo.value.trim();
    if (!q || !dados) return;
    var antes = mostrados;
    resultados = procurar(q);
    desenharFiltros();
    desenhar(true);
    while (mostrados < antes && !mais.hidden) desenhar(false);
  }

  function executar() {
    var q = campo.value.trim();
    guardarUrl();
    if (!q) { resultados = []; lista.innerHTML = ""; estado.textContent = ""; filtros.hidden = true; mais.hidden = true; return; }
    if (!dados) estado.textContent = "A carregar o índice…";
    manifesto().then(function () {
      if (!dados || campo.value.trim() !== q) return;
      garantir();
      mostrados = 0;
      atualizar();
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    form = document.querySelector(".pesquisa-form");
    if (!form) return;
    campo = form.querySelector("input");
    estado = document.querySelector(".pesquisa-estado");
    lista = document.querySelector(".pesquisa-res");
    filtros = document.querySelector(".pesquisa-filtros");
    mais = document.querySelector(".pesquisa-mais");
    form.addEventListener("submit", function (e) { e.preventDefault(); clearTimeout(adiado); executar(); });
    campo.addEventListener("input", function () { clearTimeout(adiado); adiado = setTimeout(executar, 220); });
    /* ao entrar na caixa já se começa a descarregar, para os resultados estarem prontos mais cedo */
    campo.addEventListener("focus", function () { manifesto().then(garantir); }, { once: true });
    mais.querySelector("button").addEventListener("click", function () { desenhar(false); });
    var p = new URLSearchParams(location.search);
    filtro = p.get("s") || "";
    if (p.get("q")) { campo.value = p.get("q"); executar(); } else campo.focus();
  });
})();
