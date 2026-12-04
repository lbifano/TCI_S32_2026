# ADR 0002 — Modelo de reservas para el mantenimiento preventivo

- **Estado:** aceptada
- **Fecha:** 2026-12-04
- **Autor:** Sergio Maldonado (21352), responsable de CU-10, CU-11 y CU-12
- **Reglas involucradas:** RN-05 (lo reservado no se usa en otra incidencia; liberar exige Encargado y aviso inmediato), RN-10 (ejecutar el preventivo descuenta el físico y consume la reserva), RN-02 (alerta de umbral), RN-06 (trazabilidad)
- **Relacionada con:** [ADR 0001](0001-concurrencia-del-stock.md) (concurrencia en el descuento de stock)

## Contexto

El mantenimiento preventivo se planifica con anticipación y necesita que los repuestos estén en la planta el día que se ejecuta. Si entre la planificación y la ejecución alguien usa esas unidades en una reparación correctiva, el preventivo se cae o se posterga. El dominio pide tres cosas:

1. Lo reservado **no puede usarse en otra incidencia** (RN-05).
2. **Solo un Encargado** puede liberar una reserva, y el cambio se **avisa de inmediato** porque afecta lo planificado (RN-05).
3. Al ejecutar el preventivo, el físico se descuenta y la reserva se da por consumida **en la misma operación** (RN-10).

Hay que decidir cómo se representa una reserva, cómo se consume y cómo se protege la liberación.

## Opciones consideradas

### Representación de lo reservado

| Opción | Descripción | Problema |
|---|---|---|
| A. Mover unidades a una ubicación "reservado" | La reserva saca unidades del físico y las pone en otro lugar lógico | El stock físico deja de reflejar lo que hay en el pañol; la ubicación real del repuesto se pierde; liberar implica "devolver" stock que nunca se movió |
| B. Calcular lo reservado sumando las reservas activas | `reservado = SUM(reserva.cantidad WHERE estado = activa)` en cada consulta | Cada validación de stock necesita una agregación; bloquear la fila del repuesto ya no alcanza para serializar, habría que bloquear también las reservas |
| **C. Contador `stock_reservado` en el repuesto más la entidad `Reserva`** (elegida) | El repuesto guarda `stock_fisico` y `stock_reservado`; el disponible es `físico − reservado`. Cada reserva es una fila con su estado, quién la creó y, si se liberó, quién y por qué | Hay un dato redundante (el contador) que tiene que mantenerse igual a la suma de reservas activas |

### Consumo al ejecutar el preventivo

| Opción | Problema |
|---|---|
| Que el técnico registre los usos a mano y después alguien libere la reserva | Dos pasos: si falla o se olvida el segundo, las unidades quedan reservadas para siempre o se descuentan dos veces |
| **Consumir las reservas activas dentro de `finalizar_reparacion`** (elegida) | Ninguno relevante: es exactamente lo que pide RN-10 |

### Control de la liberación

| Opción | Problema |
|---|---|
| Ocultar el botón en el frontend | No protege nada: la API se puede llamar directamente |
| **Validar el rol en la ruta y otra vez en el servicio** (elegida) | Un control duplicado, deliberado |

## Decisión

**1. Contador más entidad (opción C).** `Repuesto` tiene `stock_fisico` y `stock_reservado`, y la propiedad `stock_disponible = stock_fisico − stock_reservado`. Toda validación de uso compara contra el **disponible**, nunca contra el físico; así lo reservado queda fuera del alcance de cualquier otra incidencia sin lógica especial (RN-05). `Reserva` conserva el historial: reparación, repuesto, cantidad, estado (`activa`, `consumida`, `liberada`), creador, liberador y motivo.

**2. Invariantes en la base.** Además de la validación en el servicio, PostgreSQL exige:

```sql
CHECK (stock_reservado >= 0 AND stock_reservado <= stock_fisico)  -- ck_repuesto_reservado_valido
CHECK (cantidad >= 1)                                             -- ck_reserva_cantidad
```

Si un error de programación intentara reservar más de lo que hay, la transacción falla en lugar de dejar un estado imposible.

**3. Solo se reserva para preventivos abiertos.** `crear_reserva` rechaza con `409` una reparación correctiva o finalizada. Una correctiva usa el stock en el momento; reservar no tiene sentido ahí.

