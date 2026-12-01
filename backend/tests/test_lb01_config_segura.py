"""LB-01: la autenticación no admite configuración pública de demostración."""

from datetime import timedelta

import jwt
import pytest
from sqlmodel import Session, SQLModel, create_engine, select

from app.config import ConfiguracionInsegura, validar_jwt_secret, validar_seed_password
from app.models import Usuario, ahora
from app.seed import sembrar

# Valores que estuvieron versionados en el repo (públicos): no deben servir nunca más.
SECRETOS_PUBLICOS = [
    "solo-para-desarrollo-cambiar-en-produccion",
    "desarrollo-local-cambiar-este-secreto-en-produccion",
]


@pytest.mark.parametrize("secreto", SECRETOS_PUBLICOS)
def test_token_firmado_con_un_secreto_publico_anterior_responde_401(client, secreto):
    token = jwt.encode({"sub": "encargado", "exp": ahora() + timedelta(hours=1)}, secreto, "HS256")

    assert client.get("/me", headers={"Authorization": f"Bearer {token}"}).status_code == 401


@pytest.mark.parametrize("valor", [None, "", "corto", *SECRETOS_PUBLICOS])
def test_arranque_rechaza_jwt_secret_ausente_corto_o_publico(valor):
    with pytest.raises(ConfiguracionInsegura):
        validar_jwt_secret(valor)


def test_arranque_acepta_un_jwt_secret_propio():
    assert validar_jwt_secret("x" * 32) == "x" * 32


@pytest.mark.parametrize("valor", [None, "", "corta", "planta123"])
def test_seed_demo_rechaza_password_ausente_corta_o_publica(valor):
    with pytest.raises(ConfiguracionInsegura):
        validar_seed_password(valor)


@pytest.fixture
def base_vacia():
    engine = create_engine("sqlite://")
    SQLModel.metadata.create_all(engine)
    with Session(engine) as session:
        yield session


def test_sin_seed_demo_no_se_crean_usuarios(base_vacia):
    assert sembrar(base_vacia, demo=False, password=None) is False
    assert base_vacia.exec(select(Usuario)).first() is None


def test_seed_demo_con_password_publica_no_carga_nada(base_vacia):
    with pytest.raises(ConfiguracionInsegura):
        sembrar(base_vacia, demo=True, password="planta123")
    assert base_vacia.exec(select(Usuario)).first() is None


def test_seed_demo_con_password_propia_carga_usuarios(base_vacia):
    assert sembrar(base_vacia, demo=True, password="una-clave-de-demo-propia") is True
    assert base_vacia.exec(select(Usuario)).first() is not None
