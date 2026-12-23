/**
 * Google Identity Services: el script se carga solo cuando se muestra el botón
 * (en el ingreso), una vez por página. Devuelve `google.accounts.id`.
 */
const URL_GIS = "https://accounts.google.com/gsi/client";
let cargando = null;

export const cargarGoogle = () => {
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
  if (!cargando) {
    cargando = new Promise((resolver, rechazar) => {
      const script = document.createElement("script");
      script.src = URL_GIS;
      script.async = true;
      script.onload = () =>
        window.google?.accounts?.id
          ? resolver(window.google.accounts.id)
          : rechazar(new Error("Google no respondió"));
      script.onerror = () => {
        cargando = null; // el próximo intento vuelve a probar
        script.remove();
        rechazar(new Error("No se pudo cargar Google"));
      };
      document.head.appendChild(script);
    });
  }
  return cargando;
};
