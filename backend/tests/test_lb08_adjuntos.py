"""LB-08: el adjunto se valida como imagen real y su fallo no obliga a repetir el reporte.

La incidencia y la foto son dos operaciones: si la foto falla, la incidencia ya creada conserva su ID
y se reintenta solo el adjunto, sin duplicar incidencia ni aviso.
"""

import io

import pytest
from PIL import Image

from app import servicios
from tests.conftest import como


def imagen(formato: str = "PNG", lado: int = 40) -> bytes:
    salida = io.BytesIO()
    Image.new("RGB", (lado, lado), "teal").save(salida, formato)
    return salida.getvalue()


@pytest.fixture
def incidencia(planta, client, correos, tmp_path, monkeypatch):
    monkeypatch.setattr(servicios, "UPLOAD_DIR", str(tmp_path))
    monkeypatch.setattr("app.rutas.incidencias.UPLOAD_DIR", str(tmp_path))
    planta.maquina()
    r = client.post("/incidencias", headers=como("operario"),
                    json={"maquina_codigo": "MAQ-1", "titulo": "Pérdida", "descripcion": "Gotea la bomba"})
    assert r.status_code == 201
    return r.json()


def subir(client, incidencia_id: int, contenido: bytes, tipo: str, nombre="foto"):
    return client.post(f"/incidencias/{incidencia_id}/fotos", headers=como("operario"),
                       files={"foto": (nombre, contenido, tipo)})


@pytest.mark.parametrize(
    "contenido, tipo",
    [
        (b"\x89PNG esto no es una imagen", "image/png"),  # cabecera PNG falsa
        (b"hola", "image/jpeg"),                         # texto declarado como JPG
        (imagen("JPEG"), "image/png"),                   # JPG declarado como PNG
        (imagen("GIF"), "image/png"),                    # formato no admitido
    ],
)
def test_archivo_que_no_es_una_imagen_valida_se_rechaza_sin_guardarse(client, incidencia, tmp_path, contenido, tipo):
    r = subir(client, incidencia["id"], contenido, tipo)

    assert r.status_code == 422
    assert client.get(f"/incidencias/{incidencia['id']}/fotos", headers=como("operario")).json() == []
    assert list(tmp_path.iterdir()) == []


def test_foto_demasiado_grande_se_rechaza(client, incidencia, monkeypatch):
    monkeypatch.setattr(servicios, "MAX_FOTO_BYTES", 100)

    r = subir(client, incidencia["id"], imagen(), "image/png")

    assert r.status_code == 413


def test_reintento_del_adjunto_no_duplica_incidencia_ni_aviso(client, correos, incidencia):
    avisos_iniciales = len(correos.enviados)

    assert subir(client, incidencia["id"], b"corrupta", "image/png").status_code == 422
    r = subir(client, incidencia["id"], imagen("JPEG"), "image/jpeg")

    assert r.status_code == 201
    assert len(client.get("/incidencias", headers=como("operario")).json()) == 1
    assert len(correos.enviados) == avisos_iniciales
    fotos = client.get(f"/incidencias/{incidencia['id']}/fotos", headers=como("encargado")).json()
    assert [f["id"] for f in fotos] == [r.json()["id"]]


def test_foto_valida_es_recuperable_con_sesion(client, incidencia):
    contenido = imagen()
    foto = subir(client, incidencia["id"], contenido, "image/png").json()

    r = client.get(f"/fotos/{foto['id']}", headers=como("gerencia"))

    assert r.status_code == 200
    assert r.content == contenido
    assert r.headers["content-type"] == "image/png"
    assert client.get(f"/fotos/{foto['id']}").status_code == 401
