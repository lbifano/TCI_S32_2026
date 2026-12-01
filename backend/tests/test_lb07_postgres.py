"""LB-07: garantías transaccionales contra PostgreSQL real.

Cada request usa su propia sesión (como en producción) y las operaciones concurrentes corren en hilos
separados. Para que la competencia sea real y no casual, `_movimiento` (que se ejecuta con los locks
tomados y antes del commit) espera un momento: la segunda transacción llega mientras la primera
todavía tiene el lock.

Solo corre con TEST_DATABASE_URL (SQLite ignora FOR UPDATE).
"""

import threading
import time

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session

from app.db import get_session
from app.deps import get_notificador
from app.main import app
from app.servicios import Servicios
from tests.conftest import TEST_DATABASE_URL, Planta, como

pytestmark = pytest.mark.skipif(not TEST_DATABASE_URL, reason="requiere PostgreSQL (TEST_DATABASE_URL)")


@pytest.fixture
def client_pg(engine, session, correos):
    """Cliente con una sesión nueva por request; `session` ya cargó los usuarios."""

    def sesion_por_request():
        with Session(engine) as s:
            yield s

    app.dependency_overrides[get_session] = sesion_por_request
    app.dependency_overrides[get_notificador] = lambda: correos
    yield TestClient(app, raise_server_exceptions=False)
    app.dependency_overrides.clear()


@pytest.fixture
def planta_pg(client_pg):
    return Planta(client_pg)


@pytest.fixture
def lento(monkeypatch):
    """Mantiene los locks tomados un rato antes del commit para forzar la competencia."""
    original = Servicios._movimiento

    def movimiento_lento(self, *args, **kwargs):
        time.sleep(0.3)
        return original(self, *args, **kwargs)

    monkeypatch.setattr(Servicios, "_movimiento", movimiento_lento)


def en_paralelo(*llamadas):
    """Ejecuta las llamadas a la vez (cada una con su propio TestClient) y devuelve los status."""
    barrera = threading.Barrier(len(llamadas))
    resultados: list[int | None] = [None] * len(llamadas)

    def correr(i, llamada):
        cliente = TestClient(app, raise_server_exceptions=False)
        barrera.wait()
        resultados[i] = llamada(cliente).status_code

    hilos = [threading.Thread(target=correr, args=(i, ll)) for i, ll in enumerate(llamadas)]
    for h in hilos:
        h.start()
    for h in hilos:
        h.join(timeout=30)
    return sorted(resultados)


def movimientos(client, repuesto_id):
    return [m["tipo"] for m in client.get(f"/repuestos/{repuesto_id}/movimientos", headers=como("gerencia")).json()]


def test_ultima_unidad_disputada_por_dos_reparaciones(planta_pg, client_pg, lento):
    repuesto = planta_pg.repuesto(fisico=1, umbral=0)
    planta_pg.maquina()
    r1, r2 = planta_pg.reparacion_correctiva(), planta_pg.reparacion_correctiva()

    def usar(reparacion):
        return lambda c: c.post(f"/reparaciones/{reparacion['id']}/usos", headers=como("mantenimiento"),
                                json={"repuesto_codigo": "RP-1", "cantidad": 1})

    assert en_paralelo(usar(r1), usar(r2)) == [201, 409]
    assert planta_pg.stock(repuesto["id"])["stock_fisico"] == 0
    assert movimientos(client_pg, repuesto["id"]).count("salida") == 1


def test_doble_ejecucion_concurrente_del_preventivo(planta_pg, client_pg, lento):
    repuesto = planta_pg.repuesto(fisico=5, umbral=0)
    preventivo = planta_pg.preventivo()
    planta_pg.reservar(preventivo["id"], repuesto["id"], 4)

    def finalizar(c):
        return c.post(f"/reparaciones/{preventivo['id']}/finalizar", headers=como("mantenimiento"),
                      json={"informe": "Preventivo ejecutado"})

    assert en_paralelo(finalizar, finalizar) == [200, 409]
    stock = planta_pg.stock(repuesto["id"])
    assert (stock["stock_fisico"], stock["stock_reservado"]) == (1, 0)
    assert movimientos(client_pg, repuesto["id"]).count("consumo") == 1
    usos = client_pg.get(f"/reparaciones/{preventivo['id']}/usos", headers=como("gerencia")).json()
    assert [u["cantidad"] for u in usos] == [4]


def test_recepcion_simultanea_del_mismo_pedido(planta_pg, client_pg, lento):
    repuesto = planta_pg.repuesto(fisico=0)
    pedido = client_pg.post("/pedidos", headers=como("encargado"),
                            json={"lineas": [{"repuesto_id": repuesto["id"], "cantidad": 3}]}).json()

    def recibir(c):
        return c.post(f"/pedidos/{pedido['id']}/recepcion", headers=como("encargado"),
                      json={"lineas": [{"repuesto_id": repuesto["id"], "cantidad": 3, "ubicacion_codigo": "A-01-01"}]})

    assert en_paralelo(recibir, recibir) == [200, 409]
    assert planta_pg.stock(repuesto["id"])["stock_fisico"] == 3
    assert movimientos(client_pg, repuesto["id"]) == ["entrada"]


def test_fallo_intermedio_al_ejecutar_preventivo_no_deja_nada_a_medias(planta_pg, client_pg, monkeypatch):
    """Dos reservas: la primera se procesa y al registrar el movimiento de la segunda falla la DB."""
    a = planta_pg.repuesto("RP-A", fisico=5, umbral=0)
    b = planta_pg.repuesto("RP-B", fisico=5, umbral=0)
    preventivo = planta_pg.preventivo()
    planta_pg.reservar(preventivo["id"], a["id"], 2)
    planta_pg.reservar(preventivo["id"], b["id"], 3)

    original = Servicios._movimiento
    llamadas = []

    def falla_en_la_segunda(self, *args, **kwargs):
        llamadas.append(1)
        if len(llamadas) == 2:
            raise RuntimeError("falla simulada al guardar el movimiento")
        return original(self, *args, **kwargs)

    monkeypatch.setattr(Servicios, "_movimiento", falla_en_la_segunda)
    r = client_pg.post(f"/reparaciones/{preventivo['id']}/finalizar", headers=como("mantenimiento"),
                       json={"informe": "Preventivo ejecutado"})
    monkeypatch.setattr(Servicios, "_movimiento", original)

    assert r.status_code == 500
    for repuesto, reservado in ((a, 2), (b, 3)):
        stock = planta_pg.stock(repuesto["id"])
        assert (stock["stock_fisico"], stock["stock_reservado"]) == (5, reservado)
        assert "consumo" not in movimientos(client_pg, repuesto["id"])
    reservas = client_pg.get("/reservas", headers=como("gerencia")).json()
    assert {r["estado"] for r in reservas} == {"activa"}
    reparaciones = client_pg.get("/reparaciones", headers=como("gerencia")).json()
    assert [x["estado"] for x in reparaciones if x["id"] == preventivo["id"]] == ["abierta"]
    assert client_pg.get(f"/reparaciones/{preventivo['id']}/usos", headers=como("gerencia")).json() == []

    # Y después del fallo se puede ejecutar normalmente.
    r = client_pg.post(f"/reparaciones/{preventivo['id']}/finalizar", headers=como("mantenimiento"),
                       json={"informe": "Preventivo ejecutado"})
    assert r.status_code == 200
    assert planta_pg.stock(b["id"])["stock_fisico"] == 2
