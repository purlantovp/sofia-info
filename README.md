# Sofia City Time Machine

A **prototype**, not a production environmental digital twin. Explore a synthetic
48-hour dataset for eight Sofia locations with a MapLibre map, heat layer and
15-minute replay. The readings are generated in memory on API startup; they are
not Pulse.eco data and must not be used for environmental or health decisions.

## Run locally

Requires .NET 9 SDK and Node.js 24.

```sh
dotnet run --project backend --no-launch-profile --urls http://localhost:5000
# In a second terminal:
cd frontend
npm ci
npm run dev
```

Open the Vite URL (normally http://localhost:5173). The development server
proxies `/api` to port 5000. The basemap and tiles are fetched from
`demotiles.maplibre.org` and require internet access; the demo tile service is
not a production basemap provider.

Alternatively, run `docker compose up --build` and open http://localhost:8080.

## API

All timestamps are UTC ISO 8601. Available data is regenerated relative to API
startup; `/api/v1/metrics` returns the current inclusive range and units.

* `GET /api/v1/sensors` lists synthetic sensor locations.
* `GET /api/v1/metrics` lists metrics and the available time range.
* `GET /api/v1/measurements?metric=pm25&from=...&to=...` returns readings;
  `from` and `to` are optional and inclusive.
* `GET /api/v1/replay?metric=pm25&at=...` returns a frame at or before `at`,
  rounded down to a 15-minute boundary. Out-of-range timestamps are rejected.

Supported metrics are `pm25`, `pm10`, `noise`, and `temperature`. Playback
advances one 15-minute frame per second at 1×; the other speeds multiply that
rate. The heat layer is a visualization of weighted points, not a scientifically
validated interpolation.

## Verification

```sh
dotnet build backend/backend.csproj
python3 -m unittest discover -s tests -v
cd frontend && npm ci && npm run lint && npm run build
```

## Roadmap and limitations

This prototype has no persistence, real ingestion, or historical data. Before
production, add a documented Pulse.eco connector with rate limits, retries,
backfills and provenance; a plugin contract for other sources; PostgreSQL/
TimescaleDB hypertables, geospatial indexes, migrations and rollups; and
bounded, indexed, paginated APIs. Add validated AQI and noise calculations,
traffic/weather correlation, comparison modes, coverage and anomaly detection,
and integration, performance and security testing against realistic volumes.
The current in-memory implementation is not designed for billion-row datasets.
Use a properly licensed, production-grade map tile provider and add deployment
observability, authentication and operational controls as needed.
