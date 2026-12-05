/* Tema dia/noite. Por omissão segue o sistema; a escolha feita no botão fica guardada neste navegador
   (localStorage, chave "tema") e não sai dele. Carregado no <head>, sem defer, para a página não piscar. */
(function () {
  var raiz = document.documentElement, CHAVE = "tema";
  var escuroNoSistema = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;

  function guardado() { try { return localStorage.getItem(CHAVE); } catch (e) { return null; } }
  function guardar(t) { try { t ? localStorage.setItem(CHAVE, t) : localStorage.removeItem(CHAVE); } catch (e) {} }
  function sistema() { return escuroNoSistema && escuroNoSistema.matches ? "escuro" : "claro"; }
  function atual() { return raiz.getAttribute("data-tema") || sistema(); }

  var t = guardado();
  if (t === "claro" || t === "escuro") raiz.setAttribute("data-tema", t);

  function pintar(botao) {
    var para = atual() === "escuro" ? "claro" : "escuro";
    botao.setAttribute("data-para", para);
    botao.setAttribute("aria-label", para === "escuro" ? "Mudar para o modo noite" : "Mudar para o modo dia");
    botao.querySelector(".tema-txt").textContent = para === "escuro" ? "Noite" : "Dia";
  }

  document.addEventListener("DOMContentLoaded", function () {
    var botao = document.querySelector(".tema");
    if (!botao) return;
    botao.hidden = false;
    pintar(botao);
    botao.addEventListener("click", function () {
      var novo = atual() === "escuro" ? "claro" : "escuro";
      if (novo === sistema()) {            // igual ao sistema: volta a segui-lo
        raiz.removeAttribute("data-tema");
        guardar(null);
      } else {
        raiz.setAttribute("data-tema", novo);
        guardar(novo);
      }
      pintar(botao);
    });
    if (escuroNoSistema && escuroNoSistema.addEventListener) {
      escuroNoSistema.addEventListener("change", function () { pintar(botao); });
    }
  });
})();
