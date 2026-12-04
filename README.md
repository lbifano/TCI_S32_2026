# 🌱 TCI_S32_2026

> **Trabajo de Campo Integrador · Desarrollo de Software 2026 · Comisión S32 · UTN FR La Plata**

Este repo es la **base de operaciones** de tu TCI. Acá la cátedra va a publicar el **dominio**, la **spec** y las **actividades**. Tu equipo **no trabaja acá**: hace un **fork** de este repo y labura en el suyo, recibiendo las actualizaciones de acá al toque.

---

## 👥 Equipo

| Legajo | Nombre | Email |
|---|---|---|
| — | Lautaro Bifano | bifanolautaro@frlp.utn.edu.ar |
| 21352 | Sergio Maldonado | maldonado.systems@gmail.com |

Guía de desarrollo y puesta en marcha: [`DESARROLLO.md`](DESARROLLO.md).
Manual de usuario: [`docs/manual/index.html`](docs/manual/index.html) · [PDF](docs/manual/manual-usuario.pdf).
Especificación funcional (casos de uso, máquinas de estado, actividad y secuencia): [`docs/spec/`](docs/spec/) · Arquitectura: [`docs/arquitectura.md`](docs/arquitectura.md).

---

## 👋 ¿De qué va esto?

Vas a construir, en equipo, **un sistema informático completo** (frontend + backend + base de datos + seguridad + pruebas) con impacto real en la comunidad. No es un TP más: es EL proyecto del cuatrimestre, y empieza hoy.

> Y sí: el encuadre da un poquito de cagazo. **Perfecto.** Es señal de que va en serio. Del cagazo se sale laburando — en equipo, con método, y paso a paso. Por algo arrancamos por **Git y GitHub**: la herramienta que te deja equivocarte sin romper nada.

---

## 🎯 Cómo arrancar (en 3 pasos)

Todo el detalle paso a paso **te llega por mail**. Acá va la versión corta:

1. **Formá tu equipo** (3–5 personas) y elegí al **primer representante (integrador)**.
2. El representante hace el **fork** de este repo → listo, tienen su repo grupal.
3. Cada integrante se registra en el **README del equipo** (legajo · nombre · email) por **Pull Request** con revisión de un compañero.

> 📬 **El detalle (fork, clone, `upstream`, TEAM_CHARTER, CONTRIBUTING, práctica de feature branch flow) está en el mail que te acaba de llegar.** No te saltes la lectura: es la que te prepara para el Multiple Choice del **lunes 31/08**.

---

## 🗂️ Estructura del repo (qué va a haber acá)

| Ruta | Qué es |
|---|---|
| `README.md` | Esta portada |
| `docs/dominio/` | El **dominio** del TCI (cuando la cátedra lo publique) |
| `docs/spec/` | La **spec** (requerimientos y criterios) |
| Actividades | Consignas y material de cada etapa |

> ⚠️ **Ojo:** esta estructura crece a medida que avanza el cuatrimestre. Mantené tu fork **al día** con:
>
> ```bash
> git pull upstream main
> ```

---

## 🔀 Una decisión de diseño (para que la tengas clara)

Trabajamos con **forks + `upstream`** (el flujo de colaboración real del open source):

```
   TÚ (cátedra) ──pushea──►  desasoftfrlptn/TCI_S32_2026   (este repo)
        ▲                            │
        │  solo recibís (pull)       ▼
        │                  cada equipo: TU_USUARIO/TCI_S32_2026  (tu fork)
```

- Los PR de tu equipo van **siempre al `main` de tu fork**, **nunca** acá.
- Este repo es de **dónde recibís**, no a dónde mandás.

> Es el mismo flujo que usan millones de proyectos open source. Aprendélo bien: no te va a servir solo para esta cursada.

---

## ✨ La filosofía detrás (en serio)

- **Leer se hace en casa; hacer se hace en equipo.** La actividad asincrónica ES lectura — no hay atajo.
- **La IA asiste, el humano dirige y revisa.** Un PR bien revisado es el control de calidad que la IA no reemplaza.
- **Equivocarse es parte del método.** Por eso Git te deja volver atrás. La madurez está en revisar, corregir y seguir.
- **El respeto se construye en el código y en la gente.** Contrato de equipo, review entre pares, y cero entregas al voleo.

---

## 🧩 Alcance académico

| Resultado de aprendizaje | Qué toca |
|---|---|
| **RA03** | Uso de herramientas de desarrollo (Git, GitHub) |
| **RA04** | Administración del seguimiento (PR, review) |
| **RA07** | Asistencia entre pares (revisión de código) |

*Comisión S32 · Desarrollo de Software 2026 · UTN FR La Plata · Aula invertida + TCI.*
