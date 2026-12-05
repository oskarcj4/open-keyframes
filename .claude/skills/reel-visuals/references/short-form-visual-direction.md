# Dirección visual para formato corto

Usa los ejemplos públicos de [Full Visual](https://getkeyframes.com/products/full-visual) y
[Product Demo](https://getkeyframes.com/products/product-demo-pack) como dirección para
escenas originales (nunca para copiarlas). Full Visual ilustra mecanismos y amarra cada
revelación clave a una palabra hablada. Product Demo agranda interacciones reales y las
sigue hasta un resultado visible. Usa la paleta y el estilo elegidos y los componentes de
`src/kit/`.

## Escenifica cada beat

Anota para cada beat: el disparador (palabra de `w("...")` o acción), el objeto foco, su
estado inicial y final, y la evidencia que queda visible cuando todo se asienta.

- **Explicador.** Abre en el objeto, aísla la parte relevante, muestra el mecanismo en
  movimiento y sostén su efecto. Ejemplo: en un cambio de marcha de bicicleta, sigue la
  cadena mientras el desviador la empuja de lado y termina en el piñón nuevo. Mantén la
  cadena en cuadro a través del corte para conservar la orientación.
- **Demo de producto.** Abre en un control reconocible y muestra entrada, respuesta y
  resultado como estados legibles. Ejemplo: en un generador de reportes, recorta al
  control de agrupación, muestra la selección y luego abre el plano para revelar el
  reporte cambiado. Conserva la tipografía, etiquetas y estados reales del producto
  (si es del usuario; nunca de terceros, ver regla 8).
- **Composición.** Dale al objeto la mayor parte útil del cuadro. Usa capas de frente y
  fondo solo donde den escala, contexto o profundidad. Reserva el contraste más fuerte para
  lo que cambia. Pega los Callout a sus objetos y respeta la banda de subtítulos.

## Anima el cambio

- Pon un sujeto legible en el frame 0. En la palabra clave o la acción visible, anima la
  propiedad que carga el significado: mueve un objeto para mostrar desplazamiento,
  destapa una capa para mostrar estructura, traza un camino para mostrar flujo, o cambia
  de estado para mostrar un resultado discreto.
- Un movimiento dominante por beat. Agrega un segundo solo si aclara una dependencia o
  redirige la atención. Las etiquetas entran cuando la evidencia ya se lee y se quedan el
  tiempo suficiente para leerlas a velocidad normal.
- Corta sobre un objeto, borde o dirección compartidos cuando el siguiente plano continúa
  la idea. Corte limpio cuando cambia el sujeto. Ancla las revelaciones narradas a los
  tiempos reales de `timeline.json`. Todo depende solo del frame.

## Verifica en el preview

- Revisa el primer frame, el disparador, el resultado asentado y ambos lados de cada
  corte (stills con `npx remotion still`). Mira el vertical a tamaño de teléfono con las
  zonas seguras.
- Míralo sin sonido a velocidad normal. Si la acción o el resultado cuesta seguirlo,
  simplifica la escena o alarga la pausa. Con sonido, comprueba que las revelaciones
  caen en su palabra y que los subtítulos no tapan al sujeto.
- Compara planos vecinos. Cambia encuadres o entradas repetidas cuando oculten lo que
  aporta el siguiente beat. Tras cada cambio, repite la validación de `reel-qa`.
