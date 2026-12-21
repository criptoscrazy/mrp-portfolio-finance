# MRP-AUD-001 | Candidato local 2026-12-21.1

Base auditada: 1f5485716304d87040db383c499f62c519e84f1d. Rama codex/mrp-aud-001.
Sin despliegue. El commit se identifica con `git log -1 --format=%H -- MRP-AUD-001.md`.

## Reproducción y aceptación

En la base, antes de tocar la aplicación, las nueve comprobaciones de la primera versión de
`tests/mrp-aud-001.cjs` fallaron. Se interceptaron las solicitudes externas en Chromium.
Ejecutar `node tests/mrp-aud-001.cjs` y `MRP_UX_BASE=1f54857 npm test` con las dependencias locales.
No ejecutar las pruebas smoke de proveedores: necesitan red y quedan fuera de esta auditoría.

Resultado local: 30/30 programas (29 existentes y uno nuevo), salida 0. Comparación de referencia y 15 rutas a 1440, 390 y 320 px correctas. El candidato incluye index.html, README.md, package.json, package-lock.json, este informe y tests/{cedear-quotes-layout,instrument-cash,investment-provider-smoke,portfolio-ux,run,mrp-aud-001}.cjs.

| ID | Evidencia y criterio de aceptación |
|---|---|
| H4 | V2, compra 100 con media y coste 150: detener ambas rutas de carga antes de sustituir memoria, original o marca de migración. Revisar también diferencias compensadas entre posiciones. Conservar copia preventiva y bloquear guardado normal. No reparar automáticamente. |
| H1 | 10 unidades a 100 y coste USD 900: EUR a 1,1 da 1100 USD; GBP a 1,25 da 1250; GBp a 1,25 por libra da 12,50; ARS a 0,001 da 1. Sin FX válido no hay valor, resultado ni alerta USD. El precio unitario para alertas se convierte, no se compara en peniques. |
| H2 | Con precio ARS fresco y MEP de cinco días o sin fecha no hay avisos de beneficio ni concentración fiable. Con MEP vigente se conserva el control positivo de Apple. Los objetivos expresados directamente en ARS no usan FX. |
| H3 | ARS 100000 nominales al 50 % más 500: capital 50000, coste 50500, no USD. Al vender 20000 al 60 % con 50 de comisión quedan 40000 de capital y 40400 de coste; resultado 1850 ARS. No convertir bonos sin evidencia histórica. |
| H6 | Cierres 100 y 125, reclasificación interna 10: variación 25. Una conciliación no explicada sigue dejando el resultado pendiente. |
| H5 | BTC 150, objetivo 120: un aviso aunque se vuelva a cargar el estado. Bajar a 90 rearma el aviso; volver a 150 dispara otro. La bandera no es una modificación financiera ni garantiza deduplicación entre dispositivos. |
| H7 | El registro de VWRA permite etapa, símbolo y estado; no transmite el objeto de valoración a consola. |
| H8 | Meta, cabecera, información y APP_RELEASE 2026-12-21.1. Equivalencia npm SemVer 2026.12.21-1 en paquete y ambas entradas del lock. |
| H9 | El escenario sintético de fallo de Binance y CoinGecko alcanzaba una vez la ruta retirada (401 simulado); ahora cero. Sin nueva fuente, contrato ni feed de liquidez. |

## Criterios de datos

- El precio de ejecución y la comisión del ETF se introducen en USD según el comprobante, incluso si cotiza en otra moneda. No aplicar el cambio de hoy al coste histórico. No se convierte automáticamente un comprobante extranjero. Si se desconoce el coste USD no deducirlo de la cotización actual.
- En Liquidez, tipos de cambio: introducir USD por unidad, fuente y fecha. Para GBp indicar USD por GBP. El límite de 96 h es el ya usado en Liquidez. Es una referencia manual compartida con saldos de la misma moneda. No es un feed automático. Sin serie FX histórica no se calcula riesgo dinámico USD de un ETF extranjero.
- Los bonos antiguos conservan sus campos originales. El capital sin comisión no se reconstruye si el historial no basta. La tabla distingue capital de coste abierto. La valoración de mercado del bono continúa pendiente.
- En la regresión visual el bono de referencia declara ahora USD y coste 900 coherente con sus 1000 nominales al 90 %, en ambas versiones. El caso anterior sin moneda y con costes contradictorios se controla por separado como N/D. No se excluyen campos de la comparación.

## Seguridad residual y reversión

Según el informe independiente: almacenamiento y conflictos locales sin cifrado por defecto; CSP con unsafe-inline; proxies de cotizaciones pueden observar símbolos e IP; sin cifrado extremo a extremo frente al administrador. Las políticas RLS se prueban en memoria, no en Supabase desplegado. No se cambiaron permisos ni se activó recolección. No hay revisión de licencias adicional.

Respaldo de código e historial Git: ../Backups MRP Portfolio/pre-AUD-001-1f54857.bundle (HEAD verificado). No contiene una exportación de datos personales. Con árbol limpio, volver a `git switch main` para dejar el candidato. Para consultar la base exacta en otra carpeta: `git worktree add --detach ../mrp-base-aud-001 1f54857`. No restaurar datos patrimoniales para revertir código.
