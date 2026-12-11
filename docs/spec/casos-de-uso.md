# Casos de uso

**Planta en orden · TCI S32 2026 · Documentación funcional (M1)**

Fuente: `docs/dominio/dominio.md` (actores, RN-01 a RN-10). Cada caso de uso indica el endpoint que lo implementa y los tests que lo acreditan. Los estados mencionados están en [`maquinas-de-estado.md`](maquinas-de-estado.md).

---

## 1. Actores

| Actor | Rol en el sistema | Dispositivo típico |
|---|---|---|
| **Operario de máquina** | `operario` | Celular, en planta |
| **Empleado de mantenimiento** | `mantenimiento` | Celular, en planta |
| **Encargado de mantenimiento** | `encargado` | PC, en oficina (también celular) |
| **Gerencia / Administración** | `gerencia`: solo lectura y recibe correos (decisión de cátedra 1) | PC, en oficina |
| **Servidor de correo** | Actor secundario (sistema externo): recibe las notificaciones de RN-09 | — |

El encargado puede hacer todo lo que hace el empleado de mantenimiento, y además las tareas de supervisión.

---

## 2. Diagrama de casos de uso

```mermaid
flowchart LR
    OP([Operario])
    MA([Empleado de<br/>mantenimiento])
    EN([Encargado])
    GE([Gerencia])
    EN -. hereda .-> MA

    subgraph S[Sistema Planta en orden]
        direction TB
        CU01((CU-01 Iniciar sesión))
        CU02((CU-02 Reportar incidencia))
        CU05((CU-05 Consultar<br/>existencia))
        CU06((CU-06 Reconocer<br/>repuesto por foto))
        CU15((CU-15 Consultar historia<br/>del repuesto))
        CU03((CU-03 Registrar uso<br/>de repuesto))
        CU07((CU-07 Generar<br/>pedido de compra))
        CU04((CU-04 Ingresar stock<br/>con ubicación))
        CU10((CU-10 Reservar repuestos))
        CU12((CU-12 Ejecutar mant.<br/>preventivo))
        CU08((CU-08 Gestionar<br/>lista de compras))
        CU09((CU-09 Recibir compra))
        CU11((CU-11 Liberar reserva))
        CU13((CU-13 Alta de máquina))
        CU14((CU-14 Alta de repuesto))
        CU16((CU-16 Ver tableros))
    end

    MAIL[(Servidor de<br/>correo)]

    OP --- CU01 & CU02 & CU05
    MA --- CU01 & CU02 & CU03 & CU04 & CU05 & CU06 & CU07 & CU10 & CU12 & CU15
    EN --- CU08 & CU09 & CU11 & CU13 & CU14 & CU16
    GE --- CU01 & CU15 & CU16
    CU07 -. extiende .-> CU03
    CU06 -. extiende .-> CU05
    CU02 & CU03 & CU07 & CU11 & CU12 -. notifica .-> MAIL
```

> El encargado hereda los casos de uso del empleado de mantenimiento (flecha *hereda*); para que el diagrama se lea, solo se dibujan sus asociaciones propias. **CU-07 extiende CU-03**: cuando no hay stock disponible, desde el registro de uso se puede generar un pedido de compra (RN-03).

---

## 3. Resumen

