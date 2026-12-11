"""CU-10, CU-11 y CU-12 — flujos de la especificación que test_rn05_reservas.py no cubre.

Trazabilidad con docs/spec/casos-de-uso.md:
- CU-10, precondición: solo se reserva para un preventivo *abierto*.
- CU-11, E2: una reserva ya *consumida* no se libera.
- CU-12, paso 3: el informe de resolución del preventivo llega a encargados y gerencia (RN-09).
- CU-12, E1: una reparación ya finalizada no se finaliza de nuevo ni descuenta stock dos veces.
"""

from tests.conftest import como


def preventivo_con_reserva(planta, fisico=5, reservado=4):
    repuesto = planta.repuesto(fisico=fisico, umbral=0)
    preventivo = planta.preventivo()
    reserva = planta.reservar(preventivo["id"], repuesto["id"], reservado)
    return repuesto, preventivo, reserva


def finalizar(client, reparacion_id, informe="Preventivo ejecutado"):
    return client.post(f"/reparaciones/{reparacion_id}/finalizar", headers=como("mantenimiento"),
                       json={"informe": informe})


def test_cu10_no_se_reserva_para_un_preventivo_ya_finalizado(planta, client):
    repuesto, preventivo, _ = preventivo_con_reserva(planta, fisico=5, reservado=1)
    finalizar(client, preventivo["id"])

    r = client.post("/reservas", headers=como("encargado"),
                    json={"reparacion_id": preventivo["id"], "repuesto_id": repuesto["id"], "cantidad": 1})

    assert r.status_code == 409
    assert planta.stock(repuesto["id"])["stock_reservado"] == 0


def test_cu11_una_reserva_consumida_no_se_puede_liberar(planta, client):
    repuesto, preventivo, reserva = preventivo_con_reserva(planta)
    finalizar(client, preventivo["id"])

    r = client.post(f"/reservas/{reserva['id']}/liberar", headers=como("encargado"), json={"motivo": "x"})

    assert r.status_code == 409
    stock = planta.stock(repuesto["id"])
    assert (stock["stock_fisico"], stock["stock_reservado"]) == (1, 0)


def test_cu12_el_informe_del_preventivo_va_a_encargados_y_gerencia(planta, client, correos):
    _, preventivo, _ = preventivo_con_reserva(planta)

    r = finalizar(client, preventivo["id"], informe="Cambio de rodamientos")

    assert r.status_code == 200
    assert r.json()["estado"] == "finalizada"
    aviso = correos.enviados[-1]
    assert aviso.asunto == f"Informe de resolución · reparación #{preventivo['id']}"
    assert "Cambio de rodamientos" in aviso.cuerpo
    assert set(aviso.destinatarios) == {"encargado@planta.local", "gerencia@planta.local"}


def test_cu12_finalizar_dos_veces_se_rechaza_y_no_descuenta_de_nuevo(planta, client, correos):
    repuesto, preventivo, _ = preventivo_con_reserva(planta, fisico=5, reservado=4)
    assert finalizar(client, preventivo["id"]).status_code == 200
    enviados = len(correos.enviados)

    r = finalizar(client, preventivo["id"], informe="Otra vez")

    assert r.status_code == 409
    stock = planta.stock(repuesto["id"])
    assert (stock["stock_fisico"], stock["stock_reservado"]) == (1, 0)
    tipos = [m["tipo"] for m in client.get(f"/repuestos/{repuesto['id']}/movimientos", headers=como("gerencia")).json()]
    assert tipos == ["entrada", "reserva", "consumo"]
    assert len(correos.enviados) == enviados  # no se reenvía el informe
