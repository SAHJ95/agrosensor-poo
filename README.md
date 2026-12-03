# 🌱 AgroSensor-POO

Backend orientado a objetos (Node.js + Express) que **ingesta por MQTT** eventos de sensores IoT de un invernadero agroindustrial de Santander, los **procesa polimórficamente** aplicando reglas por cultivo (**patrón Strategy**), **notifica alertas** a varios canales (**patrón Observer**) y los **persiste en MySQL (XAMPP)** mediante **Prisma ORM**, con jerarquía de excepciones y reintentos con backoff exponencial.

> Curso Programación Orientada a Objetos (PTC306) · Ingeniería de Telecomunicaciones · UTS · 2026
> Metodología: Aprendizaje Basado en Problemas (ABP)

---

## 1. Requisitos (Windows)

| Programa | Versión | Para qué |
|---|---|---|
| [XAMPP](https://www.apachefriends.org/es/) | 8.x | MySQL/MariaDB (puerto 3306) y phpMyAdmin |
| [Node.js](https://nodejs.org) | 20 LTS o superior | ejecutar el backend |
| [Git](https://git-scm.com) | cualquiera | clonar / subir a GitHub |
| Visual Studio Code + Postman (opcional) | | editar y probar |

## 2. Paso a paso de instalación

**Paso 1 – Encender MySQL.** Abra el *XAMPP Control Panel* y pulse **Start** en *Apache* y *MySQL* (ambos en verde).

**Paso 2 – Crear la base de datos.** Entre a <http://localhost/phpmyadmin> → pestaña **Importar** → *Seleccionar archivo* → `database/agrosensor.sql` → **Importar**. Se crea la BD `agrosensor` con las tablas `sensores`, `eventos` y `alertas` y 10 sensores de ejemplo.

> Alternativa con Prisma: con la BD `agrosensor` vacía creada, ejecute `npx prisma db push`.

**Paso 3 – Descargar el proyecto e instalar dependencias** (PowerShell en la carpeta del proyecto):

```powershell
git clone https://github.com/<su-usuario>/agrosensor-poo.git
cd agrosensor-poo
npm install          # instala dependencias y ejecuta "prisma generate"
copy .env.example .env
```

El `.env` ya trae la configuración por defecto de XAMPP (`root` sin contraseña, puerto 3306). Si su MySQL tiene contraseña, cámbiela en `DB_PASSWORD` y en `DATABASE_URL`.

**Paso 4 – Levantar el backend** (incluye su propio broker MQTT Aedes en el puerto 1883):

```powershell
npm start
```

Debe ver:
```
🗄️  [MySQL] Conectado a localhost:3306/agrosensor
🛰️  [BROKER] Aedes MQTT escuchando en mqtt://0.0.0.0:1883
🚀 [HTTP] API REST en http://localhost:3000  ·  Swagger: http://localhost:3000/api-docs
📡 [MQTT] Conectado a mqtt://localhost:1883 · suscrito a 'agrosensor/+/+/+' (QoS 1)
```

**Paso 5 – Encender los ESP32 simulados** (en **otra** terminal):

```powershell
npm run simulador            # 10 sensores, una lectura cada 2 s, con picos aleatorios
npm run simulador:fallas     # además envía eventos malformados (JSON roto, tipo desconocido, humedad 150 %)
npm run historico            # carga 3 días de lecturas horarias para probar las agregaciones
```

**Paso 6 – Probar la API** en el navegador, Postman o Swagger (<http://localhost:3000/api-docs>):

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/salud` | estado de MySQL, broker y métricas |
| GET | `/api/eventos?sensor=CAC-TEMP-01&desde=2026-12-01&hasta=2026-12-02&limite=20` | histórico |
| POST | `/api/eventos` | ingesta por HTTP `{"sensor":"CAC-TEMP-01","cultivo":"cacao","tipo":"temperatura","valor":36.5}` |
| GET | `/api/alertas?nivel=CRITICA` | alertas emitidas |
| GET | `/api/sensores` | sensores registrados |
| GET | `/api/sensores/CAC-TEMP-01/agregado?ventana=1h` | promedio/mín/máx por hora (`1h`), día (`1d`) o semana (`1w`) |
| GET | `/api/cultivos` | estrategia vigente y umbrales |
| PUT | `/api/cultivos/cacao/estrategia` | cambio en caliente `{"estrategia":"vivero"}` |

**Paso 7 – Verificar en phpMyAdmin** que las tablas `eventos` y `alertas` se llenan. Las alertas también quedan en `logs/alertas.log`, `logs/correos.log` y `logs/webhook.log`.

**Paso 8 – Pruebas unitarias:**

```powershell
npm test     # 47 pruebas con Jest
```

### Demostraciones para la sustentación

1. **Polimorfismo:** con el simulador corriendo, cada tipo de evento se valida y describe con su propia clase (ver consola).
2. **Strategy en caliente:** `POST` humedad_suelo = 55 en cacao → ALERTA; `PUT /api/cultivos/cacao/estrategia {"estrategia":"hortalizas"}`; repetir el `POST` → NORMAL.
3. **Observer:** cada alerta llega a log, correo y webhook; para Discord real, ponga la URL del webhook en `WEBHOOK_URL`.
4. **Excepciones:** `npm run simulador:fallas` → `EventoMalFormado` y `ValidacionRangoFallida` sin que el servidor se caiga.
5. **Resiliencia de BD:** pulse **Stop** en MySQL de XAMPP, envíe un evento crítico → 4 reintentos (200/400/800/1600 ms), la alerta sale igual y el evento queda en cola; pulse **Start** → en ≤10 s se guarda solo.
6. **Resiliencia del broker:** con `BROKER_EMBEBIDO=false` y un broker externo (p. ej. Mosquitto), deténgalo y vea la reconexión con backoff 1 s, 2 s, 4 s, 8 s…

## 3. Arquitectura

```
ESP32 (simulados) ──MQTT──► Broker Aedes :1883 ──► ServicioIngestaMQTT ──► FabricaEventos ──► ServicioProcesamiento
                                                                                                │   │   │
                                                       GestorEstrategias (Strategy) ◄───────────┘   │   └──► SujetoAlertas (Observer) ──► Log / Correo / Webhook
                                                                                                    ▼
Postman / Swagger ──HTTP :3000──► Middleware ──► Rutas/Controladores ──► ServicioConsulta ──► RepositorioPrisma ──► MySQL (XAMPP)
```

Ver `docs/diagrama_arquitectura.png` y `docs/diagrama_clases.png`.

## 4. Estructura

```
src/
 ├─ modelo/
 │   ├─ eventos/        EventoSensor ► EventoAmbiental/EventoSuelo ► 7 clases concretas · FabricaEventos
 │   ├─ estrategias/    EstrategiaValidacion ► Cacao/Hortalizas/Vivero · GestorEstrategias
 │   ├─ observadores/   SujetoAlertas · ObservadorLog/Correo/Webhook
 │   └─ excepciones/    AgroSensorError ► EventoMalFormado, ValidacionRangoFallida, BrokerDesconectado, PersistenciaFallida
 ├─ servicios/          ServicioIngestaMQTT, ServicioProcesamiento, ServicioNotificacion, ServicioConsulta
 ├─ repositorios/       RepositorioPrisma (mapeo objeto-relacional)
 ├─ controladores/ rutas/ middleware/   API REST (vista)
 ├─ utils/reintentos.js backoff exponencial
 └─ docs/openapi.json
simulador/              esp32-simulado.js · cargar-historico.js
database/agrosensor.sql script para phpMyAdmin
prisma/schema.prisma    esquema ORM
tests/                  pruebas Jest
```

## 5. Principios SOLID aplicados

- **S** – cada servicio tiene una única responsabilidad (ingesta, procesamiento, notificación, consulta, persistencia).
- **O** – se agrega un sensor nuevo con `fabrica.registrar("uv", EventoRadiacionUV)` sin modificar código existente.
- **L** – cualquier `EstrategiaValidacion` u `ObservadorAlerta` puede sustituir a otra.
- **I** – interfaces pequeñas: `evaluar(evento)` y `actualizar(alerta)`.
- **D** – los servicios reciben el repositorio y el notificador por constructor (en las pruebas se inyectan dobles).

## 6. Solución de problemas

| Síntoma | Solución |
|---|---|
| `[MySQL] Sin conexión` | MySQL apagado en XAMPP, o contraseña distinta en `.env` |
| `EADDRINUSE :1883` | ya hay un Mosquitto corriendo: ponga `BROKER_EMBEBIDO=false` |
| `EADDRINUSE :3000` | cambie `PORT` en `.env` |
| `Table 'agrosensor.eventos' doesn't exist` | repita el paso 2 |
| `@prisma/client did not initialize` | ejecute `npx prisma generate` |

> Las fechas se guardan en UTC (estándar de Prisma); la API convierte las agregaciones a la hora local del servidor.
