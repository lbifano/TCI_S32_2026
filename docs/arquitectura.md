# Arquitectura

**Planta en orden · TCI S32 2026 · Documentación técnica**

Este documento describe cómo está construido el sistema y **por qué**. Las decisiones con alternativas evaluadas se registran como ADR en [`adr/`](adr/). Los casos de uso y las máquinas de estado están en [`spec/`](spec/).

---

## 1. Requisitos que guían la arquitectura

| Requisito (`dominio.md` §6) | Cómo lo atiende la arquitectura |
|---|---|
| Arquitectura **multicapa** justificada | Backend en capas rutas → servicios → repositorios → modelos ([§4](#4-backend-capas)). |
| **Mobile-first** y tableros en PC | SPA React responsive: barra inferior y escáner en el celular, barra lateral y tableros en la PC. |
| **Reconocimiento** por QR, código de barras y foto | Escaneo en el navegador con `@zxing/browser`, y puerto `Reconocedor` en el backend para leer códigos de una foto ([§5](#5-puertos-y-adaptadores)). |
| **Integrado al correo** | Puerto `Notificador` con adaptadores `log`, `smtp` y memoria ([§5](#5-puertos-y-adaptadores)). |
| **Seguridad**: autenticación y autorización por rol | JWT, `requiere_rol` por endpoint, chequeos de negocio en el servicio ([§7](#7-seguridad)). |
| **Portabilidad**: entorno reproducible | `docker compose up` levanta todo. CI sobre base vacía ([§8](#8-despliegue)). |
| **Respuestas rápidas** | Bloqueo por fila (no por tabla), índices en las claves foráneas más consultadas y búsqueda de repuestos en una sola consulta. |
| **Consistencia del stock** (RN-01, RN-05, RN-10) | `SELECT … FOR UPDATE` y `CHECK` en la base ([ADR 0001](adr/0001-concurrencia-del-stock.md), [ADR 0003](adr/0003-modelo-de-reservas.md)). |
| **Producto que crece** | Contrato OpenAPI versionado, servicios sin dependencias de infraestructura y adaptadores intercambiables. |

---

## 2. Contexto

```mermaid
flowchart LR
    OP([Operario<br/>celular])
    MA([Mantenimiento<br/>celular])
    EN([Encargado<br/>PC y celular])
    GE([Gerencia<br/>PC])
    SYS[[Planta en orden]]
    MAIL[(Servidor de correo<br/>Mailhog en desarrollo)]
    OP -- reporta incidencias, escanea máquinas --> SYS
    MA -- usa, ingresa y reserva repuestos --> SYS
    EN -- compras, recepción, liberaciones, altas --> SYS
    GE -- consulta tableros --> SYS
    SYS -- notificaciones RN-09 --> MAIL
    MAIL -. correos .-> EN & GE & MA
```

**Fuera del sistema:** proveedores y logística externa (decisión de cátedra), gestión de personal y turnos, devoluciones y ajustes por conteo físico.

---

## 3. Contenedores

```mermaid
flowchart TB
    subgraph Navegador
        SPA[SPA React 19 + TypeScript<br/>Tailwind · zxing]
    end
    subgraph Docker[docker compose]
        FE[frontend<br/>Vite dev server :5173<br/>proxy /api]
        BE[backend<br/>FastAPI + uvicorn :8000<br/>Alembic al arrancar]
        DB[(db<br/>PostgreSQL 16)]
        UP[(volumen uploads<br/>fotos de incidencias)]
        MH[mailhog<br/>SMTP :1025 · web :8025]
        PR[prism · perfil mock<br/>:4010]
    end
    C[(contrato/openapi.json)]
    SPA -- HTTPS/HTTP --> FE
    FE -- /api/* --> BE
    FE -. API_URL=prism .-> PR
    BE -- SQL psycopg --> DB
    BE -- archivos --> UP
    BE -- SMTP --> MH
    C -- genera --> PR
    BE -- exporta --> C
```

| Contenedor | Tecnología | Responsabilidad |
|---|---|---|
| `frontend` | React 19, TypeScript, Vite 6, Tailwind 4, pnpm | Interfaz para celular y PC. Hace de proxy de `/api` hacia el backend, así el navegador no necesita CORS. |
| `backend` | Python 3.12, FastAPI, SQLModel, Alembic, uv | API REST, reglas de negocio, autenticación y notificaciones. Al arrancar aplica las migraciones y, si corresponde, el seed. |
| `db` | PostgreSQL 16 | Persistencia. Bloqueos por fila y restricciones `CHECK`. |
| `mailhog` | Mailhog | Bandeja de correo de desarrollo (RN-09) en http://localhost:8025. |
| `prism` | Stoplight Prism (perfil `mock`) | Mock de la API generado del contrato, para trabajar el frontend sin backend. |

---

## 4. Backend: capas

```mermaid
flowchart TB
    subgraph Presentación
        M[main.py<br/>app, /auth/login, /health,<br/>manejo de ErrorDominio]
        RT[rutas/*.py<br/>repuestos · maquinas · incidencias<br/>reparaciones · pedidos]
        SC[schemas.py<br/>DTOs Pydantic de entrada y salida]
        DP[deps.py<br/>inyección: sesión, servicios,<br/>usuario_actual, requiere_rol]
    end
    subgraph Dominio[Servicio · reglas de negocio]
        SV[servicios.py<br/>RN-01 a RN-10, transacciones,<br/>errores de dominio]
        TU[turnos.py]
    end
    subgraph Puertos
        NT[notificaciones.py<br/>Notificador]
        RC[reconocimiento.py<br/>Reconocedor]
    end
    subgraph Datos
        RP[repositorios.py<br/>consultas y bloqueos]
        MD[models.py<br/>tablas SQLModel, enums, CHECK]
        AL[alembic/versions<br/>migraciones]
    end
    RT --> DP --> SV
    RT --> SC
    SV --> RP --> MD
    SV --> NT
    SV --> RC
    SV --> TU
    AL -. versiona .-> MD
```

| Capa | Puede usar | No debe |
|---|---|---|
| **Rutas** | Esquemas, `deps`, servicios | Tener reglas de negocio o hacer consultas SQL. |
| **Servicios** | Repositorios, modelos, puertos | Conocer HTTP: lanza errores de dominio (`StockInsuficiente`, `SinPermiso`, …) que `main.py` traduce a 409, 403 o 404. |
| **Repositorios** | Sesión SQLModel | Decidir reglas; solo consultan y bloquean filas. |
| **Modelos** | — | Depender de capas superiores. |

**Por qué así:**
- Las reglas se testean **sin HTTP** y sin depender de la base real (SQLite en memoria en los tests rápidos, PostgreSQL en el CI).
- La **transacción** la controla el servicio: cada caso de uso es un único `COMMIT`, que es lo que exige RN-10.
- Cambiar la base o el canal de notificación no toca las reglas.

**Alternativa descartada:** poner la lógica en las rutas (un "fat controller"). Es más corto al principio, pero mezcla HTTP con reglas, duplica validaciones entre endpoints y no permite reutilizar una operación (por ejemplo, el consumo de reservas) desde otro caso de uso.

---

## 5. Puertos y adaptadores

El servicio depende de **interfaces** (`typing.Protocol`), no de implementaciones. `deps.py` elige el adaptador según la configuración.

```mermaid
classDiagram
    class Notificador {
        <<Protocol>>
        +enviar(destinatarios, asunto, cuerpo)
    }
    class NotificadorLog
    class NotificadorSMTP
    class NotificadorMemoria
    Notificador <|.. NotificadorLog : NOTIFICADOR=log
    Notificador <|.. NotificadorSMTP : NOTIFICADOR=smtp
    Notificador <|.. NotificadorMemoria : tests

    class Reconocedor {
        <<Protocol>>
        +codigos(foto) list~str~
    }
    class ReconocedorCodigos
    Reconocedor <|.. ReconocedorCodigos : zxing-cpp

    class Servicios
    Servicios --> Notificador
    Servicios --> Reconocedor
```

| Puerto | Adaptadores | Por qué |
|---|---|---|
| `Notificador` | `log` (por defecto), `smtp` (Mailhog en Docker), memoria (tests) | El dominio pide un adaptador falso por defecto: el correo real es un pozo de tiempo. Los tests verifican **qué** se notifica a **quién** sin servidor de correo. |
| `Reconocedor` | `ReconocedorCodigos`: lee QR y códigos de barras en la foto con zxing-cpp | El reconocimiento por aspecto (modelo de visión) se suma con otro adaptador sin tocar el servicio. |

Los correos se envían **después del `COMMIT`**, para no avisar de algo que se revirtió.

---

## 6. Modelo de datos

```mermaid
erDiagram
    USUARIO ||--o{ INCIDENCIA : reporta
    MAQUINA ||--o{ INCIDENCIA : tiene
    MAQUINA }o--o{ REPUESTO : "lista de repuestos (MAQUINAREPUESTO)"
    INCIDENCIA ||--o{ FOTOINCIDENCIA : adjunta
    INCIDENCIA |o--o{ REPARACION : "se atiende con"
    REPARACION ||--o{ LINEAUSO : consume
    REPARACION ||--o{ RESERVA : aparta
    REPUESTO ||--o{ LINEAUSO : "se usa en"
    REPUESTO ||--o{ RESERVA : "se reserva en"
    REPUESTO ||--o{ MOVIMIENTOSTOCK : registra
    PEDIDOCOMPRA ||--|{ LINEAPEDIDO : contiene
    REPUESTO ||--o{ LINEAPEDIDO : "se pide en"
    PEDIDOCOMPRA |o--o{ REQUERIMIENTOCOMPRA : atiende
    REPUESTO ||--o{ REQUERIMIENTOCOMPRA : "se requiere"

    USUARIO {
        int id PK
        string usuario UK
        string email
        enum rol
    }
    MAQUINA {
        int id PK
        string codigo UK
        string nombre
        string tipo
        enum estado
    }
    REPUESTO {
        int id PK
        string codigo UK
        string nombre
        int stock_fisico "CHECK >= 0"
        int stock_reservado "CHECK 0..stock_fisico"
        int umbral_minimo "CHECK >= 0"
        string ubicacion_codigo
    }
    INCIDENCIA {
        int id PK
        enum prioridad
        enum turno
        enum estado
        datetime reportada_en
    }
    REPARACION {
        int id PK
        enum tipo "correctiva o preventiva"
        enum estado
        string informe_resolucion
    }
    LINEAUSO {
        int id PK
        int cantidad "CHECK >= 1"
    }
    RESERVA {
        int id PK
        int cantidad "CHECK >= 1"
        enum estado
        string motivo_liberacion
    }
    PEDIDOCOMPRA {
        int id PK
        enum urgencia
        enum estado
        int delegado_a_id FK
    }
    LINEAPEDIDO {
        int id PK
        int cantidad "CHECK >= 1"
    }
    REQUERIMIENTOCOMPRA {
        int id PK
        enum origen "especifico o prevision"
        enum estado
        int cantidad
    }
    MOVIMIENTOSTOCK {
        int id PK
        enum tipo "entrada salida reserva liberacion consumo"
        int cantidad
        string referencia "reparacion:N pedido:N reserva:N"
        datetime fecha
    }
    FOTOINCIDENCIA {
        int id PK
        string archivo
    }
```

**Decisiones del modelo:**
- **`MovimientoStock` es inmutable** (solo inserciones). Junto con `LineaUso` y `LineaPedido` permite reconstruir la historia de cada repuesto (RN-06) sin guardar estados intermedios.
- **Stock disponible** = `stock_fisico − stock_reservado` se calcula, no se guarda: así no puede desincronizarse.
- **La lista de compras no es una tabla** (decisión de cátedra 2): es una consulta sobre los repuestos bajo umbral más los requerimientos pendientes.
- Las restricciones de cantidad y stock están **también en la base** (`CHECK`), no solo en Python.
- El esquema se versiona con **Alembic**. Cada cambio de modelo trae su migración, y el CI la corre sobre una base vacía.

---

## 7. Seguridad

| Aspecto | Implementación |
|---|---|
| Autenticación | `POST /auth/login` con usuario y contraseña. Las contraseñas se guardan con hash PBKDF2-SHA256 con sal. Devuelve un **JWT** que dura un turno (8 h). |
| Secreto | `JWT_SECRET` es **obligatorio**, de al menos 32 caracteres y sin valor por defecto: sin él, el backend no arranca. Se define en `.env`, que no se versiona. |
| Autorización | `requiere_rol(...)` por endpoint (`STOCK`, `REPORTE`, `ENCARGADO`, `SUPERVISION` en `deps.py`). |
| Autorización según los datos | Chequeos en el servicio que dependen del registro: solo el **delegado** o un encargado recibe un pedido, solo un encargado **libera reservas** o atiende requerimientos. |
| Matriz probada | `tests/test_lb07_matriz_http.py` recorre endpoints × roles y verifica 401/403. |
| Adjuntos | Solo JPG o PNG de 5 MB como máximo. Se valida que el contenido sea realmente una imagen del tipo declarado. |
| Usuarios demo | Solo se cargan con `SEED_DEMO=true`, sobre una base vacía y con una `SEED_PASSWORD` propia. |
| Cámara | `getUserMedia` exige contexto seguro: `localhost` en desarrollo y **HTTPS** en un despliegue accesible desde el celular. |

---

## 8. Despliegue

```mermaid
flowchart LR
    DEV[git clone] --> ENV[cp .env.example .env<br/>completar JWT_SECRET y SEED_PASSWORD]
    ENV --> UP[docker compose up -d --build]
    UP --> MIG[backend: alembic upgrade head]
    MIG --> SEED[seed si la base está vacía y SEED_DEMO=true]
    SEED --> RUN[uvicorn :8000 · Vite :5173 · Mailhog :8025]
```

- **Healthchecks:** el backend espera a que `db` esté sana (`pg_isready`). El chequeo del backend consulta `/health` y el del frontend, la página de Vite.
- **Producción:** el `Dockerfile` del backend corre sin `--reload`. Para acceder desde celulares hace falta HTTPS delante del frontend, por ejemplo con un proxy inverso y un certificado, por el requisito de la cámara.

---

## 9. Calidad: tests y CI

| Nivel | Herramienta | Qué cubre |
|---|---|---|
| Reglas de negocio | pytest + TestClient | RN-01 a RN-10, flujos completos, recepción exacta, cobertura de requerimientos, historia integral, adjuntos, escaneo. |
| Concurrencia y rollback | pytest contra **PostgreSQL** | Dos transacciones sobre la última unidad, rollback ante errores y la matriz HTTP de roles (`test_lb07_*`). |
| Contrato | `tests/test_contrato.py` | Falla si `contrato/openapi.json` quedó desactualizado respecto del código. |
| Frontend | Vitest + Testing Library | Pantallas principales, escáner y mantenimiento. |
| CI | GitHub Actions (`.github/workflows/ci.yml`) | En cada push a `main` y en cada PR: migraciones y seed sobre una base vacía, tests del backend en PostgreSQL, tests y build del frontend. |

---

## 10. Registro de decisiones

| Decisión | Alternativas | Dónde |
|---|---|---|
| Bloqueo pesimista y `CHECK` para el stock | Solo `CHECK`, versionado optimista | [ADR 0001](adr/0001-concurrencia-del-stock.md) |
| Reserva como contador `stock_reservado` más entidad `Reserva`, consumida al finalizar el preventivo | Mover unidades a una ubicación "reservado", sumar reservas activas en cada consulta | [ADR 0003](adr/0003-modelo-de-reservas.md) |
| Arquitectura en capas con servicio transaccional | Lógica en las rutas | [§4](#4-backend-capas) |
| Puertos y adaptadores para correo y reconocimiento | Llamar a SMTP o a la librería desde el servicio | [§5](#5-puertos-y-adaptadores) |
| Reconocimiento por código impreso; escaneo en vivo de máquina con alternativa por foto | Modelo de visión por apariencia, API de visión externa, decodificar solo en el navegador | [ADR 0002](adr/0002-reconocimiento-por-codigo-impreso.md) |
| Contrato primero (OpenAPI + Prism) | Integrar al final | [`DESARROLLO.md`](../DESARROLLO.md) |
| Recepción total y exacta, sin parciales | Recepción parcial con saldo pendiente | [Máquinas de estado §4](spec/maquinas-de-estado.md#4-pedido-de-compra) |
| Turno derivado de la hora del reporte | Turno cargado por el usuario | Decisión de cátedra 4 · `turnos.py` |
