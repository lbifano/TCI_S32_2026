"""LB-03: un pedido solo atiende requerimientos que realmente cubre, y solo si lo crea un encargado.

Un rechazo deja todo como estaba: requerimientos pendientes, sin pedido, sin líneas y sin avisos.
"""

import pytest

from tests.conftest import como


def requerir(client, repuesto_id: int, cantidad: int) -> int:
    r = client.post("/requerimientos", headers=como("encargado"),
                    json={"repuesto_id": repuesto_id, "cantidad": cantidad, "origen": "especifico",
                          "motivo": "Para la reparación de la semana"})
    assert r.status_code == 201, r.text
    return r.json()["id"]


def pedir(client, lineas: list[tuple[int, int]], requerimientos: list[int], usuario="encargado"):
    return client.post("/pedidos", headers=como(usuario),
                       json={"lineas": [{"repuesto_id": rid, "cantidad": c} for rid, c in lineas],
                             "requerimiento_ids": requerimientos})


def pendientes(client) -> set[int]:
    lista = client.get("/lista-compras", headers=como("encargado")).json()
    return {i["requerimiento_id"] for i in lista if i["requerimiento_id"]}


@pytest.fixture
def ab(planta):
    """Dos repuestos con stock holgado: no aparecen en la lista por umbral."""
    return planta.repuesto("RP-A", fisico=20)["id"], planta.repuesto("RP-B", fisico=20)["id"]


def assert_sin_cambios(client, correos, requerimientos: list[int]):
    assert pendientes(client) == set(requerimientos)
    assert client.get("/pedidos", headers=como("encargado")).json() == []
    assert correos.enviados == []


def test_pedido_de_otro_repuesto_no_atiende_el_requerimiento(client, correos, ab):
    a, b = ab
    req = requerir(client, a, 4)
    correos.enviados.clear()

    r = pedir(client, [(b, 1)], [req])

    assert r.status_code == 409
    assert "no cubre" in r.json()["detail"]
    assert_sin_cambios(client, correos, [req])


def test_pedido_con_cantidad_insuficiente_no_atiende_el_requerimiento(client, correos, ab):
    a, _ = ab
    req = requerir(client, a, 4)
    correos.enviados.clear()

    r = pedir(client, [(a, 3)], [req])

    assert r.status_code == 409
    assert_sin_cambios(client, correos, [req])


def test_varios_requerimientos_del_mismo_repuesto_se_cubren_con_la_suma(client, correos, ab):
    a, _ = ab
    req1, req2 = requerir(client, a, 4), requerir(client, a, 3)
    correos.enviados.clear()

    assert pedir(client, [(a, 5)], [req1, req2]).status_code == 409
    assert_sin_cambios(client, correos, [req1, req2])

    r = pedir(client, [(a, 4), (a, 3)], [req1, req2])
    assert r.status_code == 201, r.text
    assert pendientes(client) == set()


def test_ids_de_requerimiento_repetidos_se_rechazan(client, correos, ab):
    a, _ = ab
    req = requerir(client, a, 4)
    correos.enviados.clear()

    r = pedir(client, [(a, 8)], [req, req])

    assert r.status_code == 409
    assert "repetido" in r.json()["detail"]
    assert_sin_cambios(client, correos, [req])


def test_mantenimiento_no_puede_atender_requerimientos_del_encargado(client, correos, ab):
    a, _ = ab
    req = requerir(client, a, 4)
    correos.enviados.clear()

    r = pedir(client, [(a, 4)], [req], usuario="mantenimiento")

    assert r.status_code == 403
    assert_sin_cambios(client, correos, [req])


def test_mantenimiento_sigue_pudiendo_pedir_un_faltante_sin_requerimientos(client, ab):
    a, _ = ab
    assert pedir(client, [(a, 2)], [], usuario="mantenimiento").status_code == 201


def test_pedido_que_cubre_de_mas_atiende_el_requerimiento(client, ab):
    a, b = ab
    req = requerir(client, a, 4)

    r = pedir(client, [(a, 6), (b, 1)], [req])

    assert r.status_code == 201, r.text
    assert pendientes(client) == set()
