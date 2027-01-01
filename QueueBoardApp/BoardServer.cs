using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.Json.Nodes;

namespace QueueBoardApp;

/// <summary>
/// Loopback-only embedded HTTP server serving Queueboard's web UI and native C# API.
/// </summary>
public sealed class BoardServer : IDisposable
{
    private readonly BoardStore _store;
    private readonly string _webDirectory;
    private readonly HttpListener _listener = new();
    private readonly CancellationTokenSource _cts = new();
    private Task? _loopTask;

    /// <summary>
    /// Creates a new loopback server instance bound to an available local port.
    /// </summary>
    public BoardServer(BoardStore store, string webDirectory)
    {
        _store = store;
        _webDirectory = webDirectory;
        Port = FindAvailablePort();
        BaseUrl = $"http://127.0.0.1:{Port}/";
        _listener.Prefixes.Add(BaseUrl);
    }

    /// <summary>
    /// Gets the assigned loopback port.
    /// </summary>
    public int Port { get; }

    /// <summary>
    /// Gets the base URL for the embedded web UI.
    /// </summary>
    public string BaseUrl { get; }

    /// <summary>
    /// Starts listening for loopback requests on a background task.
    /// </summary>
    public void Start()
    {
        _listener.Start();
        _loopTask = Task.Run(() => ListenLoopAsync(_cts.Token));
    }

    /// <summary>
    /// Stops the server and releases resources.
    /// </summary>
    public void Dispose()
    {
        _cts.Cancel();
        if (_listener.IsListening)
        {
            _listener.Stop();
        }

        _listener.Close();
        _cts.Dispose();
    }

    private static int FindAvailablePort()
    {
        using TcpListener probe = new(IPAddress.Loopback, 0);
        probe.Start();
        int port = ((IPEndPoint)probe.LocalEndpoint).Port;
        probe.Stop();
        return port;
    }

    private async Task ListenLoopAsync(CancellationToken token)
    {
        while (!token.IsCancellationRequested)
        {
            HttpListenerContext context;
            try
            {
                context = await _listener.GetContextAsync().ConfigureAwait(false);
            }
            catch (HttpListenerException)
            {
                break;
            }
            catch (ObjectDisposedException)
            {
                break;
            }

            _ = Task.Run(() => HandleRequestAsync(context));
        }
    }

