"""LB-06: reconocimiento por QR / código de barras reales en fotos, de repuestos y de máquinas.

Alcance: se reconoce el código visible en la foto. El reconocimiento de una pieza por su apariencia
(sin etiqueta) queda fuera del alcance (recorte pedido a la cátedra).
"""

import io

import pytest
import zxingcpp
from PIL import Image

from tests.conftest import como


def foto_con(texto: str, formato=zxingcpp.BarcodeFormat.QRCode) -> bytes:
    codigo = zxingcpp.create_barcode(texto, formato).to_image(scale=4)
    alto, ancho = codigo.shape[:2]
    lienzo = Image.new("RGB", (ancho + 160, alto + 160), "white")
    lienzo.paste(Image.frombytes("L", (ancho, alto), bytes(memoryview(codigo))), (80, 80))
    salida = io.BytesIO()
    lienzo.save(salida, "JPEG")
    return salida.getvalue()


def foto_sin_codigo() -> bytes:
    salida = io.BytesIO()
    Image.new("RGB", (240, 240), "gray").save(salida, "JPEG")
    return salida.getvalue()


def jpg_truncado() -> bytes:
    return foto_sin_codigo()[:200]


def reconocer(client, ruta: str, contenido: bytes):
    return client.post(ruta, headers=como("operario"), files={"foto": ("foto.jpg", contenido, "image/jpeg")})


@pytest.fixture
def datos(planta, client):
    planta.repuesto("RP-2048")
    client.post("/maquinas", headers=como("encargado"),
                json={"codigo": "MAQ-F04", "nombre": "Fraccionadora F-04", "tipo": "fraccionador"})


@pytest.mark.parametrize("formato", [zxingcpp.BarcodeFormat.QRCode, zxingcpp.BarcodeFormat.Code128])
def test_repuesto_por_qr_o_codigo_de_barras(client, datos, formato):
    r = reconocer(client, "/repuestos/reconocer", foto_con("RP-2048", formato))

    assert r.status_code == 200
    assert r.json()["codigo"] == "RP-2048"


@pytest.mark.parametrize("formato", [zxingcpp.BarcodeFormat.QRCode, zxingcpp.BarcodeFormat.Code128])
def test_maquina_por_qr_o_codigo_de_barras(client, datos, formato):
    r = reconocer(client, "/maquinas/reconocer", foto_con("MAQ-F04", formato))

    assert r.status_code == 200
    assert (r.json()["codigo"], r.json()["nombre"]) == ("MAQ-F04", "Fraccionadora F-04")


@pytest.mark.parametrize("ruta", ["/repuestos/reconocer", "/maquinas/reconocer"])
def test_codigo_desconocido_da_404_con_lo_leido(client, datos, ruta):
    r = reconocer(client, ruta, foto_con("NO-EXISTE"))

    assert r.status_code == 404
    assert "NO-EXISTE" in r.json()["detail"]


@pytest.mark.parametrize("ruta", ["/repuestos/reconocer", "/maquinas/reconocer"])
def test_foto_sin_codigo_da_404(client, datos, ruta):
    r = reconocer(client, ruta, foto_sin_codigo())

    assert r.status_code == 404
    assert "ningún código" in r.json()["detail"]


@pytest.mark.parametrize("ruta", ["/repuestos/reconocer", "/maquinas/reconocer"])
@pytest.mark.parametrize("contenido", [b"no soy una imagen", jpg_truncado()])
def test_archivo_invalido_o_corrupto_se_rechaza(client, datos, ruta, contenido):
    assert reconocer(client, ruta, contenido).status_code == 409


def test_codigo_de_maquina_en_foto_de_repuesto_no_se_confunde(client, datos):
    r = reconocer(client, "/repuestos/reconocer", foto_con("MAQ-F04"))

    assert r.status_code == 404