**4. Transiciones con bloqueo.** Crear, liberar y consumir toman la fila del repuesto con `SELECT … FOR UPDATE`, igual que el uso de repuestos (ADR 0001). `liberar_reserva` también bloquea la fila de la reserva, y `finalizar_reparacion` bloquea las reservas activas del preventivo. Así una reserva no se libera y se consume a la vez, ni se libera dos veces.

**5. Consumo atómico (RN-10).** `finalizar_reparacion` recorre las reservas activas y, por cada una, en **una sola transacción** con el cierre de la reparación:

- `stock_fisico −= cantidad` y `stock_reservado −= cantidad` (el disponible no cambia, porque esas unidades ya no lo integraban);
- la reserva pasa a `consumida`;
- se registran una `LineaUso` y un movimiento `consumo` con referencia `reserva:{id}` (RN-06).

Recién después del `COMMIT` se manda el correo con el informe. Si algo falla, no queda ni la reparación cerrada con reservas activas ni stock descontado con la reparación abierta.

**6. Liberación protegida y avisada (RN-05).**

- La ruta exige la dependencia `ENCARGADO` y el servicio vuelve a comprobar `usuario.rol == encargado`. Cualquier otro rol recibe `403` y la reserva sigue `activa`.
- El motivo es obligatorio y queda guardado en la reserva junto con quién la liberó.
- Se registra un movimiento `liberacion` y, tras el `COMMIT`, se avisa a **encargados y mantenimiento** qué preventivo se quedó sin esas unidades.
- Una reserva `consumida` o `liberada` no vuelve a `activa`; liberarla de nuevo da `409`.

## Consecuencias

- **Positivas:**
  - Las consultas de stock son lecturas directas de una fila, sin agregaciones, y el bloqueo de esa fila serializa todo lo que toca al repuesto: usos, reservas, liberaciones y recepciones.
  - El físico sigue representando lo que hay en el pañol; la reserva es un compromiso, no un movimiento de mercadería.
  - El ciclo completo queda trazado en los movimientos: `entrada → reserva → consumo` o `entrada → reserva → liberacion`.
  - Un preventivo no puede cerrarse dejando reservas colgadas.
- **Negativas:**
  - `stock_reservado` es redundante con la suma de reservas activas. Solo lo modifican `crear_reserva`, `liberar_reserva` y `finalizar_reparacion`; cualquier operación nueva que toque reservas tiene que mantenerlo.
  - La reserva consume todo lo reservado al finalizar. Si en el preventivo se usaron menos unidades, hoy no hay forma de devolver la diferencia en la misma operación: habría que ingresarlas como stock nuevo. Un consumo parcial queda como mejora posible.
  - Las reservas no vencen. Si un preventivo se abandona sin finalizarlo, un encargado tiene que liberar sus reservas a mano.
  - El disponible baja al reservar, así que una reserva grande puede disparar la alerta de umbral (RN-02) aunque las unidades sigan físicamente en la planta. Es intencional: lo que importa es lo que se puede usar.

## Verificación

`backend/tests/test_rn05_reservas.py` cubre la decisión:

| Test | Qué demuestra |
|---|---|
| `test_unidades_reservadas_no_se_pueden_usar_en_otra_incidencia` | Con 5 físicas y 4 reservadas, una correctiva puede usar 1 pero no 2 |
| `test_no_se_puede_reservar_mas_que_el_disponible` | Reservar por encima del disponible da `409` |
| `test_solo_se_reserva_para_mantenimiento_preventivo` | Reservar para una correctiva da `409` |
| `test_liberar_sin_rol_encargado_se_rechaza_y_la_reserva_sigue_activa` | Mantenimiento, operario y gerencia reciben `403` y lo reservado no cambia |
| `test_encargado_libera_la_reserva_y_se_avisa_de_inmediato` | La liberación devuelve el disponible y manda el aviso a encargados y mantenimiento |
| `test_una_reserva_liberada_no_se_libera_dos_veces` | La segunda liberación da `409` |
| `test_rn10_ejecutar_preventivo_descuenta_fisico_y_consume_la_reserva` | Al finalizar: físico 5 → 1, reservado 4 → 0, reserva `consumida` y movimientos `entrada, reserva, consumo` |

Diagramas relacionados: máquina de estados de [Reserva](../spec/maquinas-de-estado.md#3-reserva), actividad [A4](../spec/actividad-y-secuencia.md#a4-mantenimiento-preventivo-con-reserva) y secuencias [S5](../spec/actividad-y-secuencia.md#s5-liberar-reserva) y [S6](../spec/actividad-y-secuencia.md#s6-finalizar-mantenimiento-preventivo).
