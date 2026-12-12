// Puente mínimo entre la pantalla y la ventana (contextIsolation + sandbox).
// Solo expone UNA cosa: abrir el selector de carpetas del sistema para elegir
// dónde se guardan los planes. La pantalla no tiene acceso a Node ni a archivos.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('nexusVentana', {
  elegirCarpeta: (opciones = {}) => ipcRenderer.invoke('nexus:elegir-carpeta', {
    titulo: typeof opciones.titulo === 'string' ? opciones.titulo.slice(0, 120) : undefined,
  }),
});
