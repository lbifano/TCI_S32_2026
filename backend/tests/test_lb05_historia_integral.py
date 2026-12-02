"""LB-05: historia integral del repuesto (RN-06): cuándo se pidió, cuándo se recibió y dónde se usó.

Incluye pedidos pendientes, con fecha, autor y referencias, sin inventar movimientos de stock por comprar.
"""

from tests.conftest import como


def historia(client, repuesto_id: int) -> list[dict]:
    r = client.get(f"/repuestos/{repuesto_id}/historia", headers=como("gerencia"))
    assert r.status_code == 200, r.text
    return r.json()


def test_pedido_pendiente_aparece_en_la_historia_sin_mover_stock(planta, client):
    repuesto = planta.repuesto(fisico=0)
    pedido = client.post("/pedidos", headers=como("mantenimiento"),
                         json={"urgencia": "urgente", "lineas": [{"repuesto_id": repuesto["id"], "cantidad": 5}]}).json()

    eventos = historia(client, repuesto["id"])

    assert [(e["tipo"], e["cantidad"], e["pedido_id"]) for e in eventos] == [("pedido", 5, pedido["id"])]
    assert eventos[0]["usuario"] == "Mantenimiento de demostración"
    assert eventos[0]["fecha"]
    assert "pendiente" in eventos[0]["detalle"] and "urgente" in eventos[0]["detalle"]
    assert client.get(f"/repuestos/{repuesto['id']}/movimientos", headers=como("gerencia")).json() == []
    assert planta.stock(repuesto["id"])["stock_fisico"] == 0


def test_historia_completa_pedido_recepcion_verificacion_y_uso(planta, client):
    repuesto = planta.repuesto(fisico=0)
    planta.maquina("MAQ-1")
    pedido = client.post("/pedidos", headers=como("encargado"),
                         json={"lineas": [{"repuesto_id": repuesto["id"], "cantidad": 3}]}).json()
    client.post(f"/pedidos/{pedido['id']}/recepcion", headers=como("encargado"),
                json={"lineas": [{"repuesto_id": repuesto["id"], "cantidad": 3, "ubicacion_codigo": "A-01-01"}]})
    client.post(f"/pedidos/{pedido['id']}/verificar", headers=como("encargado"))
    reparacion = planta.reparacion_correctiva("MAQ-1")
    assert planta.usar(reparacion["id"], "RP-1", 2).status_code == 201

    eventos = historia(client, repuesto["id"])

    assert [e["tipo"] for e in eventos] == ["pedido", "entrada", "verificacion", "salida"]
    pedido_ev, entrada, verificacion, salida = eventos
    assert pedido_ev["pedido_id"] == entrada["pedido_id"] == verificacion["pedido_id"] == pedido["id"]
    assert "recibido" in entrada["detalle"].lower()
    assert all(e["usuario"] == "Encargado de demostración" for e in (pedido_ev, entrada, verificacion))
    assert (salida["cantidad"], salida["reparacion_id"], salida["maquina"]) == (2, reparacion["id"], "MAQ-1")
    assert salida["usuario"] == "Mantenimiento de demostración"
    fechas = [e["fecha"] for e in eventos]
    assert fechas == sorted(fechas)


def test_preventivo_reserva_y_consumo_quedan_ligados_a_su_reparacion(planta, client):
    repuesto = planta.repuesto(fisico=5)
    preventivo = planta.preventivo()
    planta.reservar(preventivo["id"], repuesto["id"], 2)
    client.post(f"/reparaciones/{preventivo['id']}/finalizar", headers=como("mantenimiento"), json={"informe": "ok"})

    eventos = historia(client, repuesto["id"])

    assert [(e["tipo"], e["reparacion_id"]) for e in eventos] == [
        ("entrada", None), ("reserva", preventivo["id"]), ("consumo", preventivo["id"])
    ]


def test_historia_de_repuesto_inexistente_da_404(client):
    assert client.get("/repuestos/999/historia", headers=como("gerencia")).status_code == 404
