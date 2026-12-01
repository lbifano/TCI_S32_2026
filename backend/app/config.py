import os

DATABASE_URL = os.getenv("DATABASE_URL", "postgresql+psycopg://planta:planta@localhost:5432/planta")
UPLOAD_DIR = os.getenv("UPLOAD_DIR", "./uploads")
PLANTA_TZ = os.getenv("PLANTA_TZ", "America/Argentina/Buenos_Aires")
CORS_ORIGINS = os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",")


class ConfiguracionInsegura(RuntimeError):
    """La configuración del entorno usa valores ausentes o públicos (LB-01)."""


# Valores que estuvieron versionados en el repositorio: son públicos y no se aceptan.
SECRETOS_PUBLICOS = {
    "solo-para-desarrollo-cambiar-en-produccion",
    "desarrollo-local-cambiar-este-secreto-en-produccion",
}
PASSWORDS_PUBLICAS = {"planta123"}


def validar_jwt_secret(valor: str | None) -> str:
    if not valor or len(valor) < 32 or valor in SECRETOS_PUBLICOS:
        raise ConfiguracionInsegura(
            "JWT_SECRET debe definirse en el entorno, con al menos 32 caracteres y sin valores de ejemplo "
            "(ver .env.example)"
        )
    return valor


def validar_seed_password(valor: str | None) -> str:
    if not valor or len(valor) < 8 or valor in PASSWORDS_PUBLICAS:
        raise ConfiguracionInsegura(
            "SEED_PASSWORD debe definirse con al menos 8 caracteres y sin valores de ejemplo para cargar la demo"
        )
    return valor


# Autenticación: sin JWT_SECRET propio la aplicación no arranca.
JWT_SECRET = validar_jwt_secret(os.getenv("JWT_SECRET"))
JWT_HORAS = int(os.getenv("JWT_HORAS", "8"))
PBKDF2_ITERACIONES = int(os.getenv("PBKDF2_ITERACIONES", "600000"))
# Usuarios de demostración: solo se cargan con SEED_DEMO=true y una SEED_PASSWORD propia.
SEED_DEMO = os.getenv("SEED_DEMO", "false").lower() == "true"
SEED_PASSWORD = os.getenv("SEED_PASSWORD")

# Notificaciones (RN-09): "log" (adaptador falso) o "smtp" (Mailhog o un servidor real).
NOTIFICADOR = os.getenv("NOTIFICADOR", "log")
SMTP_HOST = os.getenv("SMTP_HOST", "localhost")
SMTP_PORT = int(os.getenv("SMTP_PORT", "1025"))
SMTP_REMITENTE = os.getenv("SMTP_REMITENTE", "planta-en-orden@planta.local")
