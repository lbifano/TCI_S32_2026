# ADR 0002 — Reconocimiento por código impreso y escaneo de máquina con alternativa por foto

- **Estado:** aceptada
- **Fecha:** 2026-12-09
- **Responsable:** Lautaro Bifano
- **Casos de uso:** CU-02 Reportar incidencia (identificar la máquina), CU-06 Reconocer repuesto por foto
- **Hallazgo de la revisión:** LB-06
- **Recorte relacionado:** reconocimiento de una pieza por su apariencia, pedido a la cátedra (correo, punto 4.1)

## Contexto

El dominio pide dos cosas que dependen de la cámara del celular:

1. El operario **identifica la máquina** leyendo su código QR o de barras al reportar una incidencia (CU-02).
2. El sistema **reconoce un repuesto a partir de una foto** e informa nombre, código, máquinas, existencia y ubicación (CU-06).

El mismo dominio establece que **cada repuesto tiene un código QR o de barras en su envase**, y las máquinas tienen el suyo. Hay que decidir qué significa "reconocer" y dónde se hace la lectura del código.

Hay una restricción técnica que condiciona el diseño: los navegadores solo dan acceso a la cámara en vivo (`getUserMedia`) en un **contexto seguro**, es decir HTTPS o `localhost`. En la planta el sistema se puede usar por la red local sin HTTPS, y ahí la cámara en vivo no está disponible. En cambio, un `<input type="file" capture>` abre la cámara del celular para sacar una foto en cualquier contexto.

## Opciones consideradas

### 1. Reconocer la pieza por su apariencia con un modelo de visión

Clasificar la foto de la pieza, con o sin etiqueta, con un modelo entrenado o ajustado.

- ✅ Funcionaría también con piezas sin etiqueta.
- ❌ Exige un dataset etiquetado de las piezas reales de la planta, que no existe. Un modelo genérico no distingue piezas casi idénticas, como dos rodamientos de distinta serie o sellos de distinto diámetro.
- ❌ El resultado es probabilístico. Un acierto equivocado lleva a consultar o descontar el repuesto incorrecto, justo lo que RN-01 y RN-05 buscan evitar.
- ❌ No entra en el plazo de cierre.

### 2. Servicio externo de visión en la nube

Mandar la foto a una API de terceros que lea códigos o reconozca objetos.

- ✅ No hay que mantener el decodificador.
- ❌ Saca fotos de la planta fuera de la red de la empresa, depende de internet y de credenciales, y tiene costo por uso.
- ❌ Para leer un código impreso no agrega nada que una librería local no haga.

### 3. Decodificar solo en el navegador

Leer el código con zxing en la SPA, tanto en vivo como desde una foto, y mandarle al backend solo el texto.

- ✅ No viaja la imagen.
- ❌ La lógica de reconocimiento quedaría en dos lugares, porque el CU-06 de repuestos ya decodifica en el backend.
- ❌ Lo que se prueba con pytest (etiqueta válida, código desconocido, imagen sin código, archivo corrupto) pasaría a depender de tests de navegador.

### 4. Código impreso detrás de un puerto, con escaneo en vivo y alternativa por foto

- **Backend:** un puerto `Reconocedor` con un adaptador `ReconocedorCodigos` (zxing-cpp + Pillow) que devuelve los códigos que aparecen en la foto. El servicio busca el primer código que corresponda a un repuesto o a una máquina registrada.
- **Frontend:** escaneo en vivo con `@zxing/browser` cuando hay contexto seguro y, si no, una foto del código que decodifica el backend. El ingreso manual del código sigue disponible.

## Decisión

Adoptar la **opción 4**.

- `backend/app/reconocimiento.py` define el puerto `Reconocedor` y su adaptador `ReconocedorCodigos`. Si el archivo no es una imagen válida, el adaptador lanza `FotoInvalida`.
- `Servicios._codigos_en_foto` comparte la lectura entre repuestos y máquinas. `reconocer_repuesto` y `reconocer_maquina` buscan cada código leído en su propio catálogo:
  - `POST /repuestos/reconocer` y `POST /maquinas/reconocer` devuelven el repuesto o la máquina.
  - Si ningún código leído está registrado, devuelven `404` con lo que se leyó ("Se leyó NO-EXISTE, pero no corresponde a…").
  - Si no se encontró ningún código, devuelven `404` con una sugerencia ("Probá acercando la cámara a la etiqueta").
  - Si el archivo no es una imagen o está corrupto, devuelven `409`.
- `src/EscanerMaquina.tsx` decide según `window.isSecureContext`:
  - **Con HTTPS o localhost:** cámara en vivo. Al leer un código cierra la cámara y completa el campo.
  - **Sin contexto seguro:** muestra **Sacar foto del código** y usa `POST /maquinas/reconocer`.
  - La librería zxing del navegador se carga con `import()` dinámico, así no pesa en la carga inicial de la SPA.
- Un código de máquina en una foto de repuesto no se confunde con un repuesto, porque cada endpoint busca solo en su catálogo.
- El reconocimiento por apariencia **no se implementa**. El recorte se pidió por escrito a la cátedra. Si la etiqueta falta, el repuesto se busca por nombre, descripción o máquina.

## Consecuencias

- **Positivas:**
  - La identificación es determinística: el código impreso identifica una sola pieza o máquina.
  - Funciona sin HTTPS gracias a la alternativa por foto, y sin internet porque el decodificador es local.
  - Un solo decodificador sirve para repuestos y máquinas, y se prueba con pytest.
  - Gracias al puerto, se puede sumar un adaptador de visión sin tocar el servicio ni las rutas, si en el futuro hay dataset y la precisión lo justifica.
- **Negativas:**
  - Una pieza sin etiqueta no se reconoce por foto.
  - La cámara en vivo exige servir el sistema por HTTPS. Para la demo en celular hace falta HTTPS o usar la alternativa por foto.
  - El escaneo en vivo completa el código sin consultar el backend. Si el código no está registrado, el error aparece al enviar la incidencia (`404` de máquina desconocida). La alternativa por foto, en cambio, lo valida en el momento.

## Verificación

- `backend/tests/test_lb06_escaneo.py`: 13 casos sobre fotos generadas con códigos reales.
  - QR y Code128, para repuesto y para máquina.
  - Código desconocido (`404` con lo leído).
  - Foto sin código (`404`).
  - Archivo que no es imagen y JPG truncado (`409`).
  - Un código de máquina en una foto de repuesto (`404`).
- `src/EscanerMaquina.test.tsx`: 3 casos.
  - Lectura en vivo que completa el campo y apaga la cámara.
  - Alternativa por foto sin contexto seguro.
  - Error visible cuando la foto no tiene un código conocido.
- Prueba manual: con Chrome y una cámara simulada que muestra un QR de `MAQ-F04`, el escáner en vivo leyó el código y completó "Fraccionadora F-04". La captura está en el manual de usuario (`docs/manual/capturas/06-movil-incidencia.webp`).

```bash
cd backend && uv run pytest tests/test_lb06_escaneo.py -q
pnpm vitest run src/EscanerMaquina.test.tsx
```
