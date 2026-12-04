# Diagramas de actividad y de secuencia

**Planta en orden · TCI S32 2026 · Documentación funcional (M1)**

Los diagramas de **actividad** muestran el proceso de negocio de punta a punta, con cada decisión que toma el sistema. Los de **secuencia** muestran cómo colaboran las capas del sistema para resolver un caso de uso: SPA, rutas FastAPI, servicio, repositorio, PostgreSQL y puertos de notificación. Los nombres de las operaciones son los de `backend/app/servicios.py`.

| # | Diagrama | Tipo | Casos de uso · reglas |
|---|---|---|---|
| A1 | [Registrar uso de repuesto](#a1-registrar-uso-de-repuesto) | Actividad | CU-03, CU-07 · RN-01, RN-02, RN-03, RN-05 |
| A2 | [Reportar incidencia hasta resolverla](#a2-de-la-incidencia-a-la-resolución) | Actividad | CU-02, CU-03, CU-12 |
| A3 | [Ciclo de compra](#a3-ciclo-de-compra) | Actividad | CU-07, CU-08, CU-09 · RN-02, RN-04, RN-08 |
| A4 | [Mantenimiento preventivo con reserva](#a4-mantenimiento-preventivo-con-reserva) | Actividad | CU-10, CU-11, CU-12 · RN-05, RN-10 |
| S1 | [Iniciar sesión y autorizar por rol](#s1-iniciar-sesión-y-autorizar-por-rol) | Secuencia | CU-01 |
| S2 | [Registrar uso de repuesto](#s2-registrar-uso-de-repuesto) | Secuencia | CU-03 · RN-01, RN-02, RN-09 |
| S3 | [Dos empleados y la última unidad](#s3-dos-empleados-y-la-última-unidad) | Secuencia | CU-03 · RN-01 · ADR 0001 |
| S4 | [Reportar incidencia con foto](#s4-reportar-incidencia-con-foto) | Secuencia | CU-02 · RN-09 |
| S5 | [Liberar reserva](#s5-liberar-reserva) | Secuencia | CU-11 · RN-05 |
| S6 | [Finalizar mantenimiento preventivo](#s6-finalizar-mantenimiento-preventivo) | Secuencia | CU-12 · RN-10 |
| S7 | [Recibir compra delegada](#s7-recibir-compra-delegada) | Secuencia | CU-09 · RN-08 |

---

## Actividad

### A1. Registrar uso de repuesto

```mermaid
flowchart TD
    A([Empleado en la máquina]) --> B[Escanea el código del repuesto]
    B --> C[Indica la cantidad usada]
    C --> D{¿Reparación abierta?}
    D -- No --> X1[/Rechazo 409: reparación finalizada/]
    D -- Sí --> E[Sistema bloquea la fila del repuesto]
    E --> F{¿cantidad ≤ disponible?<br/>disponible = físico − reservado}
    F -- No --> G[/Rechazo 409: stock insuficiente/]
    G --> H{¿Genera pedido de compra?}
    H -- Sí --> PC[[CU-07 Generar pedido de compra]]
    H -- No --> FIN1([Fin sin cambios])
    F -- Sí --> I[Descuenta stock físico]
    I --> J[Registra línea de uso y movimiento salida]
    J --> K[COMMIT]
    K --> L[Correo: cambio de parte a encargados]
    L --> M{¿disponible ≤ umbral?}
    M -- Sí --> N[Correo: alerta de umbral<br/>el repuesto entra en la lista de compras]
    M -- No --> FIN2([Fin])
    N --> FIN2
```

Las unidades reservadas no forman parte del disponible, así que el uso **no puede tomar** lo apartado para un preventivo (RN-05). Para liberarlas hace falta CU-11.

### A2. De la incidencia a la resolución

```mermaid
flowchart TD
    subgraph Operario
        A([Detecta un problema]) --> B[Escanea QR de la máquina]
        B --> C[Carga título, descripción y prioridad]
    end
    subgraph Sistema
        C --> D{¿Máquina registrada?}
        D -- No --> X[/404: código desconocido/]
        D -- Sí --> E[Crea incidencia abierta<br/>turno derivado de la hora]
        E --> F[Correo a mantenimiento y encargados]
    end
    subgraph Operario2[Operario]
        F --> G{¿Adjunta fotos?}
        G -- Sí --> H[Sube foto]
        H --> V{¿JPG/PNG válido ≤ 5 MB?}
        V -- No --> H2[Reintenta solo la foto]
        H2 --> H
        V -- Sí --> G
    end
    subgraph Mantenimiento
        G -- No --> I[Crea reparación correctiva]
        I --> J[Incidencia pasa a en_reparacion]
        J --> K{¿Necesita repuestos?}
        K -- Sí --> L[[A1 Registrar uso]]
        L --> K
        K -- No --> M[Finaliza con informe de resolución]
    end
    subgraph Sistema2[Sistema]
        M --> N[Reparación finalizada<br/>incidencia resuelta]
        N --> O[Correo: informe a encargados y gerencia]
        O --> FIN([Fin])
    end
```

### A3. Ciclo de compra

```mermaid
flowchart TD
    S1[Uso o reserva deja disponible ≤ umbral] --> LC
    S2[Encargado carga requerimiento<br/>específico o previsión] --> LC
    S3[Empleado sin stock<br/>CU-03 rechazado] --> PE
    LC[(Lista de compras<br/>vista derivada)] --> EN[Encargado arma el pedido]
    EN --> CUB{¿El pedido cubre<br/>los requerimientos?}
    CUB -- No --> R1[/409: no cubre/] --> EN
    CUB -- Sí --> PE[Pedido pendiente con urgencia]
    PE --> MAIL[Correo NORMAL o URGENTE<br/>a encargados y gerencia]
    MAIL --> DEL{¿Encargado delega<br/>la recepción?}
    DEL -- Sí --> D1[Asigna empleado y le avisa por correo]
    D1 --> LLEGA
    DEL -- No --> LLEGA[Llega la mercadería]
    LLEGA --> CARGA[Carga cantidades y ubicaciones]
    CARGA --> EXA{¿Total y exacta?}
    EXA -- No --> R2[/409 con diferencias<br/>no se carga nada/] --> CARGA
    EXA -- Sí --> ST[Suma stock físico, ubicación<br/>y movimientos entrada]
    ST --> REC[Pedido recibido]
    REC --> QUI{¿Cargó un delegado?}
    QUI -- Sí --> AV[Correo a encargados:<br/>pendiente de supervisión]
    AV --> VER
    QUI -- No --> VER[Encargado verifica]
    VER --> FIN([Pedido verificado])
```

### A4. Mantenimiento preventivo con reserva

```mermaid
flowchart TD
    A([Encargado planifica preventivo]) --> B[Crea reparación preventiva abierta]
    B --> C[Reserva repuestos]
    C --> D{¿cantidad ≤ disponible?}
    D -- No --> E[/409: stock insuficiente/] --> PC[[CU-07 Pedido de compra]]
    D -- Sí --> F[stock reservado += cantidad<br/>reserva activa]
    F --> G{¿Otra incidencia<br/>necesita esas unidades?}
    G -- No --> H[Llega la fecha del preventivo]
    G -- Sí --> I{¿Quien libera es encargado?}
    I -- No --> J[/403: solo un encargado libera/]
    I -- Sí --> K[Indica motivo]
    K --> L[stock reservado −= cantidad<br/>reserva liberada]
    L --> M[Aviso inmediato a encargados y mantenimiento:<br/>el preventivo pierde esas unidades]
    M --> N([Las unidades vuelven a estar disponibles])
    H --> O[Empleado finaliza con informe]
    O --> P[En una transacción:<br/>físico −= cant · reservado −= cant<br/>reserva consumida · reparación finalizada]
    P --> Q[Correo: informe de resolución]
    Q --> FIN([Fin])
```

---

## Secuencia

Participantes comunes:

- **SPA:** frontend React (`src/api.ts`). Llama a `/api/...` y Vite lo redirige al backend.
- **Ruta:** `backend/app/rutas/*.py`. Valida el esquema con Pydantic y el rol con `deps.requiere_rol`.
- **Servicios:** `backend/app/servicios.py`, donde viven las reglas de negocio.
- **Repo:** `backend/app/repositorios.py`. Las consultas con `bloquear=True` hacen `SELECT … FOR UPDATE`.
- **Notificador:** puerto de correo (`backend/app/notificaciones.py`). En Docker el adaptador es SMTP hacia Mailhog.

### S1. Iniciar sesión y autorizar por rol

```mermaid
sequenceDiagram
    autonumber
    actor U as Usuario
    participant SPA
    participant API as main.py
    participant S as Servicios
    participant DB as PostgreSQL
    U->>SPA: usuario y contraseña
    SPA->>API: POST /auth/login (form)
    API->>S: autenticar(usuario, password)
    S->>DB: SELECT usuario
    DB-->>S: usuario con hash
    alt credenciales válidas
        S-->>API: usuario + JWT (8 h, firmado con JWT_SECRET)
        API-->>SPA: 200 access_token y datos del usuario
        SPA->>SPA: guarda el token y muestra el menú del rol
    else inválidas
        S-->>API: CredencialesInvalidas
        API-->>SPA: 401 Usuario o contraseña incorrectos
    end
    Note over SPA,API: En cada pedido siguiente
    SPA->>API: GET o POST con Authorization Bearer
    API->>API: usuario_actual() decodifica el JWT<br/>requiere_rol() compara el rol
    alt rol no habilitado
        API-->>SPA: 403
    else token vencido
        API-->>SPA: 401 y la SPA vuelve al login
    end
```

### S2. Registrar uso de repuesto

```mermaid
sequenceDiagram
    autonumber
    actor E as Empleado
    participant SPA
    participant R as rutas/reparaciones
    participant S as Servicios
    participant RP as RepuestoRepo
    participant DB as PostgreSQL
    participant N as Notificador
    E->>SPA: escanea código y cantidad
    SPA->>R: POST /reparaciones/{id}/usos
    R->>R: requiere_rol(mantenimiento, encargado)
    R->>S: registrar_uso(id, datos, usuario)
    S->>DB: SELECT reparacion (debe estar abierta)
    S->>RP: por_codigo(codigo, bloquear=True)
    RP->>DB: SELECT … FOR UPDATE
    DB-->>RP: repuesto (fila bloqueada)
    alt cantidad > disponible
        S-->>R: StockInsuficiente
        R-->>SPA: 409 Stock insuficiente, podés generar un pedido
    else hay stock
        S->>S: stock_fisico −= cantidad
        S->>DB: INSERT linea_uso y movimiento salida
        S->>DB: COMMIT (libera el bloqueo)
        S->>N: enviar(encargados, Cambio de parte)
        opt disponible ≤ umbral
            S->>N: enviar(encargados, Alerta de umbral)
        end
        S-->>R: LineaUso
        R-->>SPA: 201
    end
```

Los correos se envían **después del `COMMIT`**: si la transacción falla no sale ningún aviso de algo que no ocurrió.

### S3. Dos empleados y la última unidad

Queda 1 unidad disponible y dos empleados la escanean al mismo tiempo (ver [ADR 0001](../adr/0001-concurrencia-del-stock.md)).

```mermaid
sequenceDiagram
    autonumber
    participant A as Transacción A
    participant DB as PostgreSQL
    participant B as Transacción B
    A->>DB: SELECT repuesto FOR UPDATE
    DB-->>A: stock_fisico=1 (fila bloqueada por A)
    B->>DB: SELECT repuesto FOR UPDATE
    Note over B,DB: B queda esperando el bloqueo
    A->>A: valida 1 ≤ 1
    A->>DB: UPDATE stock_fisico=0, INSERT uso
    A->>DB: COMMIT
    DB-->>B: stock_fisico=0 (dato fresco)
    B->>B: valida 1 ≤ 0, falla
    B->>DB: ROLLBACK
    Note over B: 409 Stock insuficiente<br/>el stock nunca queda negativo<br/>CHECK stock_fisico >= 0 como última barrera
```

### S4. Reportar incidencia con foto

```mermaid
sequenceDiagram
    autonumber
    actor O as Operario
    participant SPA
    participant R as rutas/incidencias
    participant S as Servicios
    participant DB as PostgreSQL
    participant FS as Volumen uploads
    participant N as Notificador
    O->>SPA: escanea QR de la máquina
    SPA->>R: GET /maquinas/codigo/{codigo}
    R-->>SPA: máquina
    O->>SPA: título, descripción, prioridad
    SPA->>R: POST /incidencias
    R->>S: crear_incidencia(datos, usuario)
    S->>S: turno_de(ahora)
    S->>DB: INSERT incidencia abierta y COMMIT
    S->>N: enviar(mantenimiento y encargados, Incidencia N)
    R-->>SPA: 201 incidencia
    loop por cada foto
        SPA->>R: POST /incidencias/{id}/fotos (multipart)
        R->>S: agregar_foto(id, bytes, tipo)
        S->>S: valida tipo, tamaño ≤ 5 MB y que sea imagen
        alt válida
            S->>FS: guarda archivo
            S->>DB: INSERT foto_incidencia
            R-->>SPA: 201
        else inválida
            R-->>SPA: 422 o 413
            Note over SPA: reintenta solo la foto<br/>la incidencia no se duplica
        end
    end
```

### S5. Liberar reserva

```mermaid
sequenceDiagram
    autonumber
    actor EN as Encargado
    participant SPA
    participant R as rutas/reparaciones
    participant S as Servicios
    participant DB as PostgreSQL
    participant N as Notificador
    EN->>SPA: libera reserva con motivo
    SPA->>R: POST /reservas/{id}/liberar
    R->>R: requiere_rol(encargado), si no 403
    R->>S: liberar_reserva(id, motivo, usuario)
    S->>S: usuario.rol == encargado (segunda barrera)
    S->>DB: SELECT reserva FOR UPDATE
    alt no está activa
        S-->>R: 409
    else activa
        S->>DB: SELECT repuesto FOR UPDATE
        S->>S: stock_reservado −= cantidad, estado liberada
        S->>DB: INSERT movimiento liberacion y COMMIT
        S->>N: enviar(encargados y mantenimiento, impacto en el preventivo)
        R-->>SPA: 200 reserva liberada
    end
```

### S6. Finalizar mantenimiento preventivo

```mermaid
sequenceDiagram
    autonumber
    actor E as Empleado
    participant SPA
    participant S as Servicios
    participant DB as PostgreSQL
    participant N as Notificador
    E->>SPA: finalizar con informe
    SPA->>S: POST /reparaciones/{id}/finalizar
    S->>DB: SELECT reparacion (abierta)
    S->>DB: SELECT reservas activas de la reparación
    loop por cada reserva activa
        S->>DB: SELECT repuesto FOR UPDATE
        S->>S: físico −= cant y reservado −= cant
        S->>S: reserva consumida
        S->>DB: INSERT linea_uso y movimiento consumo
    end
    S->>S: reparación finalizada, incidencia resuelta (si hay)
    S->>DB: COMMIT único (RN-10)
    Note over S,DB: si algo falla, ROLLBACK de todo<br/>nunca queda stock descontado con reserva activa
    S->>N: enviar(encargados y gerencia, Informe de resolución)
    S-->>SPA: 200
```

### S7. Recibir compra delegada

```mermaid
sequenceDiagram
    autonumber
    actor EN as Encargado
    actor M as Empleado delegado
    participant S as Servicios
    participant DB as PostgreSQL
    participant N as Notificador
    EN->>S: POST /pedidos/{id}/delegar (usuario_id)
    S->>DB: SELECT pedido FOR UPDATE (pendiente)
    S->>DB: delegado_a_id = M y COMMIT
    S->>N: enviar(M, Te delegaron la recepción)
    M->>S: POST /pedidos/{id}/recepcion (líneas con ubicación)
    S->>S: ¿es encargado o el delegado?, si no 403
    S->>S: compara recibido con pedido, línea por línea
    alt no es total y exacta
        S-->>M: 409 con las diferencias, sin escribir nada
    else coincide
        loop por línea
            S->>DB: SELECT repuesto FOR UPDATE
            S->>S: físico += cant, ubicación
            S->>DB: INSERT movimiento entrada (pedido N)
        end
        S->>DB: pedido recibido y COMMIT
        S->>N: enviar(encargados, pendiente de supervisión)
        S-->>M: 200
    end
    EN->>S: POST /pedidos/{id}/verificar
    S->>DB: pedido verificado y COMMIT
```