| CU | Nombre | Actor principal | Reglas | Endpoint | Alcance | Responsable |
|---|---|---|---|---|---|---|
| CU-01 | Iniciar sesión | Todos | — | `POST /auth/login` | Núcleo | Equipo |
| CU-02 | Reportar incidencia | Operario | RN-09 | `POST /incidencias`, `POST /incidencias/{id}/fotos` | Núcleo | Lautaro Bifano |
| CU-03 | Registrar uso de repuesto en reparación | Mantenimiento | RN-01, RN-02, RN-05, RN-06, RN-09 | `POST /reparaciones/{id}/usos` | Núcleo | Equipo |
| CU-04 | Ingresar stock con ubicación | Mantenimiento | RN-08 | `POST /repuestos/{id}/ingresos` | Núcleo | Equipo |
| CU-05 | Consultar existencia de un repuesto | Mantenimiento | — | `GET /repuestos?q=`, `GET /repuestos/codigo/{codigo}` | Núcleo | Equipo |
| CU-06 | Reconocer repuesto por foto | Mantenimiento | — | `POST /repuestos/reconocer` | Extra | Lautaro Bifano |
| CU-07 | Generar pedido de compra | Mantenimiento | RN-03, RN-04, RN-09 | `POST /pedidos` | +1 (5.º) | Equipo |
| CU-08 | Gestionar lista de compras | Encargado | RN-02 | `GET /lista-compras`, `POST /requerimientos` | +1 (5.º) | Equipo |
| CU-09 | Recibir compra (cargar, delegar, verificar) | Encargado | RN-06, RN-08 | `POST /pedidos/{id}/recepcion`, `/delegar`, `/verificar` | Núcleo | Equipo |
| CU-10 | Reservar repuestos para mantenimiento preventivo | Mantenimiento | RN-05 | `POST /reservas` | +1 (4.º) | Sergio Maldonado |
| CU-11 | Liberar reserva | Encargado | RN-05, RN-09 | `POST /reservas/{id}/liberar` | +1 (4.º) | Sergio Maldonado |
| CU-12 | Ejecutar mantenimiento preventivo / finalizar reparación | Mantenimiento | RN-10, RN-09 | `POST /reparaciones/{id}/finalizar` | +1 (4.º) | Sergio Maldonado |
| CU-13 | Dar de alta una máquina | Encargado | RN-07 | `POST /maquinas` | +1 (5.º) | Equipo |
| CU-14 | Dar de alta un repuesto | Encargado | RN-02 | `POST /repuestos` | Soporte | Equipo |
| CU-15 | Consultar historia del repuesto | Todos | RN-06 | `GET /repuestos/{id}/historia` | Núcleo | Lautaro Bifano |
| CU-16 | Ver tableros de seguimiento | Encargado, Gerencia | — | `GET /incidencias`, `/reparaciones`, `/movimientos`, `/lista-compras` | Núcleo | Equipo |

**Responsable**: cada integrante es dueño de un grupo de casos de uso de punta a punta, desde la especificación hasta el test (cronograma, sección 6). Los marcados *Equipo* se construyeron entre los dos.

**Alcance** según el cronograma (sección 5): *Núcleo* es lo obligatorio para cualquier equipo; *+1 (4.º)* y *+1 (5.º)* son lo que se suma por equipos más grandes. El sistema cubre todo.

### Responsables

El cronograma (sección 6) pide que cada integrante sea **dueño de al menos un caso de uso de punta a punta**, desde la especificación hasta el test, y que revise PRs de sus compañeros.

| Integrante | Casos de uso | Reglas | Otros aportes |
|---|---|---|---|
| **Sergio Maldonado** (21352) | CU-10 Reservar repuestos · CU-11 Liberar reserva · CU-12 Ejecutar mantenimiento preventivo | RN-05, RN-10 | [ADR 0003](../adr/0003-modelo-de-reservas.md) (modelo de reservas), especificación funcional (`docs/spec/`) y documento de arquitectura |
| **Lautaro Bifano** | CU-02 Reportar incidencia · CU-06 Reconocer repuesto por foto · CU-15 Consultar historia del repuesto | RN-06, RN-09 | ADR 0001 (concurrencia), [ADR 0002](../adr/0002-reconocimiento-por-codigo-impreso.md) (reconocimiento), CI, contrato OpenAPI, manual de usuario |

Los casos marcados *Equipo* en la tabla de arriba se construyeron entre los dos.

