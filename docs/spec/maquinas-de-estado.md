# Máquinas de estado

**Planta en orden · TCI S32 2026 · Documentación funcional (M1)**

El dominio deja a propósito sin definir los estados de **Incidencia, Reserva, Pedido y Máquina** (`dominio.md`, sección 7, hueco 1). Este documento los fija y, para cada transición, indica **quién** la dispara, **qué condiciones** se validan y **qué efectos** produce (stock, movimientos, correos).

Los estados coinciden con los enums de `backend/app/models.py` y las transiciones con `backend/app/servicios.py`. Toda transición que no figura en un diagrama la rechaza el backend con `409 Conflict` (`OperacionInvalida`), o con `403 Forbidden` si el rol no corresponde.

Además de las cuatro entidades pedidas, se modelan **Reparación** y **Requerimiento de compra**, porque sus cambios de estado disparan los de Incidencia, Reserva y Pedido.

| Entidad | Estados | Enum |
|---|---|---|
| [Incidencia](#1-incidencia) | `abierta` → `en_reparacion` → `resuelta` | `EstadoIncidencia` |
| [Reparación](#2-reparación) | `abierta` → `finalizada` | `EstadoReparacion` |
| [Reserva](#3-reserva) | `activa` → `consumida` \| `liberada` | `EstadoReserva` |
| [Pedido de compra](#4-pedido-de-compra) | `pendiente` → `recibido` → `verificado` | `EstadoPedido` |
| [Requerimiento de compra](#5-requerimiento-de-compra) | `pendiente` → `atendido` | `EstadoRequerimiento` |
| [Máquina](#6-máquina) | `operativa` ⇄ `fuera_de_servicio` | `EstadoMaquina` |

---

## 1. Incidencia

Problema reportado sobre una máquina. Puede requerir cero o más repuestos, que se consumen a través de una reparación correctiva.

```mermaid
stateDiagram-v2
    [*] --> abierta : reportar(máquina por QR/código, título, prioridad)<br/>[operario · mantenimiento · encargado]
    abierta --> en_reparacion : crear reparación correctiva<br/>[mantenimiento · encargado]
    en_reparacion --> en_reparacion : crear otra reparación correctiva
    en_reparacion --> resuelta : finalizar reparación con informe<br/>[mantenimiento · encargado]
    abierta --> abierta : adjuntar foto
    en_reparacion --> en_reparacion : adjuntar foto
    resuelta --> [*]
```

| Transición | Disparador | Condiciones | Efectos |
|---|---|---|---|
| `[*] → abierta` | `POST /incidencias` | La máquina existe (se identifica por su código QR o de barras) | Se guarda el **turno** derivado de la hora (mañana 06–14, tarde 14–22, noche 22–06). Correo a mantenimiento y encargados (RN-09). |
| `abierta → en_reparacion` | `POST /reparaciones` con `tipo=correctiva` | La incidencia existe y no está `resuelta` | Se crea la reparación en estado `abierta`. |
| `en_reparacion → resuelta` | `POST /reparaciones/{id}/finalizar` | La reparación está `abierta` y se carga el informe de resolución | Correo con el **informe de resolución** a encargados y gerencia (RN-09). |
| adjuntar foto (sin cambio de estado) | `POST /incidencias/{id}/fotos` | JPG o PNG válido, máximo 5 MB | Se guarda el adjunto. Si falla, se reintenta solo la foto, sin duplicar la incidencia. |

**Invariante:** una incidencia `resuelta` no admite nuevas reparaciones.

---

## 2. Reparación

Trabajo técnico. Puede ser **correctiva** (atiende una incidencia) o **preventiva** (mantenimiento planificado, admite reservas).

```mermaid
stateDiagram-v2
    [*] --> abierta : crear (correctiva con incidencia · preventiva)<br/>[mantenimiento · encargado]
    abierta --> abierta : registrar uso de repuesto (RN-01)
    abierta --> abierta : reservar repuestos (solo preventiva, RN-05)
    abierta --> finalizada : finalizar con informe<br/>[mantenimiento · encargado]
    finalizada --> [*]
```

| Transición | Condiciones | Efectos |
|---|---|---|
| `[*] → abierta` | Una reparación **correctiva** debe referir a una incidencia no resuelta | La incidencia pasa a `en_reparacion`. |
| registrar uso (sin cambio de estado) | La reparación está `abierta` y `cantidad ≤ stock disponible` (físico − reservado) | Descuenta el stock físico (RN-01) y registra la línea de uso y un movimiento `salida`. Correo de *cambio de parte* a encargados. Si queda en el umbral o por debajo, alerta (RN-02). |
| reservar (sin cambio de estado) | Reparación `preventiva` y `abierta`, con `cantidad ≤ stock disponible` | Ver [Reserva](#3-reserva). |
| `abierta → finalizada` | — | En **una sola transacción** (RN-10): consume las reservas activas, resuelve la incidencia asociada y guarda el informe. Correo a encargados y gerencia. |

**Invariante:** sobre una reparación `finalizada` no se registran usos ni reservas.

---

## 3. Reserva

Unidades de un repuesto apartadas para un mantenimiento preventivo planificado (RN-05). Mientras está activa, esas unidades **no cuentan como disponibles** para otra incidencia.

```mermaid
stateDiagram-v2
    [*] --> activa : reservar(repuesto, cantidad)<br/>[mantenimiento · encargado]
    activa --> consumida : se finaliza el mantenimiento preventivo (RN-10)
    activa --> liberada : liberar con motivo<br/>[solo encargado] (RN-05)
    consumida --> [*]
    liberada --> [*]
```

| Transición | Disparador | Condiciones | Efectos sobre el stock | Otros efectos |
|---|---|---|---|---|
| `[*] → activa` | `POST /reservas` | Reparación `preventiva` y `abierta`, `cantidad ≤ stock disponible` | `reservado += cantidad` | Movimiento `reserva`. Alerta de umbral si corresponde (el disponible baja). |
| `activa → consumida` | Finalizar la reparación preventiva | Reserva `activa` | `físico −= cantidad` y `reservado −= cantidad`, en la **misma transacción** | Movimiento `consumo` y línea de uso. |
| `activa → liberada` | `POST /reservas/{id}/liberar` | Usuario con rol **Encargado** (otro rol: 403), con un motivo | `reservado −= cantidad` | Movimiento `liberacion`. **Aviso inmediato** a encargados y mantenimiento sobre el impacto en lo planificado. |

**Invariantes (también como `CHECK` en la base):** `0 ≤ reservado ≤ físico`. Una reserva `consumida` o `liberada` no vuelve a `activa`.

---

## 4. Pedido de compra

Solicitud de reposición con grado de urgencia (`normal` | `urgente`). Materializa líneas de la lista de compras.

```mermaid
stateDiagram-v2
    [*] --> pendiente : crear pedido con urgencia<br/>[mantenimiento · encargado] (RN-03, RN-04)
    pendiente --> pendiente : delegar recepción<br/>[encargado] (RN-08)
    pendiente --> recibido : cargar recepción total y exacta<br/>[encargado o delegado] (RN-08)
    recibido --> verificado : verificar carga<br/>[encargado]
    verificado --> [*]
```

| Transición | Disparador | Condiciones | Efectos |
|---|---|---|---|
| `[*] → pendiente` | `POST /pedidos` | Si atiende requerimientos de la lista de compras: solo un **encargado**, sin repetidos y **cubriendo** la cantidad requerida de cada repuesto | Una línea por repuesto. Los requerimientos pasan a `atendido`. Correo `[URGENTE]`/`[NORMAL]` a **encargados y gerencia** (RN-04). |
| delegar (sin cambio de estado) | `POST /pedidos/{id}/delegar` | Pedido `pendiente`; el delegado tiene rol mantenimiento o encargado | Se registra el delegado y se le avisa por correo. |
| `pendiente → recibido` | `POST /pedidos/{id}/recepcion` | Lo carga un encargado o el delegado. La recepción es **total y exacta**: todas las líneas, sin repetidos ni repuestos ajenos, con la cantidad pedida | Por línea: `físico += cantidad`, ubicación y movimiento `entrada`. Si cargó un delegado, se avisa a los encargados para que supervisen. Todo se valida antes de escribir: si se rechaza, no se toca nada. |
| `recibido → verificado` | `POST /pedidos/{id}/verificar` | Rol encargado | Se guarda quién verificó y cuándo (supervisión, RN-08). |

**Decisión:** no hay recepción parcial. Si llega de menos, se rechaza la carga y lo faltante se cargaría como nuevo requerimiento de compra. Esto simplifica la trazabilidad pedido → recepción (RN-06).

---

## 5. Requerimiento de compra

Pedido puntual o de previsión (`especifico` | `prevision`) que el encargado suma a la lista de compras. La lista es una **vista derivada** que junta los repuestos bajo umbral y los requerimientos pendientes (decisión de cátedra 2).

```mermaid
stateDiagram-v2
    [*] --> pendiente : crear requerimiento<br/>[encargado]
    pendiente --> atendido : lo incluye un pedido de compra que lo cubre<br/>[encargado]
    atendido --> [*]
```

---

## 6. Máquina

```mermaid
stateDiagram-v2
    [*] --> operativa : alta con lista de repuestos<br/>[encargado] (RN-07)
    operativa --> fuera_de_servicio : incidencia que detiene la máquina
    fuera_de_servicio --> operativa : reparación finalizada
```

| Transición | Estado en el código |
|---|---|
| `[*] → operativa` | Implementada: `POST /maquinas` registra la máquina y la lista de repuestos a mantener en stock (RN-07). |
| `operativa ⇄ fuera_de_servicio` | **Modelada, no implementada.** El enum tiene el estado `fuera_de_servicio`, pero ninguna operación lo cambia. Propuesta: pasar a `fuera_de_servicio` al reportar una incidencia de prioridad `alta` y volver a `operativa` cuando se resuelven todas sus incidencias abiertas. |

---

## Relación entre máquinas

```mermaid
flowchart LR
    I[Incidencia abierta] -- crear reparación correctiva --> R[Reparación abierta]
    R -- implica --> I2[Incidencia en_reparacion]
    P[Reparación preventiva abierta] -- reservar --> RA[Reserva activa]
    RF[Reparación finalizada] -- implica --> IR[Incidencia resuelta]
    RF -- implica --> RC[Reserva consumida]
    LC[Lista de compras] -- encargado arma --> PC[Pedido pendiente]
    RQ[Requerimiento pendiente] -- lo cubre --> PC
    PC -- implica --> RQA[Requerimiento atendido]
    PC -- recepción --> PR[Pedido recibido] -- supervisión --> PV[Pedido verificado]
```
