/* GrúaXpert · Cotización formal (documento compartido por el panel y la liga del cliente).
   GXCot.hojas(c) arma las hojas tamaño carta; GXCot.totales(o) hace las cuentas.
   Nada aquí toca la red: sólo convierte los datos de la cotización en HTML. */
(function (W) {
  "use strict";
  const SPRITE = '<symbol id="cx-wa" viewBox="0 0 256 256"><g fill="currentColor"><path d="M152.58,145.23l23,11.48A24,24,0,0,1,152,176a72.08,72.08,0,0,1-72-72A24,24,0,0,1,99.29,80.46l11.48,23L101,118a8,8,0,0,0-.73,7.51,56.47,56.47,0,0,0,30.15,30.15A8,8,0,0,0,138,155ZM232,128A104,104,0,0,1,79.12,219.82L45.07,231.17a16,16,0,0,1-20.24-20.24l11.35-34.05A104,104,0,1,1,232,128Zm-40,24a8,8,0,0,0-4.42-7.16l-32-16a8,8,0,0,0-8,.5l-14.69,9.8a40.55,40.55,0,0,1-16-16l9.8-14.69a8,8,0,0,0,.5-8l-16-32A8,8,0,0,0,104,64a40,40,0,0,0-40,40,88.1,88.1,0,0,0,88,88A40,40,0,0,0,192,152Z"/></g></symbol><symbol id="cx-correo" viewBox="0 0 256 256"><g fill="currentColor"><path d="M224,48H32a8,8,0,0,0-8,8V192a16,16,0,0,0,16,16H216a16,16,0,0,0,16-16V56A8,8,0,0,0,224,48Zm-8,144H40V74.19l82.59,75.71a8,8,0,0,0,10.82,0L216,74.19V192Z"/></g></symbol><symbol id="cx-web" viewBox="0 0 256 256"><g fill="currentColor"><path d="M128,24h0A104,104,0,1,0,232,128,104.12,104.12,0,0,0,128,24Zm87.62,96H175.79C174,83.49,159.94,57.67,148.41,42.4A88.19,88.19,0,0,1,215.63,120ZM96.23,136h63.54c-2.31,41.61-22.23,67.11-31.77,77C118.45,203.1,98.54,177.6,96.23,136Zm0-16C98.54,78.39,118.46,52.89,128,43c9.55,9.93,29.46,35.43,31.77,77Zm52.18,93.6c11.53-15.27,25.56-41.09,27.38-77.6h39.84A88.19,88.19,0,0,1,148.41,213.6Z"/></g></symbol><symbol id="cx-sello" viewBox="0 0 256 256"><g fill="currentColor"><path d="M225.86,102.82c-3.77-3.94-7.67-8-9.14-11.57-1.36-3.27-1.44-8.69-1.52-13.94-.15-9.76-.31-20.82-8-28.51s-18.75-7.85-28.51-8c-5.25-.08-10.67-.16-13.94-1.52-3.56-1.47-7.63-5.37-11.57-9.14C146.28,23.51,138.44,16,128,16s-18.27,7.51-25.18,14.14c-3.94,3.77-8,7.67-11.57,9.14C88,40.64,82.56,40.72,77.31,40.8c-9.76.15-20.82.31-28.51,8S41,67.55,40.8,77.31c-.08,5.25-.16,10.67-1.52,13.94-1.47,3.56-5.37,7.63-9.14,11.57C23.51,109.72,16,117.56,16,128s7.51,18.27,14.14,25.18c3.77,3.94,7.67,8,9.14,11.57,1.36,3.27,1.44,8.69,1.52,13.94.15,9.76.31,20.82,8,28.51s18.75,7.85,28.51,8c5.25.08,10.67.16,13.94,1.52,3.56,1.47,7.63,5.37,11.57,9.14C109.72,232.49,117.56,240,128,240s18.27-7.51,25.18-14.14c3.94-3.77,8-7.67,11.57-9.14,3.27-1.36,8.69-1.44,13.94-1.52,9.76-.15,20.82-.31,28.51-8s7.85-18.75,8-28.51c.08-5.25.16-10.67,1.52-13.94,1.47-3.56,5.37-7.63,9.14-11.57C232.49,146.28,240,138.44,240,128S232.49,109.73,225.86,102.82Zm-52.2,6.84-56,56a8,8,0,0,1-11.32,0l-24-24a8,8,0,0,1,11.32-11.32L112,148.69l50.34-50.35a8,8,0,0,1,11.32,11.32Z"/></g></symbol><symbol id="cx-doc" viewBox="0 0 256 256"><g fill="currentColor"><path d="M213.66,82.34l-56-56A8,8,0,0,0,152,24H56A16,16,0,0,0,40,40V216a16,16,0,0,0,16,16H200a16,16,0,0,0,16-16V88A8,8,0,0,0,213.66,82.34ZM160,176H96a8,8,0,0,1,0-16h64a8,8,0,0,1,0,16Zm0-32H96a8,8,0,0,1,0-16h64a8,8,0,0,1,0,16Zm-8-56V44l44,44Z"/></g></symbol><symbol id="cx-reloj" viewBox="0 0 256 256"><g fill="currentColor"><path d="M208,96a12,12,0,1,1,12,12A12,12,0,0,1,208,96ZM196,72a12,12,0,1,0-12-12A12,12,0,0,0,196,72Zm28.66,56a8,8,0,0,0-8.63,7.31A88.12,88.12,0,1,1,120.66,40,8,8,0,0,0,119.34,24,104.12,104.12,0,1,0,232,136.66,8,8,0,0,0,224.66,128ZM128,56a72,72,0,1,1-72,72A72.08,72.08,0,0,1,128,56Zm-8,72a8,8,0,0,0,8,8h48a8,8,0,0,0,0-16H136V80a8,8,0,0,0-16,0Zm40-80a12,12,0,1,0-12-12A12,12,0,0,0,160,48Z"/></g></symbol><symbol id="cx-ojo" viewBox="0 0 256 256"><g fill="currentColor"><path d="M247.31,124.76c-.35-.79-8.82-19.58-27.65-38.41C194.57,61.26,162.88,48,128,48S61.43,61.26,36.34,86.35C17.51,105.18,9,124,8.69,124.76a8,8,0,0,0,0,6.5c.35.79,8.82,19.57,27.65,38.4C61.43,194.74,93.12,208,128,208s66.57-13.26,91.66-38.34c18.83-18.83,27.3-37.61,27.65-38.4A8,8,0,0,0,247.31,124.76ZM128,168a40,40,0,1,1,40-40A40,40,0,0,1,128,168Z"/></g></symbol><symbol id="cx-pin" viewBox="0 0 256 256"><g fill="currentColor"><path d="M128,16a88.1,88.1,0,0,0-88,88c0,75.3,80,132.17,83.41,134.55a8,8,0,0,0,9.18,0C136,236.17,216,179.3,216,104A88.1,88.1,0,0,0,128,16Zm0,56a32,32,0,1,1-32,32A32,32,0,0,1,128,72Z"/></g></symbol><symbol id="cx-camion" viewBox="0 0 256 256"><g fill="currentColor"><path d="M255.43,117l-14-35A15.93,15.93,0,0,0,226.58,72H192V64a8,8,0,0,0-8-8H32A16,16,0,0,0,16,72V184a16,16,0,0,0,16,16H49a32,32,0,0,0,62,0h50a32,32,0,0,0,62,0h17a16,16,0,0,0,16-16V120A8.13,8.13,0,0,0,255.43,117ZM80,208a16,16,0,1,1,16-16A16,16,0,0,1,80,208ZM32,136V72H176v64Zm160,72a16,16,0,1,1,16-16A16,16,0,0,1,192,208Zm0-96V88h34.58l9.6,24Z"/></g></symbol><symbol id="cx-mano" viewBox="0 0 256 256"><g fill="currentColor"><path d="M254.3,107.91,228.78,56.85a16,16,0,0,0-21.47-7.15L182.44,62.13,130.05,48.27a8.14,8.14,0,0,0-4.1,0L73.56,62.13,48.69,49.7a16,16,0,0,0-21.47,7.15L1.7,107.9a16,16,0,0,0,7.15,21.47l27,13.51,55.49,39.63a8.06,8.06,0,0,0,2.71,1.25l64,16a8,8,0,0,0,7.6-2.1l40-40,15.08-15.08,26.42-13.21a16,16,0,0,0,7.15-21.46Zm-54.89,33.37L165,113.72a8,8,0,0,0-10.68.61C136.51,132.27,116.66,130,104,122L147.24,80h31.81l27.21,54.41Zm-41.87,41.86L99.42,168.61l-49.2-35.14,28-56L128,64.28l9.8,2.59-45,43.68-.08.09a16,16,0,0,0,2.72,24.81c20.56,13.13,45.37,11,64.91-5L188,152.66Zm-25.72,34.8a8,8,0,0,1-7.75,6.06,8.13,8.13,0,0,1-1.95-.24L80.41,213.33a7.89,7.89,0,0,1-2.71-1.25L51.35,193.26a8,8,0,0,1,9.3-13l25.11,17.94L126,208.24A8,8,0,0,1,131.82,217.94Z"/></g></symbol><symbol id="cx-escudo" viewBox="0 0 256 256"><g fill="currentColor"><path d="M208,40H48A16,16,0,0,0,32,56v56c0,52.72,25.52,84.67,46.93,102.19,23.06,18.86,46,25.26,47,25.53a8,8,0,0,0,4.2,0c1-.27,23.91-6.67,47-25.53C198.48,196.67,224,164.72,224,112V56A16,16,0,0,0,208,40Zm-34.32,69.66-56,56a8,8,0,0,1-11.32,0l-24-24a8,8,0,0,1,11.32-11.32L112,148.69l50.34-50.35a8,8,0,0,1,11.32,11.32Z"/></g></symbol><symbol id="cx-cal" viewBox="0 0 256 256"><g fill="currentColor"><path d="M208,32H184V24a8,8,0,0,0-16,0v8H88V24a8,8,0,0,0-16,0v8H48A16,16,0,0,0,32,48V208a16,16,0,0,0,16,16H208a16,16,0,0,0,16-16V48A16,16,0,0,0,208,32ZM169.66,133.66l-48,48a8,8,0,0,1-11.32,0l-24-24a8,8,0,0,1,11.32-11.32L116,164.69l42.34-42.35a8,8,0,0,1,11.32,11.32ZM48,80V48H72v8a8,8,0,0,0,16,0V48h80v8a8,8,0,0,0,16,0V48h24V80Z"/></g></symbol><symbol id="cx-bajar" viewBox="0 0 256 256"><g fill="currentColor"><path d="M224,144v64a8,8,0,0,1-8,8H40a8,8,0,0,1-8-8V144a8,8,0,0,1,16,0v56H208V144a8,8,0,0,1,16,0Zm-101.66,5.66a8,8,0,0,0,11.32,0l40-40A8,8,0,0,0,168,96H136V32a8,8,0,0,0-16,0V96H88a8,8,0,0,0-5.66,13.66Z"/></g></symbol><symbol id="cx-flecha" viewBox="0 0 256 256"><g fill="currentColor"><path d="M221.66,133.66l-72,72A8,8,0,0,1,136,200V136H40a8,8,0,0,1,0-16h96V56a8,8,0,0,1,13.66-5.66l72,72A8,8,0,0,1,221.66,133.66Z"/></g></symbol><symbol id="cx-ok" viewBox="0 0 256 256"><g fill="currentColor"><path d="M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm45.66,85.66-56,56a8,8,0,0,1-11.32,0l-24-24a8,8,0,0,1,11.32-11.32L112,148.69l50.34-50.35a8,8,0,0,1,11.32,11.32Z"/></g></symbol><symbol id="cx-persona" viewBox="0 0 256 256"><g fill="currentColor"><path d="M230.93,220a8,8,0,0,1-6.93,4H32a8,8,0,0,1-6.92-12c15.23-26.33,38.7-45.21,66.09-54.16a72,72,0,1,1,73.66,0c27.39,8.95,50.86,27.83,66.09,54.16A8,8,0,0,1,230.93,220Z"/></g></symbol><symbol id="cx-empresa" viewBox="0 0 256 256"><g fill="currentColor"><path d="M239.73,208H224V96a16,16,0,0,0-16-16H164a4,4,0,0,0-4,4V208H144V32.41a16.43,16.43,0,0,0-6.16-13,16,16,0,0,0-18.72-.69L39.12,72A16,16,0,0,0,32,85.34V208H16.27A8.18,8.18,0,0,0,8,215.47,8,8,0,0,0,16,224H240a8,8,0,0,0,8-8.53A8.18,8.18,0,0,0,239.73,208ZM76,184a8,8,0,0,1-8.53,8A8.18,8.18,0,0,1,60,183.72V168.27A8.19,8.19,0,0,1,67.47,160,8,8,0,0,1,76,168Zm0-56a8,8,0,0,1-8.53,8A8.19,8.19,0,0,1,60,127.72V112.27A8.19,8.19,0,0,1,67.47,104,8,8,0,0,1,76,112Zm40,56a8,8,0,0,1-8.53,8,8.18,8.18,0,0,1-7.47-8.26V168.27a8.19,8.19,0,0,1,7.47-8.26,8,8,0,0,1,8.53,8Zm0-56a8,8,0,0,1-8.53,8,8.19,8.19,0,0,1-7.47-8.26V112.27a8.19,8.19,0,0,1,7.47-8.26,8,8,0,0,1,8.53,8Z"/></g></symbol><symbol id="cx-tel" viewBox="0 0 256 256"><g fill="currentColor"><path d="M231.88,175.08A56.26,56.26,0,0,1,176,224C96.6,224,32,159.4,32,80A56.26,56.26,0,0,1,80.92,24.12a16,16,0,0,1,16.62,9.52l21.12,47.15,0,.12A16,16,0,0,1,117.39,96c-.18.27-.37.52-.57.77L96,121.45c7.49,15.22,23.41,31,38.83,38.51l24.34-20.71a8.12,8.12,0,0,1,.75-.56,16,16,0,0,1,15.17-1.4l.13.06,47.11,21.11A16,16,0,0,1,231.88,175.08Z"/></g></symbol><symbol id="cx-llave" viewBox="0 0 256 256"><g fill="currentColor"><path d="M232,96a72,72,0,0,1-100.94,66L79,222.22c-.12.14-.26.29-.39.42a32,32,0,0,1-45.26-45.26c.14-.13.28-.27.43-.39L94,124.94a72.07,72.07,0,0,1,83.54-98.78,8,8,0,0,1,3.93,13.19L144,80l5.66,26.35L176,112l40.65-37.52a8,8,0,0,1,13.19,3.93A72.6,72.6,0,0,1,232,96Z"/></g></symbol><symbol id="cx-banco" viewBox="0 0 256 256"><g fill="currentColor"><path d="M248,208a8,8,0,0,1-8,8H16a8,8,0,0,1,0-16H240A8,8,0,0,1,248,208ZM16.3,98.18a8,8,0,0,1,3.51-9l104-64a8,8,0,0,1,8.38,0l104,64A8,8,0,0,1,232,104H208v64h16a8,8,0,0,1,0,16H32a8,8,0,0,1,0-16H48V104H24A8,8,0,0,1,16.3,98.18ZM144,160a8,8,0,0,0,16,0V112a8,8,0,0,0-16,0Zm-48,0a8,8,0,0,0,16,0V112a8,8,0,0,0-16,0Z"/></g></symbol><symbol id="cx-dinero" viewBox="0 0 256 256"><g fill="currentColor"><path d="M168,128a40,40,0,1,1-40-40A40,40,0,0,1,168,128Zm80-64V192a8,8,0,0,1-8,8H16a8,8,0,0,1-8-8V64a8,8,0,0,1,8-8H240A8,8,0,0,1,248,64Zm-16,46.35A56.78,56.78,0,0,1,193.65,72H62.35A56.78,56.78,0,0,1,24,110.35v35.3A56.78,56.78,0,0,1,62.35,184h131.3A56.78,56.78,0,0,1,232,145.65Z"/></g></symbol><symbol id="cx-liga" viewBox="0 0 256 256"><g fill="currentColor"><path d="M208,32H48A16,16,0,0,0,32,48V208a16,16,0,0,0,16,16H208a16,16,0,0,0,16-16V48A16,16,0,0,0,208,32ZM144.56,173.66l-21.45,21.45a44,44,0,0,1-62.22-62.22l21.45-21.46a8,8,0,0,1,11.32,11.31L72.2,144.2a28,28,0,0,0,39.6,39.6l21.45-21.46a8,8,0,0,1,11.31,11.32Zm-34.9-16a8,8,0,0,1-11.32-11.32l48-48a8,8,0,0,1,11.32,11.32Zm85.45-34.55-21.45,21.45a8,8,0,0,1-11.32-11.31L183.8,111.8a28,28,0,0,0-39.6-39.6L122.74,93.66a8,8,0,0,1-11.31-11.32l21.46-21.45a44,44,0,0,1,62.22,62.22Z"/></g></symbol><symbol id="cx-copiar" viewBox="0 0 256 256"><g fill="currentColor"><path d="M216,32H88a8,8,0,0,0-8,8V80H40a8,8,0,0,0-8,8V216a8,8,0,0,0,8,8H168a8,8,0,0,0,8-8V176h40a8,8,0,0,0,8-8V40A8,8,0,0,0,216,32Zm-8,128H176V88a8,8,0,0,0-8-8H96V48H208Z"/></g></symbol><symbol id="cx-compartir" viewBox="0 0 256 256"><g fill="currentColor"><path d="M212,200a36,36,0,1,1-69.85-12.25l-53-34.05a36,36,0,1,1,0-51.4l53-34a36.09,36.09,0,1,1,8.67,13.45l-53,34.05a36,36,0,0,1,0,24.5l53,34.05A36,36,0,0,1,212,200Z"/></g></symbol><symbol id="cx-mas" viewBox="0 0 256 256"><g fill="currentColor"><path d="M208,32H48A16,16,0,0,0,32,48V208a16,16,0,0,0,16,16H208a16,16,0,0,0,16-16V48A16,16,0,0,0,208,32ZM184,136H136v48a8,8,0,0,1-16,0V136H72a8,8,0,0,1,0-16h48V72a8,8,0,0,1,16,0v48h48a8,8,0,0,1,0,16Z"/></g></symbol><symbol id="cx-borrar" viewBox="0 0 256 256"><g fill="currentColor"><path d="M216,48H176V40a24,24,0,0,0-24-24H104A24,24,0,0,0,80,40v8H40a8,8,0,0,0,0,16h8V208a16,16,0,0,0,16,16H192a16,16,0,0,0,16-16V64h8a8,8,0,0,0,0-16ZM112,168a8,8,0,0,1-16,0V104a8,8,0,0,1,16,0Zm48,0a8,8,0,0,1-16,0V104a8,8,0,0,1,16,0Zm0-120H96V40a8,8,0,0,1,8-8h48a8,8,0,0,1,8,8Z"/></g></symbol><symbol id="cx-editar" viewBox="0 0 256 256"><g fill="currentColor"><path d="M227.31,73.37,182.63,28.68a16,16,0,0,0-22.63,0L36.69,152A15.86,15.86,0,0,0,32,163.31V208a16,16,0,0,0,16,16H92.69A15.86,15.86,0,0,0,104,219.31L227.31,96a16,16,0,0,0,0-22.63ZM192,108.68,147.31,64l24-24L216,84.68Z"/></g></symbol><symbol id="cx-x" viewBox="0 0 256 256"><g fill="currentColor"><path d="M208,32H48A16,16,0,0,0,32,48V208a16,16,0,0,0,16,16H208a16,16,0,0,0,16-16V48A16,16,0,0,0,208,32ZM181.66,170.34a8,8,0,0,1-11.32,11.32L128,139.31,85.66,181.66a8,8,0,0,1-11.32-11.32L116.69,128,74.34,85.66A8,8,0,0,1,85.66,74.34L128,116.69l42.34-42.35a8,8,0,0,1,11.32,11.32L139.31,128Z"/></g></symbol><symbol id="cx-abajo" viewBox="0 0 256 256"><g fill="currentColor"><path d="M213.66,101.66l-80,80a8,8,0,0,1-11.32,0l-80-80A8,8,0,0,1,48,88H208a8,8,0,0,1,5.66,13.66Z"/></g></symbol><symbol id="cx-recibo" viewBox="0 0 256 256"><g fill="currentColor"><path d="M216,40H40A16,16,0,0,0,24,56V208a8,8,0,0,0,11.58,7.15L64,200.94l28.42,14.21a8,8,0,0,0,7.16,0L128,200.94l28.42,14.21a8,8,0,0,0,7.16,0L192,200.94l28.42,14.21A8,8,0,0,0,232,208V56A16,16,0,0,0,216,40ZM176,144H80a8,8,0,0,1,0-16h96a8,8,0,0,1,0,16Zm0-32H80a8,8,0,0,1,0-16h96a8,8,0,0,1,0,16Z"/></g></symbol><symbol id="cx-etiqueta" viewBox="0 0 256 256"><g fill="currentColor"><path d="M243.31,136,144,36.69A15.86,15.86,0,0,0,132.69,32H40a8,8,0,0,0-8,8v92.69A15.86,15.86,0,0,0,36.69,144L136,243.31a16,16,0,0,0,22.63,0l84.68-84.68a16,16,0,0,0,0-22.63ZM84,96A12,12,0,1,1,96,84,12,12,0,0,1,84,96Z"/></g></symbol><symbol id="cx-gauge" viewBox="0 0 256 256"><g fill="currentColor"><path d="M240,152v24a16,16,0,0,1-16,16H115.93a4,4,0,0,1-3.24-6.35L174.27,101a8.21,8.21,0,0,0-1.37-11.3,8,8,0,0,0-11.37,1.61l-72,99.06A4,4,0,0,1,86.25,192H32a16,16,0,0,1-16-16V153.13c0-1.79,0-3.57.13-5.33a4,4,0,0,1,4-3.8H48a8,8,0,0,0,8-8.53A8.17,8.17,0,0,0,47.73,128H23.92a4,4,0,0,1-3.87-5c12-43.84,49.66-77.13,95.52-82.28a4,4,0,0,1,4.43,4V72a8,8,0,0,0,8.53,8A8.17,8.17,0,0,0,136,71.73V44.67a4,4,0,0,1,4.43-4A112.18,112.18,0,0,1,236.23,123a4,4,0,0,1-3.88,5H208.27a8.17,8.17,0,0,0-8.25,7.47,8,8,0,0,0,8,8.53h27.92a4,4,0,0,1,4,3.86C240,149.23,240,150.61,240,152Z"/></g></symbol><symbol id="cx-aviso" viewBox="0 0 256 256"><g fill="currentColor"><path d="M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm-8,56a8,8,0,0,1,16,0v56a8,8,0,0,1-16,0Zm8,104a12,12,0,1,1,12-12A12,12,0,0,1,128,184Z"/></g></symbol><symbol id="cx-abrir" viewBox="0 0 256 256"><g fill="currentColor"><path d="M192,136v72a16,16,0,0,1-16,16H48a16,16,0,0,1-16-16V80A16,16,0,0,1,48,64h72a8,8,0,0,1,0,16H48V208H176V136a8,8,0,0,1,16,0Zm32-96a8,8,0,0,0-8-8H152a8,8,0,0,0-5.66,13.66L172.69,72l-42.35,42.34a8,8,0,0,0,11.32,11.32L184,83.31l26.34,26.35A8,8,0,0,0,224,104Z"/></g></symbol><symbol id="cx-enviar" viewBox="0 0 256 256"><g fill="currentColor"><path d="M231.4,44.34s0,.1,0,.15l-58.2,191.94a15.88,15.88,0,0,1-14,11.51q-.69.06-1.38.06a15.86,15.86,0,0,1-14.42-9.15L107,164.15a4,4,0,0,1,.77-4.58l57.92-57.92a8,8,0,0,0-11.31-11.31L96.43,148.26a4,4,0,0,1-4.58.77L17.08,112.64a16,16,0,0,1,2.49-29.8l191.94-58.2.15,0A16,16,0,0,1,231.4,44.34Z"/></g></symbol><symbol id="cx-fotos" viewBox="0 0 256 256"><g fill="currentColor"><path d="M216,40H72A16,16,0,0,0,56,56V72H40A16,16,0,0,0,24,88V200a16,16,0,0,0,16,16H184a16,16,0,0,0,16-16V184h16a16,16,0,0,0,16-16V56A16,16,0,0,0,216,40ZM172,72a12,12,0,1,1-12,12A12,12,0,0,1,172,72Zm12,128H40V88H56v80a16,16,0,0,0,16,16H184Zm32-32H72V120.69l30.34-30.35a8,8,0,0,1,11.32,0L163.31,140,189,114.34a8,8,0,0,1,11.31,0L216,130.07V168Z"/></g></symbol><symbol id="cx-lista" viewBox="0 0 256 256"><g fill="currentColor"><path d="M208,32H48A16,16,0,0,0,32,48V208a16,16,0,0,0,16,16H208a16,16,0,0,0,16-16V48A16,16,0,0,0,208,32ZM117.66,149.66l-32,32a8,8,0,0,1-11.32,0l-16-16a8,8,0,0,1,11.32-11.32L80,164.69l26.34-26.35a8,8,0,0,1,11.32,11.32Zm0-64-32,32a8,8,0,0,1-11.32,0l-16-16A8,8,0,0,1,69.66,90.34L80,100.69l26.34-26.35a8,8,0,0,1,11.32,11.32ZM192,168H144a8,8,0,0,1,0-16h48a8,8,0,0,1,0,16Zm0-64H144a8,8,0,0,1,0-16h48a8,8,0,0,1,0,16Z"/></g></symbol><symbol id="cx-imprimir" viewBox="0 0 256 256"><g fill="currentColor"><path d="M240,96v80a8,8,0,0,1-8,8H200v32a8,8,0,0,1-8,8H64a8,8,0,0,1-8-8V184H24a8,8,0,0,1-8-8V96c0-13.23,11.36-24,25.33-24H56V40a8,8,0,0,1,8-8H192a8,8,0,0,1,8,8V72h14.67C228.64,72,240,82.77,240,96ZM72,72H184V48H72Zm112,88H72v48H184Zm16-44a12,12,0,1,0-12,12A12,12,0,0,0,200,116Z"/></g></symbol><symbol id="cx-id" viewBox="0 0 256 256"><g fill="currentColor"><path d="M112,120a16,16,0,1,1-16-16A16,16,0,0,1,112,120ZM232,56V200a16,16,0,0,1-16,16H40a16,16,0,0,1-16-16V56A16,16,0,0,1,40,40H216A16,16,0,0,1,232,56ZM135.75,166a39.76,39.76,0,0,0-17.19-23.34,32,32,0,1,0-45.12,0A39.84,39.84,0,0,0,56.25,166a8,8,0,0,0,15.5,4c2.64-10.25,13.06-18,24.25-18s21.62,7.73,24.25,18a8,8,0,1,0,15.5-4ZM200,144a8,8,0,0,0-8-8H152a8,8,0,0,0,0,16h40A8,8,0,0,0,200,144Zm0-32a8,8,0,0,0-8-8H152a8,8,0,0,0,0,16h40A8,8,0,0,0,200,112Z"/></g></symbol><symbol id="cx-grua" viewBox="0 1.6 24 20.8"><path fill="currentColor" stroke="none" fill-rule="evenodd" d="M1.55 18.55L1.73 18.66L1.86 18.7L2.76 18.7L2.89 18.28L3.03 17.99L3.33 17.58L1.4 17.58L1.4 18.23L1.47 18.43ZM16.03 18.7L15.84 18.37L15.76 18.09L15.74 17.58L7.09 17.58L7.38 17.99L7.53 18.28L7.66 18.7ZM0.57 15.92L0.52 16.05L0.5 16.19L0.52 16.87L0.57 17L0.66 17.11L0.77 17.2L0.97 17.26L3.66 17.27L3.95 17.07L4.25 16.92L4.56 16.82L4.88 16.75L5.21 16.73L5.54 16.75L5.86 16.82L6.17 16.92L6.46 17.07L6.76 17.27L15.74 17.27L15.74 15.65L7.12 15.65L6.91 15.87L6.62 16.04L6.42 16.11L6.1 16.15L3.22 16.13L2.94 16.06L2.75 15.96L2.51 15.78L2.4 15.65L0.97 15.66L0.77 15.73L0.66 15.81ZM16.19 10.59L16.09 10.83L16.06 11.08L16.06 17.9L16.07 18.02L16.13 18.27L16.26 18.5L16.44 18.68L16.67 18.81L16.92 18.87L17.07 18.88L17.13 18.59L17.23 18.28L17.38 17.99L17.56 17.71L17.78 17.47L18.03 17.25L18.3 17.07L18.59 16.92L18.9 16.82L19.23 16.75L19.55 16.73L19.88 16.75L20.2 16.82L20.52 16.92L20.81 17.07L21.08 17.25L21.33 17.47L21.55 17.71L21.73 17.99L21.87 18.28L21.98 18.59L22.04 18.88L22.64 18.87L22.89 18.81L23.11 18.68L23.3 18.5L23.37 18.39L23.47 18.15L23.5 17.9L23.5 13.77L23.47 13.52L23.43 13.4L23.38 13.29L23.23 13.09L20.67 10.4L20.46 10.23L20.34 10.17L20.08 10.1L19.95 10.09L16.92 10.1L16.67 10.17L16.55 10.23L16.35 10.38ZM17.71 11.35L17.82 11.32L20.16 11.32L20.31 11.37L22.21 13.51L22.27 13.67L22.23 13.83L22.14 13.93L22.01 13.96L17.82 13.96L17.68 13.93L17.58 13.83L17.55 13.69L17.55 11.59L17.58 11.46ZM15.19 5.73L15.47 5.81L15.47 6.42L15.26 6.43L15.15 6.48L15.05 6.61L15.03 6.73L15.03 7.13L15.07 7.25L15.15 7.34L15.22 7.38L15.45 7.4L15.45 7.62L15.42 7.72L15.44 7.86L15.42 7.95L15.35 8.04L15.27 8.08L15.16 8.08L15.08 8.05L15.01 7.99L14.98 7.91L14.98 7.66L14.93 7.59L14.85 7.55L14.79 7.55L14.71 7.59L14.67 7.64L14.64 7.77L14.65 7.99L14.74 8.19L14.93 8.36L15.14 8.42L15.27 8.42L15.43 8.38L15.56 8.31L15.65 8.22L15.73 8.08L15.77 7.94L15.77 7.4L15.92 7.4L16.04 7.36L16.13 7.28L16.18 7.17L16.19 6.73L16.15 6.58L16.07 6.48L16 6.44L15.75 6.42L15.75 5.77L15.92 5.68L16.08 5.49L16.15 5.33L16.16 5.08L16.08 4.84L14.91 3.17L14.78 2.91L14.56 2.71L14.27 2.61L13.98 2.63L7.48 4.43L7.29 4.51L6.83 4.9L6.72 5.03L6.56 5.31L6.51 5.47L6.47 5.63L6.47 5.95L6.51 6.12L6.62 6.4L5.35 11.66L6.25 11.67L6.62 11.77L6.88 11.92L7.04 12.06L7.22 12.3L7.33 12.53L8.5 6.77L8.71 6.55L8.88 6.27L8.96 5.95L8.97 5.76L13.95 4.24L15.06 5.62ZM15.87 5.07L15.88 5.21L15.83 5.34L15.74 5.45L15.61 5.51L15.47 5.52L15.34 5.47L15.23 5.38L15.17 5.26L15.16 5.12L15.21 4.98L15.3 4.88L15.43 4.82L15.57 4.81L15.7 4.85L15.8 4.94ZM8.26 5.57L8.3 5.79L8.26 6.01L8.13 6.2L7.94 6.33L7.72 6.37L7.5 6.33L7.31 6.2L7.18 6.01L7.14 5.79L7.18 5.57L7.31 5.38L7.5 5.25L7.72 5.21L7.94 5.25L8.13 5.38ZM6.89 12.36L6.8 12.27L6.6 12.11L6.36 12.01L6.1 11.98L3.41 11.98L3.29 11.99L3.04 12.05L2.81 12.18L2.63 12.36L2.5 12.59L2.44 12.84L2.43 12.96L2.44 14.98L2.5 15.22L2.63 15.45L2.81 15.63L3.04 15.76L3.29 15.82L3.41 15.83L6.1 15.83L6.36 15.8L6.6 15.7L6.7 15.63L6.8 15.54L6.96 15.34L7.06 15.1L7.09 14.85L7.08 12.84L7.02 12.59ZM7.2 18.42L7.07 18.16L6.91 17.93L6.73 17.72L6.52 17.53L6.28 17.38L6.03 17.25L5.76 17.16L5.49 17.11L5.21 17.09L4.93 17.11L4.65 17.16L4.38 17.25L4.13 17.38L3.9 17.53L3.69 17.72L3.5 17.93L3.34 18.16L3.22 18.42L3.13 18.68L3.07 18.96L3.06 19.24L3.07 19.52L3.13 19.8L3.22 20.06L3.34 20.32L3.5 20.55L3.69 20.76L3.9 20.95L4.13 21.1L4.38 21.23L4.65 21.32L4.93 21.37L5.21 21.39L5.49 21.37L5.76 21.32L6.03 21.23L6.28 21.1L6.52 20.95L6.73 20.76L6.91 20.55L7.07 20.32L7.2 20.06L7.29 19.8L7.34 19.52L7.36 19.24L7.34 18.96L7.29 18.68ZM6.23 18.45L6.4 18.75L6.49 19.07L6.5 19.24L6.45 19.57L6.4 19.73L6.23 20.03L6.12 20.15L5.85 20.36L5.54 20.49L5.38 20.52L5.21 20.53L4.87 20.49L4.71 20.43L4.42 20.27L4.29 20.15L4.09 19.89L3.96 19.57L3.93 19.41L3.92 19.24L3.96 18.91L4.01 18.75L4.18 18.45L4.42 18.22L4.56 18.12L4.87 17.99L5.04 17.96L5.21 17.95L5.54 17.99L5.7 18.05L5.99 18.22ZM21.54 18.42L21.42 18.16L21.26 17.93L21.08 17.72L20.86 17.53L20.63 17.38L20.38 17.25L20.11 17.16L19.84 17.11L19.55 17.09L19.27 17.11L19 17.16L18.73 17.25L18.48 17.38L18.24 17.53L18.03 17.72L17.85 17.93L17.69 18.16L17.57 18.42L17.48 18.68L17.42 18.96L17.4 19.24L17.42 19.52L17.48 19.8L17.57 20.06L17.69 20.32L17.85 20.55L18.03 20.76L18.24 20.95L18.48 21.1L18.73 21.23L19 21.32L19.27 21.37L19.55 21.39L19.84 21.37L20.11 21.32L20.38 21.23L20.63 21.1L20.86 20.95L21.08 20.76L21.26 20.55L21.42 20.32L21.54 20.06L21.63 19.8L21.69 19.52L21.71 19.24L21.69 18.96L21.63 18.68ZM20.67 18.6L20.8 18.91L20.83 19.07L20.85 19.24L20.8 19.57L20.75 19.73L20.58 20.03L20.34 20.27L20.2 20.36L19.89 20.49L19.72 20.52L19.55 20.53L19.22 20.49L19.06 20.43L18.77 20.27L18.53 20.03L18.44 19.89L18.31 19.57L18.27 19.41L18.26 19.24L18.31 18.91L18.36 18.75L18.53 18.45L18.64 18.33L18.91 18.12L19.22 17.99L19.39 17.96L19.55 17.95L19.89 17.99L20.05 18.05L20.34 18.22L20.58 18.45ZM5.84 19.61L5.93 19.34L5.91 19.05L5.79 18.8L5.57 18.61L5.3 18.52L5.02 18.53L4.76 18.66L4.57 18.87L4.48 19.15L4.5 19.43L4.63 19.69L4.84 19.87L5.11 19.97L5.4 19.95L5.65 19.82ZM20.19 19.61L20.28 19.34L20.26 19.05L20.14 18.8L19.92 18.61L19.65 18.52L19.37 18.53L19.11 18.66L18.92 18.87L18.83 19.15L18.85 19.43L18.97 19.69L19.19 19.87L19.46 19.97L19.74 19.95L20 19.82Z"/></symbol>';
  const IVA = 0.16, APARTADO_PCT = 0.02, APARTADO_MIN = 30000;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = (n) => { n = Number(n); return Number.isFinite(n) ? n : 0; };
  const r2 = (n) => Math.round(num(n) * 100) / 100;
  const mxn = (n, dec) => new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", minimumFractionDigits: dec ? 2 : 0, maximumFractionDigits: dec ? 2 : 0 }).format(num(n));
  const miles = (n) => new Intl.NumberFormat("es-MX").format(num(n));
  const ic = (id, cls) => `<svg class="${cls || "cx-ic"}" aria-hidden="true"><use href="#cx-${id}"/></svg>`;
  const LETRA = ["A", "B", "C"];
  const fechaLarga = (f) => { if (!f) return ""; const d = new Date(String(f).slice(0, 10) + "T12:00:00");
    return d.toLocaleDateString("es-MX", { day: "numeric", month: "long", year: "numeric" }); };
  const fechaCorta = (f) => { if (!f) return ""; const d = new Date(String(f).slice(0, 10) + "T12:00:00");
    return d.toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric" }).replace(".", ""); };
  const hoyISO = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };

  function totales(o) {
    const extras = (o.extras || []).filter((x) => x && String(x.concepto || "").trim());
    const cobrados = extras.filter((x) => !x.incluido && num(x.monto) > 0);
    const subtotal = r2(num(o.precio) + cobrados.reduce((a, x) => a + num(x.monto), 0));
    const iva = r2(subtotal * IVA);
    return { extras, subtotal, iva, total: r2(subtotal + iva), apartado: Math.max(Math.round(num(o.precio) * APARTADO_PCT), APARTADO_MIN) };
  }
  function datosClave(o) {
    const d = [];
    if (o.tipo) d.push(["Tipo", o.tipo]);
    if (o.anio) d.push(["Año", String(o.anio)]);
    if (num(o.capacidad)) d.push(["Capacidad", miles(o.capacidad) + " t"]);
    if (num(o.horometro)) d.push(["Horómetro", miles(o.horometro) + " h"]);
    if (o.ubicacion) d.push(["Está en", o.ubicacion]);
    return d;
  }
  function ficha(o) {
    const vistos = new Set(), f = [];
    datosClave(o).forEach(([k, v]) => { vistos.add(k.toLowerCase()); f.push([k, v]); });
    if (o.marca) f.unshift(["Marca", o.marca]);
    if (o.modelo) f.splice(o.marca ? 1 : 0, 0, ["Modelo", o.modelo]);
    (o.ficha || []).forEach((x) => { const k = String(x[0] || "").trim(), v = String(x[1] ?? "").trim();
      if (!k || !v || /^(capacidad m[aá]xima|hor[oó]metro|a[nñ]o)$/i.test(k)) return; f.push([k, v]); });
    if (o.folio_unidad) f.push(["Folio GrúaXpert", o.folio_unidad]);
    return f.slice(0, 11);
  }
  // Foto completa: el marco oscuro toma lo que sobre; la grúa nunca se recorta.
  const foto = (src, cls, alt) => src
    ? `<div class="cx-foto ${cls || ""}"><img src="${esc(src)}" alt="${esc(alt || "")}" loading="eager" decoding="async" onerror="this.parentNode.classList.add('cx-roto')"></div>`
    : `<div class="cx-foto cx-sinfoto ${cls || ""}">${ic("grua", "cx-ic-grande")}<span>Fotos en camino</span></div>`;

  const CONTACTO = { wa: "56 5900 2924", waUrl: "525659002924", correo: "ventas@gruaxpert.com.mx", web: "gruaxpert.com.mx" };
  function pie(c, n, de) {
    return `<footer class="cx-pie"><img class="cx-pie-logo" src="/cotizacion/logo-blanco.svg" alt="GrúaXpert">
      <span>${ic("wa")}${CONTACTO.wa}</span><span>${ic("correo")}${CONTACTO.correo}</span><span>${ic("web")}${CONTACTO.web}</span>
      <b>${esc(c.folio || "Borrador")} · ${n}/${de}</b></footer>`;
  }
  function cabeza(c, titulo) {
    return `<header class="cx-cab"><img class="cx-cab-logo" src="/cotizacion/logo.svg" alt="GrúaXpert">
      <div class="cx-cab-r"><b>${esc(titulo)}</b><span>Cotización ${esc(c.folio || "en borrador")}${c.version > 1 ? " · versión " + c.version : ""}</span></div></header>`;
  }
  function cliente(c) {
    const k = c.cliente || {}, sub = [k.empresa, k.ciudad].filter(Boolean).join(" · ");
    return `<div class="cx-para"><small>Preparada para</small><h2>${esc(k.nombre || "Cliente")}</h2>
      ${sub ? `<p>${esc(sub)}</p>` : ""}${k.atencion || k.rfc ? `<p class="cx-para-s">${k.atencion ? "Atención: " + esc(k.atencion) : ""}${k.atencion && k.rfc ? " · " : ""}${k.rfc ? "RFC " + esc(k.rfc) : ""}</p>` : ""}</div>`;
  }
  function chips(o, max) {
    return `<div class="cx-chips">${datosClave(o).slice(0, max || 5).map(([k, v]) => `<span><small>${esc(k)}</small><b>${esc(v)}</b></span>`).join("")}</div>`;
  }

  // ---- Hoja 1: portada con la grúa (o las opciones) ------------------------
  function portada(c, n, de) {
    const ops = c.opciones || [], uno = ops.length === 1, o = ops[0] || {}, t = totales(o);
    const meta = [["Folio", c.folio || "Borrador"], ["Fecha", fechaCorta(c.creada || hoyISO())], ["Vigente hasta", fechaCorta(c.vence)], ["Te atiende", c.firma || "GrúaXpert"]];
    const cuerpo = uno ? `
      <div class="cx-vitrina">${foto((o.fotos || [])[0], "cx-foto-heroe", o.titulo)}
        <div class="cx-vit-t"><small>${esc(o.tipo || "Grúa industrial")}</small><h3>${esc(o.titulo)}</h3>${chips(o, 4)}</div></div>
      <div class="cx-precio">
        <div class="cx-precio-a"><small>Precio de la grúa</small><b>${mxn(o.precio)}</b><span>más IVA · pesos mexicanos</span></div>
        <div class="cx-precio-b"><small>Total con IVA${t.extras.some((x) => !x.incluido && num(x.monto) > 0) ? " y conceptos adicionales" : ""}</small><b>${mxn(t.total)}</b><span>El desglose completo está en la hoja 2.</span></div>
      </div>`
      : `<div class="cx-opciones-t"><h3>${ops.length} opciones para tu operación</h3><p>Compara y elige la que mejor te funcione. El detalle de cada una sigue en las siguientes hojas.</p></div>
      <div class="cx-opciones cx-n${ops.length}">${ops.map((x, i) => { const tt = totales(x);
        return `<article class="cx-op">${foto((x.fotos || [])[0], "cx-foto-op", x.titulo)}
          <div class="cx-op-c"><span class="cx-letra">Opción ${LETRA[i]}</span><h4>${esc(x.titulo)}</h4>
          <ul>${datosClave(x).slice(0, 4).map(([k, v]) => `<li><small>${esc(k)}</small><b>${esc(v)}</b></li>`).join("")}</ul>
          <div class="cx-op-p"><small>Precio más IVA</small><b>${mxn(x.precio)}</b><span>Total con IVA ${mxn(tt.total)}</span></div></div></article>`; }).join("")}</div>`;
    return `<section class="cx-hoja cx-h1">
      <div class="cx-banda"><img class="cx-banda-logo" src="/cotizacion/logo-blanco.svg" alt="GrúaXpert">
        <div class="cx-banda-t"><h1>Cotización</h1><p>${uno ? "Grúa industrial seminueva, revisada en sitio" : "Grúas industriales seminuevas, revisadas en sitio"}</p></div></div>
      <div class="cx-meta">${meta.map(([k, v]) => `<div><small>${k}</small><b>${esc(v)}</b></div>`).join("")}</div>
      <div class="cx-cuerpo">${cliente(c)}${cuerpo}</div>${pie(c, n, de)}</section>`;
  }

  // ---- Hoja de detalle: fotos, ficha y desglose de una opción ---------------
  function detalle(c, i, n, de) {
    const o = c.opciones[i], t = totales(o), fs = (o.fotos || []).slice(0, 4), multi = c.opciones.length > 1;
    const filas = [[`${esc(o.titulo)}<small>Grúa${o.folio_unidad ? " · folio " + esc(o.folio_unidad) : ""}</small>`, mxn(o.precio, true)]]
      .concat(t.extras.map((x) => [`${esc(x.concepto)}${x.nota ? `<small>${esc(x.nota)}</small>` : ""}`, x.incluido || !num(x.monto) ? `<em>Incluido</em>` : mxn(x.monto, true)]));
    return `<section class="cx-hoja cx-hd">${cabeza(c, multi ? "Opción " + LETRA[i] : "Detalle de la grúa")}
      <div class="cx-cuerpo">
        <div class="cx-det-t"><small>${esc(o.tipo || "Grúa industrial")}${o.ubicacion ? " · está en " + esc(o.ubicacion) : ""}</small><h2>${esc(o.titulo)}</h2></div>
        <div class="cx-galeria cx-g${Math.max(fs.length, 1)}">${fs.length ? fs.map((f, k) => foto(f, k ? "cx-foto-min" : "cx-foto-gal", o.titulo)).join("") : foto("", "cx-foto-gal")}</div>
        <div class="cx-det-g">
          <div class="cx-ficha"><h3>Ficha técnica</h3><dl>${ficha(o).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
            ${o.nota ? `<p class="cx-nota">${esc(o.nota)}</p>` : ""}</div>
          <div class="cx-desg"><h3>Desglose</h3>
            <div class="cx-filas">${filas.map(([a, b]) => `<div class="cx-fila"><span>${a}</span><b>${b}</b></div>`).join("")}</div>
            <div class="cx-sumas"><div><span>Subtotal</span><b>${mxn(t.subtotal, true)}</b></div><div><span>IVA 16 %</span><b>${mxn(t.iva, true)}</b></div></div>
            <div class="cx-total"><span>Total</span><b>${mxn(t.total, true)}</b></div>
            <p class="cx-desg-n">Precios en pesos mexicanos. Factura a tu nombre.</p></div></div>
      </div>${pie(c, n, de)}</section>`;
  }

  // ---- Última hoja: qué incluye, cómo se cierra, condiciones y aceptación ----
  // Lo que incluye: el equipo elige qué va (condiciones.incluye); por omisión, todo menos la capacitación.
  const INCLUYE_BASE = ["revision", "papeles", "garantia", "ves", "marin"];
  const INCLUYE_TODO = (c) => {
    const ps = (c.opciones || []).map((o) => num(o.puntos)).filter(Boolean), p = ps.length && ps.every((x) => x === ps[0]) ? ps[0] : 0;
    return { revision: ["sello", "Revisada en sitio", p ? `${p} puntos revisados por nuestro equipo, con reporte por escrito.` : "Nuestro equipo la revisa punto por punto, con reporte por escrito."],
      papeles: ["doc", "Papeles en regla", "Factura de origen, número de serie verificado y sin gravámenes."],
      garantia: ["escudo", "30 días de garantía", "En motor, transmisión e hidráulico principal."],
      ves: ["ojo", "La ves trabajando", "En persona o por videollamada, antes de decidir."],
      capacitacion: ["llave", "Capacitación a tu operador", "En la operación de la grúa, al momento de la entrega."],
      marin: ["pin", "Respaldo de Marín Grúas", "Aliados comerciales con presencia en más de 200 municipios."] };
  };
  const INCLUYE = (c) => { const t = INCLUYE_TODO(c), ks = Array.isArray((c.condiciones || {}).incluye) ? c.condiciones.incluye : INCLUYE_BASE;
    return Object.keys(t).filter((k) => ks.includes(k)).map((k) => t[k]); };
  function cierre(c, n, de) {
    const k = c.condiciones || {}, o = c.opciones[c.elegida != null && c.opciones[c.elegida] ? c.elegida : 0] || {}, t = totales(o), multi = c.opciones.length > 1;
    const pasos = [["La ves", "En persona o por videollamada. Te la mostramos trabajando y resolvemos tus dudas con quien la conoce."]];
    if (k.apartado !== false) pasos.push(["La apartas (opcional)", `Con un depósito de seriedad de ${multi ? "2 % del precio" : mxn(t.apartado)} (mínimo ${mxn(APARTADO_MIN)}), nadie más la compra mientras decides. Se te devuelve completo al entregarse la grúa.`]);
    pasos.push(["Pagas y firmamos", "Pagas el total más IVA por transferencia, firmamos la compraventa y emitimos tu factura, de preferencia el mismo día."]);
    pasos.push(["La recibes", k.entrega || (o.ubicacion ? `Entrega en ${o.ubicacion}. Si la necesitas en otro lugar, cotizamos el traslado.` : "Entrega en su ubicación actual. Si la necesitas en otro lugar, cotizamos el traslado.")]);
    const cond = [
      `Precios en pesos mexicanos, más IVA. ${multi ? "Cada opción" : "El precio"} se sostiene hasta el ${fechaLarga(c.vence)}.`,
      "La grúa queda asegurada para ti sólo con el depósito de seriedad; mientras tanto puede venderse a otro cliente.",
      "Todos los pagos son por transferencia a cuentas a nombre de Marin Crane Xperts S.A. de C.V. Los datos bancarios se entregan por escrito al firmar. Nadie está autorizado a recibir efectivo.",
      k.traslado || "El traslado no está incluido, salvo que aparezca en el desglose. Lo cotizamos según el destino.",
      "La garantía cubre 30 días motor, transmisión e hidráulico principal; no cubre desgaste normal ni mal uso.",
      "Equipo seminuevo: se entrega en las condiciones documentadas en su expediente y en el reporte de revisión.",
    ];
    return `<section class="cx-hoja cx-hc">${cabeza(c, "Cómo se cierra la compra")}
      <div class="cx-cuerpo">
        <h3 class="cx-h3">Lo que incluye tu compra</h3>
        <div class="cx-incluye cx-i${INCLUYE(c).length}">${INCLUYE(c).map(([i, a, b]) => `<div><span class="cx-tile">${ic(i)}</span><b>${a}</b><p>${b}</p></div>`).join("")}</div>
        <h3 class="cx-h3">Del sí a la entrega</h3>
        <ol class="cx-pasos cx-p${pasos.length}">${pasos.map(([a, b], j) => `<li><span class="cx-num">${j + 1}</span><b>${a}</b><p>${esc(b)}</p></li>`).join("")}</ol>
        <div class="cx-cond-g"><div class="cx-cond"><h3>Condiciones</h3><ul>${cond.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
            ${k.notas ? `<div class="cx-notas"><b>Notas</b><p>${esc(k.notas)}</p></div>` : ""}</div>
          <div class="cx-firma"><h3>Aceptación</h3><p>Si estás de acuerdo, firma y envíanos esta hoja por WhatsApp o correo, o elige tu opción en la liga de tu cotización.</p>
            <div class="cx-linea"><span></span><small>Nombre y firma del cliente</small></div><div class="cx-linea"><span></span><small>Fecha</small></div>
            <div class="cx-atiende"><small>Te atiende</small><b>${esc(c.firma || "Equipo GrúaXpert")}</b><span>GrúaXpert · Marin Crane Xperts S.A. de C.V. · RFC MCX250604CV3</span>
              <span class="cx-aliados">Aliados comerciales de <img src="/assets/img/marin-480.webp" alt="Marín Grúas"></span></div></div></div>
      </div>${pie(c, n, de)}</section>`;
  }

  function hojas(c) {
    c = Object.assign({ opciones: [], cliente: {}, condiciones: {} }, c);
    const ops = c.opciones || [], de = 1 + ops.length + 1;
    let h = portada(c, 1, de);
    ops.forEach((o, i) => { h += detalle(c, i, 2 + i, de); });
    return `<div class="cx-doc">${h + cierre(c, de, de)}</div>`;
  }
  function montarSprite() {
    if (document.getElementById("cx-sprite")) return;
    const d = document.createElement("div"); d.id = "cx-sprite"; d.hidden = true;
    d.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg">${SPRITE}</svg>`; document.body.prepend(d);
  }
  // Nombre de pila sin título (Ing., Lic., Arq., Sr., C.P....).
  const pila = (t) => String(t || "").trim().split(/\s+/).filter((w) => !/^(ing|lic|arq|sr|sra|srta|c\.?p|dr|dra|mtro|mtra|don|doña)\.?$/i.test(w))[0] || "";
  // Mensaje listo para WhatsApp (negritas con un asterisco).
  function mensajeWA(c, liga) {
    const k = c.cliente || {}, ops = c.opciones || [], nom = pila(k.atencion || k.nombre);
    const lineas = ops.length === 1
      ? [`*${ops[0].titulo}*`, `Precio: *${mxn(ops[0].precio)}* más IVA`]
      : ops.map((o, i) => `*Opción ${LETRA[i]}:* ${o.titulo} · ${mxn(o.precio)} más IVA`);
    return [`Hola${nom ? " " + nom : ""} 👋`, "", `Te comparto tu cotización formal *${c.folio}*:`, ...lineas, "",
      "Aquí la ves completa, con fotos y desglose, y la puedes bajar en PDF:", liga, "",
      `Vigente hasta el ${fechaLarga(c.vence)}. Cualquier duda, aquí estoy.`, `— ${c.firma || "Equipo"}, GrúaXpert`].join("\n");
  }
  W.GXCot = { hojas, totales, datosClave, ficha, mxn, miles, esc, ic, fechaLarga, fechaCorta, hoyISO, montarSprite, mensajeWA, pila, LETRA, CONTACTO, INCLUYE, INCLUYE_TODO, INCLUYE_BASE, APARTADO_MIN };
})(window);

