"""LB-02: la recepción de un pedido es total y exacta.

Política: la recepción trae todas las líneas del pedido, cada repuesto una sola vez y con exactamente
la cantidad pedida. Cualquier diferencia se rechaza completa: el pedido sigue pendiente y no cambia
stock, ubicación ni movimientos.
"""

import pytest

from tests.conftest import como


@pytest.fixture
def pedido_ab(planta, client):
    """Pedido pendiente A=5 / B=3 sobre repuestos sin stock."""
    a = planta.repuesto("RP-A", fisico=0)["id"]
    b = planta.repuesto("RP-B", fisico=0)["id"]
    planta.repuesto("RP-C", fisico=0)
    r = client.post("/pedidos", headers=como("encargado"),
                    json={"lineas": [{"repuesto_id": a, "cantidad": 5}, {"repuesto_id": b, "cantidad": 3}]})
    assert r.status_code == 201, r.text
    return r.json(), a, b


def recibir(client, pedido_id: int, lineas: list[tuple[int, int]]):
    return client.post(f"/pedidos/{pedido_id}/recepcion", headers=como("encargado"),
                       json={"lineas": [{"repuesto_id": rid, "cantidad": c, "ubicacion_codigo": "Z-09-09"}
                                        for rid, c in lineas]})


def assert_sin_cambios(planta, client, pedido_id: int, repuestos: list[int]):
    assert client.get(f"/pedidos/{pedido_id}", headers=como("encargado")).json()["estado"] == "pendiente"
    for rid in repuestos:
        stock = planta.stock(rid)
        assert (stock["stock_fisico"], stock["ubicacion_codigo"]) == (0, None)
        assert client.get(f"/repuestos/{rid}/movimientos", headers=como("gerencia")).json() == []


@pytest.mark.parametrize(
    "caso, lineas",
    [
        ("falta una línea", lambda a, b, c: [(a, 5)]),
        ("cantidad de menos", lambda a, b, c: [(a, 4), (b, 3)]),
        ("cantidad de más", lambda a, b, c: [(a, 6), (b, 3)]),
        ("repuesto repetido", lambda a, b, c: [(a, 5), (b, 3), (a, 5)]),
        ("repuesto repetido que suma lo pedido", lambda a, b, c: [(a, 2), (a, 3), (b, 3)]),
        ("repuesto ajeno al pedido", lambda a, b, c: [(a, 5), (b, 3), (c, 1)]),
    ],
)
def test_recepcion_que_no_coincide_exactamente_se_rechaza_sin_efectos(planta, client, pedido_ab, caso, lineas):
    pedido, a, b = pedido_ab
    c = a + 2  # RP-C

    r = recibir(client, pedido["id"], lineas(a, b, c))

    assert r.status_code == 409, caso
    assert_sin_cambios(planta, client, pedido["id"], [a, b, c])


def test_recepcion_exacta_carga_todo_y_cierra_el_pedido(planta, client, pedido_ab):
    pedido, a, b = pedido_ab

    r = recibir(client, pedido["id"], [(b, 3), (a, 5)])  # el orden no importa

    assert r.status_code == 200, r.text
    assert r.json()["estado"] == "recibido"
    assert (planta.stock(a)["stock_fisico"], planta.stock(b)["stock_fisico"]) == (5, 3)
    assert recibir(client, pedido["id"], [(a, 5), (b, 3)]).status_code == 409


def test_lineas_repetidas_al_pedir_se_guardan_como_una_sola(planta, client):
    a = planta.repuesto("RP-A", fisico=0)["id"]

    r = client.post("/pedidos", headers=como("encargado"),
                    json={"lineas": [{"repuesto_id": a, "cantidad": 4}, {"repuesto_id": a, "cantidad": 3}]})

    assert r.status_code == 201
    assert [(l["repuesto_id"], l["cantidad"]) for l in r.json()["lineas"]] == [(a, 7)]
    assert recibir(client, r.json()["id"], [(a, 7)]).status_code == 200
