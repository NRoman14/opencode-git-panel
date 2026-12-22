# Historial y diferencias Git para OpenCode

Consulta el historial del repositorio y sus diferencias en un panel de solo lectura, con documentos temporales junto al chat.

## Características

- Gráfico de commits, archivos modificados e información del commit en tres vistas independientes.
- Búsqueda sobre los commits cargados, paginación y actualización local.
- Diferencias unificadas con números de línea y colores para adiciones y eliminaciones.
- Conservación de selección, conversación y borrador al alternar entre Chat y Diferencias.

## Requisitos

- OpenCode **2.6.4**.
- Node.js 24 o posterior para las pruebas de lógica; Node.js 26.4 o posterior para el runtime Node de OpenTUI.
- Bun 1.3.14 o posterior para el runtime de terminal y sus pruebas.
- Requiere Git en PATH y el plugin `panel-manager` activo. No requiere el explorador de archivos.

## Instalación

Desde la raíz del repositorio:

```sh
npm ci
```

Añade la ruta absoluta del repositorio a la lista `plugins` de `cli.json` en el directorio de configuración de OpenCode, sin sustituir las entradas existentes:

```json
{
  "plugins": [
    {
      "package": "C:/plugins/git-panel"
    }
  ]
}
```

Sustituye la ruta del ejemplo por la ubicación real y reinicia OpenCode. La extensión puede activarse o desactivarse desde `/plugins`.

## Uso

| Control | Acción |
| --- | --- |
| `/git` | Abrir el panel Git. |
| 1 / 2 / 3 | Gráfico / Cambios / Info. |
| Tab o ←/→ | Cambiar de vista interna. |
| Enter | Mostrar cambios o abrir diferencias. |
| `/` o Ctrl+F con foco | Buscar commits. |
| M / F5 | Cargar más commits / actualizar. |
| Escape / Q en diferencias | Volver al chat / cerrar el documento. |

## Funcionamiento

Cada consulta usa argumentos separados, sin shell ni paginador. Los merges se comparan con su primer padre; el commit inicial se compara con el árbol vacío. Se distinguen renombrados y binarios. El historial carga 100 commits inicialmente y admite hasta 2.000. Cada comando tiene un límite de quince segundos y 8 MiB de salida.

## Compatibilidad y límites

No prepara archivos, crea commits, restaura contenido ni realiza operaciones remotas. La búsqueda solo abarca los commits cargados. Las diferencias son temporales y no se adjuntan ni envían al modelo automáticamente.

## Desarrollo

```sh
npm test
npm run typecheck
```

Las pruebas de lógica no sustituyen la comprobación interactiva en OpenCode. Cualquier cambio en adaptadores internos requiere verificar la versión del host y el ciclo de activación y descarga.
