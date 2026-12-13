var builder = WebApplication.CreateBuilder(args);
var app = builder.Build();

var sensors = new[]
{
    new Sensor("center", "Sofia Center", 42.6977, 23.3219),
    new Sensor("lozenets", "Lozenets", 42.6728, 23.3206),
    new Sensor("mladost", "Mladost", 42.6485, 23.3767),
    new Sensor("lyulin", "Lyulin", 42.7134, 23.2557),
    new Sensor("nadezhda", "Nadezhda", 42.7324, 23.3115),
    new Sensor("slatina", "Slatina", 42.6830, 23.3750),
    new Sensor("ovcha-kupel", "Ovcha Kupel", 42.6780, 23.2600),
    new Sensor("studentski", "Studentski Grad", 42.6500, 23.3450)
};
var metrics = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
{
    ["pm25"] = "µg/m³", ["pm10"] = "µg/m³", ["noise"] = "dB", ["temperature"] = "°C"
};
var now = DateTimeOffset.UtcNow;
var end = new DateTimeOffset(now.Year, now.Month, now.Day, now.Hour, now.Minute / 15 * 15, 0, TimeSpan.Zero);
var start = end.AddHours(-48);
var measurements = new List<Measurement>();
for (var time = start; time <= end; time = time.AddMinutes(15))
{
    for (var i = 0; i < sensors.Length; i++)
    {
        var hour = time.Hour + time.Minute / 60.0;
        var rush = Math.Exp(-Math.Pow((hour - 8) / 2, 2)) + Math.Exp(-Math.Pow((hour - 18) / 3, 2));
        var variation = Math.Sin((time - start).TotalHours / 4 + i);
        measurements.Add(new(sensors[i].Id, time, "pm25", Math.Round(13 + i * 1.4 + rush * 12 + variation * 3, 1), metrics["pm25"]));
        measurements.Add(new(sensors[i].Id, time, "pm10", Math.Round(22 + i * 1.8 + rush * 16 + variation * 4, 1), metrics["pm10"]));
        measurements.Add(new(sensors[i].Id, time, "noise", Math.Round(45 + i + rush * 15 + variation * 2, 1), metrics["noise"]));
        measurements.Add(new(sensors[i].Id, time, "temperature", Math.Round(14 + 6 * Math.Sin((hour - 8) * Math.PI / 12) + i * 0.2, 1), metrics["temperature"]));
    }
}

app.MapGet("/api/v1/sensors", () => Results.Ok(sensors));
app.MapGet("/api/v1/metrics", () => Results.Ok(new { metrics, start, end, source = "synthetic demo data" }));
app.MapGet("/api/v1/measurements", (string? metric, DateTimeOffset? from, DateTimeOffset? to) =>
{
    if (metric is null || !metrics.ContainsKey(metric))
        return Results.BadRequest("Choose a supported metric.");
    if (from is not null && to is not null && from > to)
        return Results.BadRequest("The start must not be after the end.");
    return Results.Ok(measurements.Where(m => m.MetricType.Equals(metric, StringComparison.OrdinalIgnoreCase)
        && (from is null || m.Timestamp >= from) && (to is null || m.Timestamp <= to)));
});
app.MapGet("/api/v1/replay", (string? metric, DateTimeOffset? at) =>
{
    if (metric is null || !metrics.ContainsKey(metric) || at is null)
        return Results.BadRequest("A supported metric and timestamp are required.");
    if (at < start || at > end)
        return Results.BadRequest("Timestamp is outside the available demo range.");
    var frame = start.AddMinutes(Math.Floor((at.Value - start).TotalMinutes / 15) * 15);
    return Results.Ok(new
    {
        timestamp = frame,
        points = from measurement in measurements
                 join sensor in sensors on measurement.SensorId equals sensor.Id
                 where measurement.Timestamp == frame && measurement.MetricType.Equals(metric, StringComparison.OrdinalIgnoreCase)
                 select new { sensor.Id, sensor.Name, sensor.Latitude, sensor.Longitude, measurement.Value, measurement.Unit }
    });
});

app.Run();

record Sensor(string Id, string Name, double Latitude, double Longitude);
record Measurement(string SensorId, DateTimeOffset Timestamp, string MetricType, double Value, string Unit);