Evidencia del ciclo de reservas: máquina de estados de [Reserva](maquinas-de-estado.md#3-reserva), diagramas [A4](actividad-y-secuencia.md#a4-mantenimiento-preventivo-con-reserva), [S5](actividad-y-secuencia.md#s5-liberar-reserva) y [S6](actividad-y-secuencia.md#s6-finalizar-mantenimiento-preventivo), y los tests `backend/tests/test_rn05_reservas.py` y `test_flujos.py`.

---

## 4. Especificaciones

Formato: precondiciones, flujo principal, flujos alternativos (A) y de excepción (E), y postcondiciones. Toda operación requiere sesión iniciada (CU-01) salvo que se indique lo contrario.

### CU-01 · Iniciar sesión

- **Actor:** cualquier usuario.
- **Precondición:** el usuario existe en el sistema.
- **Flujo principal:**
  1. El usuario ingresa usuario y contraseña.
  2. El sistema valida las credenciales y devuelve un token JWT que dura un turno (8 h).
  3. El sistema muestra las opciones que corresponden al rol.
- **E1 – Credenciales inválidas:** el sistema responde `401` con "Usuario o contraseña incorrectos" sin decir cuál de los dos falló.
- **Postcondición:** las siguientes solicitudes llevan `Authorization: Bearer <token>`. Un token vencido devuelve `401` y se vuelve al login.

### CU-02 · Reportar incidencia

- **Actor:** operario (también mantenimiento o encargado).
- **Flujo principal:**
  1. El operario escanea el **código QR o de barras de la máquina** con la cámara del celular.
  2. El sistema identifica la máquina y la muestra.
  3. El operario carga título, descripción y prioridad (`baja` · `media` · `alta`).
  4. El sistema registra la incidencia en estado `abierta`, con el **turno** derivado de la hora del reporte.
  5. El operario adjunta una o más **fotos** desde el celular.
  6. El sistema notifica por correo a mantenimiento y a los encargados (RN-09).
- **A1 – Sin cámara o código ilegible:** el operario tipea el código, o sube una foto de la etiqueta (`POST /maquinas/reconocer`). Decisión y alternativas en el [ADR 0002](../adr/0002-reconocimiento-por-codigo-impreso.md).
- **E1 – Máquina inexistente:** `404`; no se crea la incidencia.
- **E2 – Foto inválida** (no es JPG o PNG, supera 5 MB o no es una imagen): `422`, o `413` si es demasiado grande. La incidencia **ya quedó creada**, así que solo se reintenta el adjunto.
- **Postcondición:** incidencia `abierta` visible en el tablero.

### CU-03 · Registrar uso de repuesto en una reparación

- **Actor:** empleado de mantenimiento.
- **Precondición:** existe una reparación `abierta`. Si es correctiva, viene de una incidencia: crearla la pasa a `en_reparacion`.
- **Flujo principal:**
  1. El empleado escanea el código del repuesto e indica la cantidad (entera ≥ 1).
  2. El sistema bloquea la fila del repuesto (`SELECT … FOR UPDATE`, ver ADR 0001) y verifica que `cantidad ≤ stock disponible`.
  3. El sistema descuenta la cantidad del stock físico (RN-01) y registra la **línea de uso** y un movimiento `salida` (RN-06).
  4. El sistema notifica a los encargados el **cambio de parte** (RN-09).
  5. Si `stock disponible ≤ umbral mínimo`, el sistema genera la **alerta de umbral** y el repuesto aparece en la lista de compras (RN-02).
- **E1 – Stock insuficiente:** `409` con el disponible actual. No se descuenta nada, y el empleado puede seguir con CU-07 (RN-03).
- **E2 – Unidades reservadas:** las unidades reservadas no cuentan como disponibles (RN-05), así que el caso cae en E1.
- **E3 – Reparación finalizada:** `409`.
- **E4 – Dos empleados descuentan la última unidad a la vez:** la segunda transacción espera el bloqueo, revalida y cae en E1. El stock nunca queda negativo, y un `CHECK` en la base lo garantiza como última barrera.

### CU-04 · Ingresar stock con ubicación

- **Actor:** empleado de mantenimiento o encargado.
- **Flujo principal:**
  1. El empleado escanea el repuesto.
  2. Indica la cantidad y la ubicación (código alfanumérico, por ejemplo `A-03-12`, con descripción opcional).
  3. El sistema suma la cantidad al stock físico, actualiza la ubicación y registra un movimiento `entrada` (RN-08).
- **E1 – Repuesto inexistente:** `404`. Lo da de alta un encargado (CU-14).

### CU-05 · Consultar existencia de un repuesto

- **Actor:** cualquier usuario.
- **Flujo principal:**
  1. El usuario busca por nombre, descripción, código o **nombre de máquina**, o escanea el código.
  2. El sistema muestra nombre, código, stock físico, reservado y disponible, umbral, ubicación y las máquinas en que se usa.
- **A1 – Por foto:** ver CU-06.
- **E1 – Sin resultados:** lista vacía, o `404` si se buscó por código.

### CU-06 · Reconocer repuesto por foto

- **Actor:** empleado de mantenimiento.
- **Flujo principal:**
  1. El empleado saca una foto del repuesto o de su envase.
  2. El sistema lee los códigos QR o de barras que aparecen en la imagen (puerto `Reconocedor`, adaptador zxing-cpp; ver [ADR 0002](../adr/0002-reconocimiento-por-codigo-impreso.md)).
  3. El sistema muestra la ficha del repuesto, como en CU-05.
- **E1 – No se lee ningún código:** `404` con una sugerencia ("acercá la cámara a la etiqueta").
- **E2 – El código no corresponde a ningún repuesto:** `404` indicando qué código se leyó.
- **Nota de diseño:** reconocer la pieza por su aspecto se puede sumar con otro adaptador (un modelo de visión) sin tocar el servicio.

### CU-07 · Generar pedido de compra

- **Actor:** empleado de mantenimiento o encargado.
- **Disparador:** no hay stock disponible (extiende CU-03) o el encargado arma la compra desde la lista (CU-08).
- **Flujo principal:**
  1. El actor elige los repuestos, las cantidades y la **urgencia** (`normal` · `urgente`).
  2. El sistema crea el pedido en estado `pendiente`, con una línea por repuesto.
  3. El sistema envía el correo `[URGENTE]` o `[NORMAL]` a los **encargados de todos los turnos y a la gerencia** (RN-04, RN-09).
- **A1 – Atender requerimientos:** un encargado puede vincular requerimientos pendientes de la lista. El pedido debe **cubrir** la cantidad requerida de cada repuesto, y los requerimientos pasan a `atendido`.
- **E1 – Un empleado que no es encargado vincula requerimientos:** `403`.
- **E2 – El pedido no cubre un requerimiento, o hay requerimientos repetidos:** `409`. No se crea nada.

### CU-08 · Gestionar lista de compras

- **Actor:** encargado (gerencia la consulta).
- **Flujo principal:**
  1. El encargado abre la lista de compras.
  2. El sistema arma la **vista derivada**: repuestos con `disponible ≤ umbral`, con una cantidad sugerida, y requerimientos manuales pendientes.
  3. El encargado agrega requerimientos `especifico` o de `prevision`, con su motivo.
  4. Desde la lista, el encargado genera el pedido (CU-07, A1).

### CU-09 · Recibir compra

- **Actor:** encargado, o el empleado en quien delegó.
- **Precondición:** pedido en estado `pendiente`.
- **Flujo principal:**
  1. *(Opcional)* El encargado **delega** la recepción en un empleado de mantenimiento, y el sistema le avisa por correo.
  2. Cuando llega la mercadería, el encargado o el delegado carga cada línea con la cantidad recibida y la ubicación.
  3. El sistema verifica que la recepción sea **total y exacta**.
  4. Por cada línea, suma el stock físico, guarda la ubicación y registra un movimiento `entrada` vinculado al pedido (RN-06, RN-08).
  5. El pedido pasa a `recibido`. Si cargó un delegado, se avisa a los encargados para que supervisen.
  6. El encargado revisa y marca el pedido como `verificado`.
- **E1 – Recepción incompleta, con repuestos ajenos o repetidos:** `409` con las diferencias. No se carga nada; lo faltante se pide como requerimiento.
- **E2 – Carga alguien que no es encargado ni el delegado:** `403`.
- **E3 – Pedido ya recibido:** `409`.

### CU-10 · Reservar repuestos para un mantenimiento preventivo

- **Actor:** empleado de mantenimiento o encargado.
- **Precondición:** existe una reparación `preventiva` y `abierta`, es decir, el mantenimiento planificado.
- **Flujo principal:**
  1. El actor elige el repuesto y la cantidad.
  2. El sistema bloquea el repuesto y verifica que `cantidad ≤ stock disponible`.
  3. Suma la cantidad al stock reservado, crea la reserva `activa` y registra un movimiento `reserva`.
  4. Si el disponible queda en el umbral o por debajo, genera la alerta (RN-02).
- **E1 – Reparación correctiva:** `409`; solo se reserva para mantenimientos preventivos.
- **E2 – Stock disponible insuficiente:** `409`.
- **Postcondición:** esas unidades no pueden usarse en otra incidencia (RN-05).

### CU-11 · Liberar reserva

- **Actor:** encargado (solo).
- **Precondición:** reserva `activa`.
- **Flujo principal:**
  1. El encargado elige la reserva e indica el **motivo**.
  2. El sistema resta la cantidad del stock reservado, pasa la reserva a `liberada`, guarda quién la liberó y registra un movimiento `liberacion`.
  3. El sistema **avisa de inmediato** a encargados y mantenimiento que el mantenimiento planificado ya no cuenta con esas unidades (RN-05).
- **E1 – El usuario no es encargado:** `403`; la reserva sigue `activa`.
- **E2 – Reserva ya consumida o liberada:** `409`.

### CU-12 · Ejecutar mantenimiento preventivo / finalizar reparación

- **Actor:** empleado de mantenimiento o encargado.
- **Precondición:** reparación `abierta`.
- **Flujo principal:**
  1. El empleado carga el **informe de resolución**.
  2. En **una sola transacción** (RN-10), el sistema:
     - descuenta del stock físico y del reservado cada reserva activa, que pasa a `consumida` con un movimiento `consumo` y su línea de uso;
     - pasa la reparación a `finalizada`;
     - pasa a `resuelta` la incidencia asociada, si existe.
  3. El sistema envía el informe de resolución a encargados y gerencia (RN-09).
- **E1 – Reparación ya finalizada:** `409`.
- **E2 – Falla a mitad de camino:** se revierte toda la transacción; no queda stock descontado con la reserva activa.

### CU-13 · Dar de alta una máquina

- **Actor:** encargado.
- **Flujo principal:**
  1. El encargado carga código, nombre y tipo, por ejemplo caldera, fraccionador o banda de transporte.
  2. Selecciona los repuestos a mantener en stock para esa máquina.
  3. El sistema registra la máquina `operativa` con su **lista de repuestos** (RN-07).
- **E1 – Código duplicado:** `409`. Cada ejemplar de una máquina tiene su propio código.

### CU-14 · Dar de alta un repuesto

- **Actor:** encargado.
- **Flujo principal:** carga de código, nombre, descripción, umbral mínimo, ubicación y máquinas a las que aplica.
- **E1 – Código duplicado:** `409`.

### CU-15 · Consultar historia del repuesto

- **Actor:** cualquier usuario.
- **Flujo principal:**
  1. El usuario abre la ficha de un repuesto y pide su historia.
  2. El sistema reconstruye en orden cronológico: **pedido de compra** (con su urgencia y estado), **recepción** (cantidad, ubicación y quién la cargó), **reservas** y **usos**, con la reparación y la máquina en que se usó (RN-06).
- **Fuera de alcance:** la logística externa con proveedores (decisión de cátedra).

### CU-16 · Ver tableros de seguimiento

- **Actor:** encargado, gerencia (solo lectura).
- **Flujo principal:** el tablero muestra las incidencias activas por prioridad y turno, las reparaciones planificadas (preventivas abiertas), los repuestos bajo umbral, los últimos movimientos de stock y la situación de cada máquina.
- **Postcondición:** gerencia no tiene ninguna acción de escritura habilitada; el backend responde `403` si lo intenta.

---

## 5. Matriz de permisos

| Operación | Operario | Mantenimiento | Encargado | Gerencia |
|---|:-:|:-:|:-:|:-:|
| Consultar repuestos, máquinas, incidencias, historia | ✔ | ✔ | ✔ | ✔ |
| Reportar incidencia y adjuntar fotos | ✔ | ✔ | ✔ | |
| Crear reparación, registrar uso, finalizar | | ✔ | ✔ | |
| Ingresar stock | | ✔ | ✔ | |
| Reservar | | ✔ | ✔ | |
| **Liberar reserva** | | | ✔ | |
| Generar pedido de compra | | ✔ | ✔ | |
| Atender requerimientos en un pedido | | | ✔ | |
| Recibir compra | | solo si es el delegado | ✔ | |
| Delegar y verificar recepción | | | ✔ | |
| Alta de máquina y de repuesto, requerimientos | | | ✔ | |
| Ver lista de compras | | | ✔ | ✔ |

Implementación: `backend/app/deps.py` (`STOCK`, `REPORTE`, `ENCARGADO`, `SUPERVISION`), más chequeos dentro del servicio para los casos que dependen de los datos, como el delegado o los requerimientos. Test: `backend/tests/test_lb07_matriz_http.py`.
