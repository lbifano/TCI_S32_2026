"""LB-07: matriz HTTP de autorización y de cantidades inválidas.

Cada escritura se prueba con todos los roles que NO la tienen permitida (403) y sin sesión (401).
Gerencia no escribe en ningún endpoint de negocio.
"""

import pytest

from tests.conftest import como

ROLES = {"operario", "mantenimiento", "encargado", "gerencia"}
ENCARGADO = {"encargado"}
STOCK = {"mantenimiento", "encargado"}
REPORTE = {"operario", "mantenimiento", "encargado"}

ESCRITURAS = {
    "/maquinas": ENCARGADO,
    "/repuestos": ENCARGADO,
    "/requerimientos": ENCARGADO,
    "/reservas/1/liberar": ENCARGADO,
    "/pedidos/1/delegar": ENCARGADO,
    "/pedidos/1/verificar": ENCARGADO,
    "/reparaciones": STOCK,
    "/reparaciones/1/usos": STOCK,
    "/reparaciones/1/finalizar": STOCK,
    "/reservas": STOCK,
    "/repuestos/1/ingresos": STOCK,
    "/pedidos": STOCK,
    "/pedidos/1/recepcion": STOCK,
    "/incidencias": REPORTE,
    "/incidencias/1/fotos": REPORTE,
}

PROHIBIDOS = [(ruta, rol) for ruta, permitidos in ESCRITURAS.items() for rol in sorted(ROLES - permitidos)]


@pytest.mark.parametrize("ruta, rol", PROHIBIDOS)
def test_rol_sin_permiso_recibe_403(client, ruta, rol):
    assert client.post(ruta, headers=como(rol), json={}).status_code == 403


@pytest.mark.parametrize("ruta", ESCRITURAS)
def test_sin_sesion_recibe_401(client, ruta):
    assert client.post(ruta, json={}).status_code == 401


def test_gerencia_no_tiene_ninguna_escritura_de_negocio():
    assert all("gerencia" not in permitidos for permitidos in ESCRITURAS.values())


@pytest.mark.parametrize("cantidad", [0, -1, 1.5, None])
def test_uso_con_cantidad_invalida_responde_422_y_no_descuenta(planta, client, cantidad):
    repuesto = planta.repuesto(fisico=5)
    planta.maquina()
    reparacion = planta.reparacion_correctiva()

    r = planta.usar(reparacion["id"], "RP-1", cantidad)

    assert r.status_code == 422
    assert planta.stock(repuesto["id"])["stock_fisico"] == 5


@pytest.mark.parametrize("cantidad", [0, -1, 1.5])
def test_reserva_ingreso_y_pedido_rechazan_cantidades_invalidas(planta, client, cantidad):
    repuesto = planta.repuesto(fisico=5)
    preventivo = planta.preventivo()
    rid = repuesto["id"]

    pedidos = [
        ("/reservas", {"reparacion_id": preventivo["id"], "repuesto_id": rid, "cantidad": cantidad}),
        (f"/repuestos/{rid}/ingresos", {"cantidad": cantidad, "ubicacion_codigo": "A-01-01"}),
        ("/pedidos", {"lineas": [{"repuesto_id": rid, "cantidad": cantidad}]}),
    ]
    for ruta, cuerpo in pedidos:
        assert client.post(ruta, headers=como("encargado"), json=cuerpo).status_code == 422, ruta

    stock = planta.stock(rid)
    assert (stock["stock_fisico"], stock["stock_reservado"]) == (5, 0)