    private async Task HandleRequestAsync(HttpListenerContext context)
    {
        HttpListenerRequest req = context.Request;
        HttpListenerResponse res = context.Response;
        string path = req.Url?.AbsolutePath ?? "/";

        try
        {
            if (req.HttpMethod == "GET")
            {
                if (path == "/api/board")
                {
                    JsonObject summary = _store.GetSummary();
                    string json = summary.ToJsonString();
                    string etag = $"\"{ComputeEtag(json)}\"";
                    if (req.Headers["If-None-Match"] == etag)
                    {
                        res.StatusCode = 304;
                        res.Headers["ETag"] = etag;
                        res.Headers["Cache-Control"] = "no-store";
                        res.Close();
                        return;
                    }

                    byte[] bytes = Encoding.UTF8.GetBytes(json);
                    res.StatusCode = 200;
                    res.ContentType = "application/json; charset=utf-8";
                    res.Headers["ETag"] = etag;
                    res.Headers["Cache-Control"] = "no-store";
                    res.ContentLength64 = bytes.Length;
                    await res.OutputStream.WriteAsync(bytes).ConfigureAwait(false);
                    res.Close();
                    return;
                }

                if (path == "/api/gemini")
                {
                    await WriteJsonAsync(res, 200, _store.GetGeminiStatus()).ConfigureAwait(false);
                    return;
                }

                if (path == "/api/codex")
                {
                    await WriteJsonAsync(res, 200, _store.GetCodexStatus()).ConfigureAwait(false);
                    return;
                }

                if (path == "/api/rooms")
                {
                    JsonObject roomsPayload = await _store.GetRoomsAsync().ConfigureAwait(false);
                    await WriteJsonAsync(res, 200, roomsPayload).ConfigureAwait(false);
                    return;
                }

                if (path == "/api/local-image")
                {
                    string rawRel = (req.QueryString["path"] ?? "").Trim().Trim('"', '\'');
                    string proj = (req.QueryString["project"] ?? "").Trim();
                    string dir = (req.QueryString["dir"] ?? "").Trim();
                    string? resolved = ResolveLocalImagePath(rawRel, proj, dir);
                    if (resolved == null || !File.Exists(resolved))
                    {
                        res.StatusCode = 404;
                        res.Close();
                        return;
                    }

                    string ext = Path.GetExtension(resolved).ToLowerInvariant();
                    string mime = ext switch
                    {
                        ".jpg" or ".jpeg" => "image/jpeg",
                        ".webp" => "image/webp",
                        ".gif" => "image/gif",
                        _ => "image/png"
                    };
                    byte[] imgBytes = await File.ReadAllBytesAsync(resolved).ConfigureAwait(false);
                    res.StatusCode = 200;
                    res.ContentType = mime;
                    res.Headers["Cache-Control"] = "public, max-age=30";
                    res.ContentLength64 = imgBytes.Length;
                    await res.OutputStream.WriteAsync(imgBytes).ConfigureAwait(false);
                    res.Close();
                    return;
                }

                if (path.StartsWith("/api/attachment/", StringComparison.Ordinal))
                {
                    string rest = path["/api/attachment/".Length..];
                    string[] segs = rest.Split('/', StringSplitOptions.RemoveEmptyEntries);
                    if (segs.Length == 2)
                    {
                        var found = _store.TryGetAttachmentFile(Uri.UnescapeDataString(segs[0]), Uri.UnescapeDataString(segs[1]));
                        if (found != null)
                        {
                            byte[] imgBytes = await File.ReadAllBytesAsync(found.Value.FilePath).ConfigureAwait(false);
                            res.StatusCode = 200;
                            res.ContentType = found.Value.Mime;
                            res.ContentLength64 = imgBytes.Length;
                            await res.OutputStream.WriteAsync(imgBytes).ConfigureAwait(false);
                            res.Close();
                            return;
                        }
                    }

                    res.StatusCode = 404;
                    res.Close();
                    return;
                }

                if (path.StartsWith("/api/card/", StringComparison.Ordinal))
                {
                    string cardId = path["/api/card/".Length..];
                    JsonObject? detail = _store.GetCardDetail(cardId);
                    if (detail == null)
                    {
                        await WriteJsonAsync(res, 404, new JsonObject { ["error"] = "카드를 찾을 수 없어요." }).ConfigureAwait(false);
                        return;
                    }

                    await WriteJsonAsync(res, 200, detail).ConfigureAwait(false);
                    return;
                }

                await ServeStaticAsync(res, path).ConfigureAwait(false);
                return;
            }

            if (req.HttpMethod == "POST")
            {
                if (path == "/api/open-local")
                {
                    using StreamReader openReader = new(req.InputStream, Encoding.UTF8);
                    string openRaw = await openReader.ReadToEndAsync().ConfigureAwait(false);
                    JsonObject openBody = JsonNode.Parse(openRaw) as JsonObject ?? new JsonObject();
                    string rawTarget = (openBody["path"]?.GetValue<string>() ?? "").Trim().Trim('"', '\'', ',', '.');
                    if (!string.IsNullOrWhiteSpace(rawTarget) && Path.IsPathRooted(rawTarget))
                    {
                        string full = Path.GetFullPath(rawTarget);
                        if (File.Exists(full) || Directory.Exists(full))
                        {
                            System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(full) { UseShellExecute = true });
                            await WriteJsonAsync(res, 200, new JsonObject { ["ok"] = true }).ConfigureAwait(false);
                            return;
                        }
                    }

                    await WriteJsonAsync(res, 404, new JsonObject { ["error"] = "경로를 찾을 수 없습니다." }).ConfigureAwait(false);
                    return;
                }
                string rawBody;
                using (StreamReader reader = new(req.InputStream, Encoding.UTF8))
                {
                    rawBody = await reader.ReadToEndAsync().ConfigureAwait(false);
                }

                JsonObject body = string.IsNullOrWhiteSpace(rawBody)
                    ? new JsonObject()
                    : JsonNode.Parse(rawBody)?.AsObject() ?? new JsonObject();

                if (path == "/api/attachment")
                {
                    await WriteJsonAsync(res, 200, _store.AddAttachment(body)).ConfigureAwait(false);
                    return;
                }

                if (path == "/api/project/browse")
                {
                    string? target = body["path"]?.GetValue<string>();
                    JsonObject browsed = _store.BrowseFolder(target);
                    await WriteJsonAsync(res, 200, browsed).ConfigureAwait(false);
                    return;
                }

                if (path == "/api/codex/login")
                {
                    await WriteJsonAsync(res, 200, _store.StartCliLogin("codex")).ConfigureAwait(false);
                    return;
                }

                if (path == "/api/gemini/login")
                {
                    await WriteJsonAsync(res, 200, _store.StartCliLogin("gemini")).ConfigureAwait(false);
                    return;
                }

                JsonObject updated = _store.ApplyAction(body);
                await WriteJsonAsync(res, 200, updated).ConfigureAwait(false);
                return;
            }

            res.StatusCode = 405;
            res.Close();
        }
        catch (ArgumentException ex)
        {
            await WriteJsonAsync(res, 400, new JsonObject { ["error"] = ex.Message }).ConfigureAwait(false);
        }
        catch (Exception ex)
        {
            await WriteJsonAsync(res, 500, new JsonObject { ["error"] = ex.Message }).ConfigureAwait(false);
        }
    }

    private async Task ServeStaticAsync(HttpListenerResponse res, string path)
    {
        string relative = path == "/" ? "index.html" : path.TrimStart('/');
        string fullPath = Path.GetFullPath(Path.Combine(_webDirectory, relative));
        if (!fullPath.StartsWith(Path.GetFullPath(_webDirectory), StringComparison.OrdinalIgnoreCase) || !File.Exists(fullPath))
        {
            res.StatusCode = 404;
            res.Close();
            return;
        }

        byte[] bytes = await File.ReadAllBytesAsync(fullPath).ConfigureAwait(false);
        res.StatusCode = 200;
        res.ContentType = GetMimeType(Path.GetExtension(fullPath));
        res.Headers["Cache-Control"] = "no-store";
        res.ContentLength64 = bytes.Length;
        await res.OutputStream.WriteAsync(bytes).ConfigureAwait(false);
        res.Close();
    }

    private static async Task WriteJsonAsync(HttpListenerResponse res, int statusCode, JsonObject payload)
    {
        byte[] bytes = Encoding.UTF8.GetBytes(payload.ToJsonString());
        res.StatusCode = statusCode;
        res.ContentType = "application/json; charset=utf-8";
        res.ContentLength64 = bytes.Length;
        await res.OutputStream.WriteAsync(bytes).ConfigureAwait(false);
        res.Close();
    }

    private static string? ResolveLocalImagePath(string rawRel, string proj, string extraDir = "")
    {
        if (string.IsNullOrWhiteSpace(rawRel)) return null;
        string ext = Path.GetExtension(rawRel).ToLowerInvariant();
        if (ext is not (".png" or ".jpg" or ".jpeg" or ".webp" or ".gif")) return null;

        string normalized = rawRel.Replace('/', Path.DirectorySeparatorChar);
        if (Path.IsPathRooted(normalized))
        {
            return File.Exists(normalized) ? Path.GetFullPath(normalized) : null;
        }

        List<string> candidates = new();
        if (!string.IsNullOrWhiteSpace(extraDir) && Directory.Exists(extraDir))
        {
            candidates.Add(Path.Combine(extraDir, normalized));
        }

        if (!string.IsNullOrWhiteSpace(proj) && Directory.Exists(proj))
        {
            candidates.Add(Path.Combine(proj, normalized));
            candidates.Add(Path.Combine(proj, "Assets", "JigsawPuzzle", normalized));
            candidates.Add(Path.Combine(proj, "Assets", normalized));
        }

        foreach (string c in candidates)
        {
            try
            {
                string full = Path.GetFullPath(c);
                if (File.Exists(full)) return full;
            }
            catch
            {
            }
        }

        return null;
    }

    private static string ComputeEtag(string content)
    {
        byte[] hash = System.Security.Cryptography.SHA256.HashData(Encoding.UTF8.GetBytes(content));
        return Convert.ToHexString(hash)[..16];
    }

    private static string GetMimeType(string ext)
    {
        return ext.ToLowerInvariant() switch
        {
            ".html" => "text/html; charset=utf-8",
            ".js" => "text/javascript; charset=utf-8",
            ".css" => "text/css; charset=utf-8",
            ".svg" => "image/svg+xml",
            ".ico" => "image/x-icon",
            ".webmanifest" => "application/manifest+json; charset=utf-8",
            ".json" => "application/json; charset=utf-8",
            _ => "application/octet-stream"
        };
    }
}