/* Liga del cliente: lee la cotización por su token y la muestra; «Guardar PDF» imprime las hojas carta. */
(function () {
  "use strict";
  const pagina = document.getElementById("cw-web");
  if (!pagina) return; // en el panel sólo se usa el documento
  const G = window.GXCot, { esc, ic, mxn, fechaLarga } = G;
  const FN = "https://ybnkmqvrawbgpimtsese.supabase.co/functions/v1/gx-cotizacion";
  const q = new URLSearchParams(location.search), token = q.get("t") || location.hash.replace(/^#/, "");
  let interno = false; try { interno = localStorage.getItem("gx_interno") === "1"; } catch (e) {}
  let C = null;
  G.montarSprite();

  const llamar = (cuerpo) => fetch(FN, { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(Object.assign({ t: token }, interno ? { interno: 1 } : {}, cuerpo || {})) });
  const evento = (e, o) => llamar({ evento: e, opcion: o }).catch(() => {});
  const waLiga = (txt) => `https://wa.me/${G.CONTACTO.waUrl}?text=${encodeURIComponent(txt)}`;
  const nombreCli = () => String(((C.cliente || {}).atencion || (C.cliente || {}).nombre || "")).trim();
  const pila = () => G.pila(nombreCli());

  function error(t, d) {
    pagina.innerHTML = `<div class="cw-entrada"><div class="w"><div class="cw-top"><img src="/cotizacion/logo-blanco.svg" alt="GrúaXpert"></div>
      <div class="cw-error"><div><h1>${esc(t)}</h1><p>${esc(d)}</p>
      <a class="cw-b cw-b-am" href="${waLiga("Hola, quiero que me ayuden con una cotización de GrúaXpert.")}">${ic("wa")}Escríbenos por WhatsApp</a></div></div></div></div>`;
  }

  function opcionHTML(o, i) {
    const t = G.totales(o), multi = C.opciones.length > 1, fotos = o.fotos || [], eleg = C.elegida === i;
    const datos = G.datosClave(o).filter(([k]) => k !== "Tipo");
    const filas = [[`${esc(o.titulo)}<small>Grúa</small>`, mxn(o.precio, true)]].concat(t.extras.map((x) =>
      [`${esc(x.concepto)}${x.nota ? `<small>${esc(x.nota)}</small>` : ""}`, x.incluido || !Number(x.monto) ? "<em>Incluido</em>" : mxn(x.monto, true)]));
    const activa = C.estado === "vigente";
    return `<article class="cw-op${eleg ? " elegida" : ""}" id="op-${i}">
      <div class="cw-gal">${fotos.length ? `<div class="cw-tira">${fotos.map((f, j) => `<figure><img src="${esc(f)}" alt="${esc(o.titulo)}" loading="${j ? "lazy" : "eager"}" decoding="async"></figure>`).join("")}</div>
          ${fotos.length > 1 ? `<span class="cw-cuenta" data-cuenta>1 / ${fotos.length}</span>` : ""}`
        : `<div class="cw-sinfoto">${ic("grua")}Fotos en camino</div>`}</div>
      <div class="cw-op-c">${multi ? `<span class="cw-letra">Opción ${G.LETRA[i]}</span>` : ""}
        <h2>${esc(o.titulo)}</h2><p class="cw-sub">${esc([o.tipo, o.ubicacion ? "está en " + o.ubicacion : ""].filter(Boolean).join(" · "))}</p>
        <div class="cw-datos">${datos.slice(0, 4).map(([k, v]) => `<div><small>${esc(k)}</small><b>${esc(v)}</b></div>`).join("")}</div>
        <div class="cw-precio"><div class="cw-p1"><small>Precio de la grúa</small><b>${mxn(o.precio)}</b><span>más IVA</span></div>
          <div class="cw-p2"><small>Total con IVA${t.extras.some((x) => !x.incluido && Number(x.monto) > 0) ? " y conceptos adicionales" : ""}</small><b>${mxn(t.total)}</b><span>Pesos mexicanos. Factura a tu nombre.</span></div></div>
        <details class="cw-desg"><summary>Ver desglose ${ic("abajo")}</summary><div class="cw-desg-c">
          ${filas.map(([a, b]) => `<div class="cw-fila"><span>${a}</span><b>${b}</b></div>`).join("")}
          <div class="cw-fila"><span>Subtotal</span><b>${mxn(t.subtotal, true)}</b></div><div class="cw-fila"><span>IVA 16 %</span><b>${mxn(t.iva, true)}</b></div>
          <div class="cw-fila tot"><span>Total</span><b>${mxn(t.total, true)}</b></div></div></details>
        ${o.nota ? `<div class="cw-notas" style="background:rgba(255,255,255,.05);color:#DCE7F5">${esc(o.nota)}</div>` : ""}
        ${eleg ? `<div class="cw-ok">${ic("ok")}Elegiste esta opción. Ya le avisamos a ${esc(C.firma || "tu asesor")}.</div>` : ""}
        <div class="cw-acc">${activa ? `<button type="button" class="cw-b cw-b-am" data-elegir="${i}">${ic(eleg ? "cal" : "ok")}${eleg ? "Agendar la visita" : multi ? "Me interesa esta opción" : "Me interesa"}</button>` : ""}
          ${o.url ? `<a class="cw-b cw-b-cl cw-b-sm" href="${esc(o.url)}" target="_blank" rel="noopener">${ic("abrir")}Ficha completa</a>` : ""}
          <button type="button" class="cw-b cw-b-cl cw-b-sm" data-pregunta="${i}">${ic("wa")}Preguntar por WhatsApp</button></div>
      </div></article>`;
  }

  function pintar() {
    const k = C.cliente || {}, ops = C.opciones || [], multi = ops.length > 1, nom = pila();
    const titulo = multi ? `${ops.length} opciones para ${esc(k.nombre || k.empresa || "tu operación")}` : esc(ops[0].titulo);
    const aviso = C.estado === "vencida" ? `Esta cotización venció el ${fechaLarga(C.vence)}. Escríbenos y te la actualizamos el mismo día.`
      : C.estado === "aceptada" ? "Esta cotización ya fue aceptada. Tu asesor te acompaña con el siguiente paso." : "";
    const incl = G.INCLUYE(C), cond = C.condiciones || {}, o0 = ops[C.elegida != null && ops[C.elegida] ? C.elegida : 0], t0 = G.totales(o0);
    const pasos = [["La ves", "En persona o por videollamada. Te la mostramos trabajando y resolvemos tus dudas con quien la conoce."]];
    if (cond.apartado !== false) pasos.push(["La apartas (opcional)", `Con un depósito de seriedad de ${multi ? "2 % del precio" : mxn(t0.apartado)} (mínimo ${mxn(G.APARTADO_MIN)}), nadie más la compra mientras decides. Se te devuelve completo al entregarse la grúa.`]);
    pasos.push(["Pagas y firmamos", "Pagas el total más IVA por transferencia, firmamos la compraventa y emitimos tu factura, de preferencia el mismo día."]);
    pasos.push(["La recibes", cond.entrega || (o0.ubicacion ? `Entrega en ${o0.ubicacion}. Si la necesitas en otro lugar, cotizamos el traslado.` : "Entrega en su ubicación actual. Si la necesitas en otro lugar, cotizamos el traslado.")]);
    const condic = [`Precios en pesos mexicanos, más IVA. ${multi ? "Cada opción" : "El precio"} se sostiene hasta el ${fechaLarga(C.vence)}.`,
      "La grúa queda asegurada para ti sólo con el depósito de seriedad; mientras tanto puede venderse a otro cliente.",
      "Todos los pagos son por transferencia a cuentas a nombre de Marin Crane Xperts S.A. de C.V. Los datos bancarios se entregan por escrito al firmar. Nadie está autorizado a recibir efectivo.",
      cond.traslado || "El traslado no está incluido, salvo que aparezca en el desglose. Lo cotizamos según el destino.",
      "La garantía cubre 30 días motor, transmisión e hidráulico principal; no cubre desgaste normal ni mal uso.",
      "Equipo seminuevo: se entrega en las condiciones documentadas en su expediente y en el reporte de revisión."];
    document.title = `Cotización ${C.folio} · GrúaXpert`;
    pagina.innerHTML = `<div class="cw-entrada"><div class="w">
        <div class="cw-top"><img src="/cotizacion/logo-blanco.svg" alt="GrúaXpert"><button type="button" class="cw-b cw-b-cl cw-b-sm" data-pdf>${ic("bajar")}PDF</button></div>
        <span class="cw-eyebrow">Cotización <b>${esc(C.folio)}</b>${C.version > 1 ? " · versión " + C.version : ""}</span>
        <h1>${titulo}</h1>
        <p class="cw-lead">${nom ? `${esc(nom)}, aquí ` : "Aquí "}está tu cotización formal, con fotos, desglose y condiciones. La preparó <b>${esc(C.firma || "el equipo de GrúaXpert")}</b>.</p>
        <div class="cw-meta"><div><small>Vigente hasta</small><b>${esc(G.fechaCorta(C.vence))}</b></div><div><small>Para</small><b>${esc(k.nombre || k.empresa || "")}</b></div><div><small>${multi ? "Opciones" : "Ubicación"}</small><b>${multi ? ops.length : esc(ops[0].ubicacion || "—")}</b></div></div>
        ${aviso ? `<div class="cw-aviso">${ic("aviso")}<span>${esc(aviso)}</span></div>` : ""}
        <div class="cw-ops">${ops.map(opcionHTML).join("")}</div></div></div>
      <div class="cw-claro"><div class="w">
        <section class="cw-sec"><h3>Lo que incluye tu compra</h3><div class="cw-incl i${incl.length}">${incl.map(([i, a, b]) => `<div><span class="cw-tile">${ic(i)}</span><b>${a}</b><p>${b}</p></div>`).join("")}</div></section>
        <section class="cw-sec"><h3>Del sí a la entrega</h3><ol class="cw-pasos p${pasos.length}">${pasos.map(([a, b], j) => `<li><span class="cw-num">${j + 1}</span><b>${a}</b><p>${esc(b)}</p></li>`).join("")}</ol></section>
        <section class="cw-sec"><h3>Condiciones</h3><ul class="cw-cond">${condic.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
          ${cond.notas ? `<div class="cw-notas"><b>Notas</b>${esc(cond.notas)}</div>` : ""}</section>
        <div class="cw-dudas"><div><h3>¿Lo platicamos?</h3><p>Te contesta ${esc(C.firma || "una persona del equipo")} por WhatsApp, en horario de atención.</p></div>
          <div class="cw-acc"><a class="cw-b cw-b-am" data-visita href="#">${ic("cal")}Agendar visita</a><button type="button" class="cw-b cw-b-cl" data-pdf>${ic("bajar")}Guardar PDF</button></div></div>
      </div></div>
      <footer class="cw-pie"><div class="w"><img class="lg" src="/cotizacion/logo-blanco.svg" alt="GrúaXpert">
        <div class="ct"><a href="${waLiga("Hola, tengo una duda sobre la cotización " + C.folio + ".")}">${ic("wa")}${G.CONTACTO.wa}</a><a href="mailto:${G.CONTACTO.correo}">${ic("correo")}${G.CONTACTO.correo}</a><a href="/">${ic("web")}${G.CONTACTO.web}</a></div>
        <div class="al">Aliados comerciales de <img src="/assets/img/marin-blanco-240.png" alt="Marín Grúas"></div>
        <div class="leg">GrúaXpert · Marin Crane Xperts S.A. de C.V.</div></div></footer>
      ${C.estado !== "cancelada" ? `<div class="cw-fija"><a class="cw-b cw-b-am cw-b-sm" data-visita href="#">${ic("wa")}Agendar visita</a><button type="button" class="cw-b cw-b-cl cw-b-sm" data-pdf>${ic("bajar")}PDF</button></div>` : ""}`;
    document.getElementById("cw-hojas").innerHTML = G.hojas(C);
    pagina.querySelectorAll(".cw-tira").forEach((t) => { const c = t.parentNode.querySelector("[data-cuenta]"); if (!c) return;
      t.addEventListener("scroll", () => { c.textContent = `${Math.round(t.scrollLeft / t.clientWidth) + 1} / ${t.children.length}`; }, { passive: true }); });
  }

  function toast(html) {
    document.querySelectorAll(".cw-toast").forEach((x) => x.remove());
    const d = document.createElement("div"); d.className = "cw-toast"; d.innerHTML = html; document.body.appendChild(d);
    d.addEventListener("click", (e) => { if (e.target.closest("[data-cerrar]")) d.remove(); });
    return d;
  }
  const msgVisita = (i) => { const o = C.opciones[i != null ? i : (C.elegida != null ? C.elegida : 0)] || C.opciones[0];
    return `Hola, soy ${nombreCli() || "cliente"}. Revisé la cotización *${C.folio}* y quiero ver la *${o.titulo}*. ¿Qué día podemos agendar la visita?`; };
  function imprimir() {
    evento("pdf");
    const imgs = [...document.querySelectorAll("#cw-hojas img")];
    Promise.all(imgs.map((im) => im.complete ? 1 : new Promise((r) => { im.onload = im.onerror = r; setTimeout(r, 6000); })))
      .then(() => (document.fonts ? document.fonts.ready : 1)).then(() => setTimeout(() => window.print(), 150));
  }
  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-elegir],[data-pregunta],[data-visita],[data-pdf]"); if (!t || !C) return;
    if (t.matches("[data-pdf]")) { e.preventDefault(); return imprimir(); }
    if (t.matches("[data-visita]")) { e.preventDefault(); evento("visita", C.elegida != null ? C.elegida : null); window.open(waLiga(msgVisita()), "_blank", "noopener"); return; }
    if (t.matches("[data-pregunta]")) { const i = +t.dataset.pregunta; evento("whatsapp", i);
      window.open(waLiga(`Hola, soy ${nombreCli() || "cliente"}. Tengo una pregunta sobre la *${C.opciones[i].titulo}* de la cotización *${C.folio}*: `), "_blank", "noopener"); return; }
    if (t.matches("[data-elegir]")) { const i = +t.dataset.elegir;
      if (C.elegida === i) { evento("visita", i); window.open(waLiga(msgVisita(i)), "_blank", "noopener"); return; }
      t.disabled = true; evento("elegir", i).then(() => { C.elegida = i; pintar();
        toast(`<b>Listo, ya le avisamos a ${esc(C.firma || "tu asesor")}.</b>Elegiste la ${esc(C.opciones[i].titulo)}. ¿Agendamos la visita para que la veas trabajando?
          <div class="cw-acc"><a class="cw-b cw-b-am cw-b-sm" href="${waLiga(msgVisita(i))}" target="_blank" rel="noopener" data-cerrar>${ic("wa")}Agendar visita</a><button type="button" class="cw-b cw-b-bl cw-b-sm" data-cerrar>Después</button></div>`); });
    }
  });

  if (!token || !/^[A-Za-z0-9_-]{20,40}$/.test(token)) return error("Esta liga no está completa", "Revisa que la hayas copiado completa o pídenos que te la mandemos de nuevo.");
  pagina.innerHTML = `<div class="cw-entrada"><div class="w"><div class="cw-top"><img src="/cotizacion/logo-blanco.svg" alt="GrúaXpert"></div><div class="cw-cargando">Abriendo tu cotización…</div></div></div>`;
  llamar().then((r) => r.json().then((j) => ({ s: r.status, j }))).then(({ s, j }) => {
    if (!j || !j.ok) return error(s === 404 ? "No encontramos esta cotización" : "No pudimos abrir tu cotización", s === 404 ? "Puede que la liga esté incompleta. Escríbenos y te la mandamos de nuevo." : (j && j.error) || "Intenta de nuevo en un momento.");
    C = j.cotizacion;
    if (C.estado === "cancelada") return error("Esta cotización ya no está vigente", "Escríbenos y te preparamos una actualizada.");
    pintar();
    if (q.get("pdf") === "1") imprimir();
  }).catch(() => error("No pudimos abrir tu cotización", "Revisa tu conexión e intenta de nuevo."));
})();
