# Observaciones públicas de liquidez · plantilla inactiva

No instalar en el repositorio de Portfolio. Sin Supabase, credenciales de Binance, saldos, cuentas, tenencias ni lista de seguimiento.

## Alcance

- El script lee [bookTicker público](https://github.com/binance/binance-spot-api-docs/blob/master/faqs/market_data_only.md) para el mercado spot. Calcula 200 × (ask − bid) / (ask + bid) en puntos porcentuales por par USDT con puntas y cantidades válidas. No almacena los precios originales.
- Seis intentos al día: 01:17, 05:17, 09:17, 13:17, 17:17 y 21:17 UTC. Usa la fecha HTTP, no la hora nominal de la tarea. No garantiza antigüedad de cada orden. Mantiene 16 días en el JSON actual; el historial Git conservaría versiones anteriores.
- El navegador descarga el fichero completo, sin identificadores. No envía una consulta por activo al recolector. Los precios ordinarios de la app mantienen sus proveedores actuales. La combinación en memoria conserva la muestra local si coincide la hora. Se necesitan al menos tres horas UTC distintas en el día cerrado.
- No cubre CEDEARs, acciones ni ETF. Una captura cada cuatro horas no equivale a profundidad del libro ni a cotización continua.

## Revisión antes de activar

1. Requiere aprobación explícita para publicar y activar el servicio. Verificar los derechos sobre distribución de datos derivados y el acceso de los ejecutores a Binance. No usar proxies para evitar restricciones geográficas.
2. En un repositorio público independiente y sin secretos, con el nombre previsto en la plantilla, revisar la rama y el permiso de escritura exclusivamente allí. Los [ejecutores estándar públicos son gratuitos](https://docs.github.com/en/billing/concepts/product-billing/github-actions). No contratar planes adicionales. La tarea se bloquea si el repositorio es privado o el nombre no coincide.
3. Tras aprobación, preparar el script en raíz y la plantilla como workflow únicamente en ese repositorio. Antes de programarlo probar una ejecución manual y verificar que el único cambio sea spreads.json. Confirmar CORS, tipo de contenido, tamaño, frescura y datos en días consecutivos. [GitHub puede retrasar o suspender horarios](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule).
4. Solo después de validar: comprobar la URL fija, permitir exclusivamente ese recurso en connect-src y habilitar marketFeedEnabled. Ninguna de las dos habilitaciones figura en el candidato. Repetir regresión y pruebas de red. Para detenerlo, deshabilitar tarea y lector. Si falla la red o el archivo tiene más de 24 horas, la app conserva el cálculo local parcial.
5. Si no procede distribución pública, no activar. Valorar un servicio aislado de acceso privado dentro de cuota gratuita, con autorización independiente.

Prueba local sin red: node tests/portfolio-labs.cjs. No lanzar el script de captura en la raíz de la app.
