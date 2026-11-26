// Pantalla de carga que tapa GeForce NOW y Steam mientras arranca el juego.
// La barra avanza según la fase que ve el detector y, dentro de cada fase,
// sigue avanzando despacio (sin llegar nunca al final hasta que el juego empieza).
const $ = (id) => document.getElementById(id);
const escena = $('escena');
const PASOS = { esperando: 0.1, ninguna: 0.1, app: 0.3, neutra: 0.5, steam: 0.62, carga: 0.74, juego: 0.88 };
let reloj = null;
let progreso = 0.04;
let objetivo = 0.1;
let goteo = null;

function pintarBarra(p) {
  const pct = `${Math.round(Math.min(1, p) * 1000) / 10}%`;
  $('relleno').style.width = pct;
  $('punta').style.left = pct;
}

function avanzar(hasta) {
  objetivo = Math.max(objetivo, hasta);
  progreso = Math.max(progreso, hasta - 0.06);
  pintarBarra(progreso);
}

function empezarGoteo() {
  clearInterval(goteo);
  goteo = setInterval(() => {
    // se acerca poco a poco al siguiente tramo
    const techo = Math.min(0.96, objetivo + 0.08);
    progreso += (techo - progreso) * 0.035;
    pintarBarra(progreso);
  }, 1000);
}

function ponerEstado(texto) {
  const e = $('estado');
  if (!texto || e.textContent === texto) return;
  e.classList.add('cambiando');
  setTimeout(() => { e.textContent = texto; e.classList.remove('cambiando'); }, 250);
}

function mostrar(d) {
  clearTimeout(reloj);
  $('prueba').hidden = !d.prueba;
  escena.hidden = !!d.prueba;
  if (d.prueba) return;
  escena.classList.remove('saliendo', 'parado', 'visible');
  const img = $('img');
  if (d.fondo) { img.src = d.fondo; img.hidden = false; } else { img.hidden = true; img.removeAttribute('src'); }
  const logo = $('logo');
  const titulo = $('titulo');
  titulo.textContent = d.nombre || '';
  titulo.hidden = false;
  logo.hidden = true;
  if (d.logo) {
    logo.onload = () => { logo.hidden = false; titulo.hidden = true; };
    logo.onerror = () => { logo.hidden = true; titulo.hidden = false; };
    logo.src = d.logo;
  }
  $('estado').textContent = d.estado || '';
  progreso = 0.03;
  objetivo = 0.08;
  pintarBarra(progreso);
  empezarGoteo();
  void escena.offsetWidth; // reinicia la animación de entrada
  escena.classList.add('visible');
}

function cerrar(mensaje) {
  clearInterval(goteo);
  if (mensaje) {
    escena.classList.add('parado');
    ponerEstado(mensaje);
    reloj = setTimeout(() => escena.classList.add('saliendo'), 2500);
  } else {
    pintarBarra(1);
    reloj = setTimeout(() => escena.classList.add('saliendo'), 350);
  }
}

const canal = window.carga;
if (canal) {
  canal.alMensaje((d) => {
    if (d.mostrar) mostrar(d);
    else if (d.cerrar) cerrar(d.mensaje);
    else {
      if (d.paso && PASOS[d.paso] != null) avanzar(PASOS[d.paso]);
      if (d.estado) ponerEstado(d.estado);
    }
  });
} else {
  // Vista previa en un navegador: carga.html?demo
  const CDN = 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1245620/';
  const p = new URLSearchParams(location.search);
  mostrar({ nombre: 'Marea Cero', fondo: `${CDN}library_hero.jpg`, logo: p.has('sinlogo') ? null : `${CDN}logo.png`, estado: 'Abriendo GeForce NOW', prueba: p.has('prueba') });
  setTimeout(() => { avanzar(PASOS.app); ponerEstado('Conectando con el servidor'); }, 300);
  setTimeout(() => { avanzar(PASOS.steam); ponerEstado('Preparando tu partida'); }, 900);
  if (p.has('mensaje')) setTimeout(() => cerrar('GeForce NOW te ha puesto en cola'), 1200);
}
