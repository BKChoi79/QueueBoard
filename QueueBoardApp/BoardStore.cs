using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Data.Sqlite;

namespace QueueBoardApp;

/// <summary>
/// Manages local board state, project selection, and CLI detection without requiring Python.
/// </summary>
public sealed class BoardStore
{
    private const string k_BoardFileName = "board.json";
    private readonly object _lock = new();
    private readonly string _dataDirectory;
    private readonly string _boardFilePath;
    private readonly JsonSerializerOptions _jsonOptions = new()
    {
        WriteIndented = true
    };

    /// <summary>
    /// Creates a new board store backed by local application data.
    /// </summary>
    public BoardStore()
    {
        string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        _dataDirectory = Path.Combine(localAppData, "QueueBoardApp", "data");
        _boardFilePath = Path.Combine(_dataDirectory, k_BoardFileName);
        Directory.CreateDirectory(_dataDirectory);
        EnsureInitialized();
    }

    /// <summary>
    /// Raised whenever board state changes so the background worker can wake immediately.
    /// </summary>
    public event Action? OnChanged;

    /// <summary>
    /// Returns the absolute path to the data directory.
    /// </summary>
    public string DataDirectory => _dataDirectory;

    /// <summary>
    /// Builds a JSON snapshot matching Queueboard's /api/board contract.
    /// </summary>
    public JsonObject GetSummary()
    {
        lock (_lock)
        {
            JsonObject data = ReadUnsafe();
            JsonObject copy = (JsonObject)data.DeepClone();
            copy["app"] = "queueboard";
            copy["active"] = true;
            copy["worker"] = true;
            copy["interval"] = 5;
            copy["safetyVersion"] = 1;
            copy["localWake"] = "event";
            copy["dotWake"] = "polling";
            copy["schema"] = copy["schema"] ?? 1;
            copy["revision"] = copy["revision"] ?? 0;
            copy["serial"] = copy["serial"] ?? 0;
            copy["defaultEngine"] = copy["defaultEngine"]?.GetValue<string>() ?? "gemini";
            copy["projects"] = copy["projects"] ?? new JsonArray();
            copy["models"] = new JsonObject
            {
                ["codex"] = "gpt-5.4",
                ["gemini"] = "gemini-2.5-pro",
                ["local"] = ""
            };
            copy["ready"] = new JsonObject
            {
                ["gemini"] = FindAgyPath() != null,
                ["codex"] = FindCodexPath() != null,
                ["local"] = false
            };
            string project = copy["project"]?.GetValue<string>() ?? "";
            JsonObject? allProjectRooms = copy["projectRooms"] as JsonObject;
            copy["projectRooms"] = (allProjectRooms != null && !string.IsNullOrWhiteSpace(project) && allProjectRooms[project] is JsonObject curRooms)
                ? curRooms.DeepClone()
                : new JsonObject();
            JsonObject? chatLinks = copy["chatLinks"] as JsonObject;
            if (chatLinks != null && !string.IsNullOrWhiteSpace(project) && chatLinks[project] is JsonObject activeLink)
            {
                copy["chat"] = activeLink.DeepClone();
            }
            else
            {
                copy["chat"] = null;
            }

            copy["dotManager"] = (allProjectRooms != null
                && !string.IsNullOrWhiteSpace(project)
                && allProjectRooms[project] is JsonObject curRooms2
                && curRooms2["codex"] is JsonObject codexRoom
                && string.Equals(codexRoom["binding"]?.GetValue<string>(), "dot", StringComparison.OrdinalIgnoreCase))
                ? new JsonObject { ["connected"] = true, ["name"] = "Dot" }
                : new JsonObject { ["connected"] = false };

            copy["memory"] = new JsonObject
            {
                ["project"] = project,
                ["decisions"] = new JsonArray(),
                ["entries"] = new JsonArray(),
                ["count"] = 0
            };

            if (copy["roles"] is JsonArray roles)
            {
                int idx = 0;
                foreach (JsonNode? roleNode in roles)
                {
                    if (roleNode is JsonObject role && role["color"] == null)
                    {
                        role["color"] = idx;
                    }

                    idx++;
                }
            }
            else
            {
                copy["roles"] = CreateDefaultRoles();
            }

            JsonArray cards = copy["cards"]?.AsArray() ?? new JsonArray();
            JsonArray summaryCards = new();
            foreach (JsonNode? node in cards)
            {
                if (node is not JsonObject card)
                {
                    continue;
                }

                JsonObject c = (JsonObject)card.DeepClone();
                c["description"] = c["description"]?.GetValue<string>() ?? c["prompt"]?.GetValue<string>() ?? "";
                c["created"] = EnsureIsoString(c["created"]);
                c["updated"] = EnsureIsoString(c["updated"]);
                if (c["priority"] == null)
                {
                    c["priority"] = 2;
                }

                if (c["priorityOrder"] == null)
                {
                    c["priorityOrder"] = c["position"]?.GetValue<int>() ?? 0;
                }

                c["count"] = (c["attempts"] as JsonArray)?.Count ?? 0;
                c["versions"] = 0;
                c["safety"] = new JsonObject
                {
                    ["access"] = c["access"]?.GetValue<string>() ?? "read",
                    ["targetFiles"] = c["targetFiles"]?.DeepClone() ?? new JsonArray(),
                    ["preset"] = c["preset"]?.GetValue<string>() ?? "auto"
                };
                summaryCards.Add(c);
            }

            copy["cards"] = summaryCards;
            return copy;
        }
    }

    /// <summary>
    /// Returns full detail JSON for a single card ID.
    /// </summary>
    public JsonObject? GetCardDetail(string cardId)
    {
        lock (_lock)
        {
            JsonObject data = ReadUnsafe();
            JsonArray cards = data["cards"]?.AsArray() ?? new JsonArray();
            foreach (JsonNode? node in cards)
            {
                if (node is JsonObject card && card["id"]?.GetValue<string>() == cardId)
                {
                    return (JsonObject)card.DeepClone();
                }
            }

            return null;
        }
    }

    /// <summary>
    /// Applies a board mutation request and returns the updated summary snapshot.
    /// </summary>
    public JsonObject ApplyAction(JsonObject body)
    {
        string action = body["action"]?.GetValue<string>() ?? "";
        lock (_lock)
        {
            JsonObject data = ReadUnsafe();
            JsonArray cards = data["cards"]?.AsArray() ?? new JsonArray();
            string nowIso = DateTimeOffset.UtcNow.ToString("O");

            switch (action)
            {
                case "approveAll":
                {
                    string projectPath = (body["project"]?.GetValue<string>() ?? data["project"]?.GetValue<string>() ?? "").Trim();
                    List<JsonObject> drafts = cards
                        .OfType<JsonObject>()
                        .Where(c => (c["project"]?.GetValue<string>() ?? "") == projectPath
                                    && c["status"]?.GetValue<string>() == "todo"
                                    && c["stage"]?.GetValue<string>() == "draft"
                                    && c["archived"]?.GetValue<bool>() != true)
                        .OrderBy(c => c["priority"]?.GetValue<int>() ?? 2)
                        .ThenBy(c => c["priorityOrder"]?.GetValue<int>() ?? int.MaxValue)
                        .ThenBy(c => c["position"]?.GetValue<int>() ?? int.MaxValue)
                        .ToList();

                    int nextPos = cards
                        .OfType<JsonObject>()
                        .Where(c => c["status"]?.GetValue<string>() == "todo" && c["stage"]?.GetValue<string>() == "queued")
                        .Select(c => c["position"]?.GetValue<int>() ?? 0)
                        .DefaultIfEmpty(0)
                        .Max() + 1;

                    foreach (JsonObject card in drafts)
                    {
                        (string? resolvedDir, string? dirErr) = ResolveTargetProject(card, projectPath);
                        if (resolvedDir == null)
                        {
                            MarkCardReviewError(card, "invalid_target_project", dirErr ?? "실행 경로가 유효하지 않습니다.", nowIso);
                            continue;
                        }

                        card["effectiveWorkingDirectory"] = resolvedDir;
                        card["stage"] = "queued";
                        card["status"] = "todo";
                        card["approvedAt"] = nowIso;
                        card["position"] = nextPos++;
                        card["updated"] = nowIso;
                        card["version"] = (card["version"]?.GetValue<int>() ?? 1) + 1;
                    }

                    break;
                }
                case "setDefaultEngine":
                {
                    string eng = (body["engine"]?.GetValue<string>() ?? "gemini").Trim().ToLowerInvariant();
                    if (eng is "codex" or "gemini")
                    {
                        data["defaultEngine"] = eng;
                    }

                    break;
                }
                case "completeReview":
                {
                    string cardId = (body["id"]?.GetValue<string>() ?? "").Trim();
                    JsonObject? card = FindCard(cards, cardId);
                    if (card != null)
                    {
                        card["status"] = "done";
                        card["progress"] = 100;
                        card["liveStep"] = "완료";
                        card["diaryAt"] = nowIso;
                        card["verifiedByUser"] = true;
                        card["verifiedAt"] = nowIso;
                        card["updated"] = nowIso;
                        card["version"] = (card["version"]?.GetValue<int>() ?? 1) + 1;
                    }

                    break;
                }
                case "progress":
                {
                    string cardId = (body["id"]?.GetValue<string>() ?? "").Trim();
                    JsonObject? card = FindCard(cards, cardId);
                    if (card != null)
                    {
                        if (body["agentName"] != null) card["agentName"] = body["agentName"]!.GetValue<string>();
                        if (body["progress"] != null) card["progress"] = Math.Clamp(body["progress"]!.GetValue<int>(), 0, 100);
                        if (body["liveStep"] != null) card["liveStep"] = body["liveStep"]!.GetValue<string>();
                        string? nextStatus = body["status"]?.GetValue<string>();
                        if (!string.IsNullOrWhiteSpace(nextStatus)) card["status"] = nextStatus;
                        card["updated"] = nowIso;
                        card["version"] = (card["version"]?.GetValue<int>() ?? 1) + 1;
                    }

                    break;
                }
                case "pause":
                {
                    data["paused"] = body["paused"]?.GetValue<bool>() ?? false;
                    break;
                }
                case "selectAiRoom":
                {
                    string projectPath = (body["project"]?.GetValue<string>() ?? data["project"]?.GetValue<string>() ?? "").Trim();
                    string aiProvider = (body["provider"]?.GetValue<string>() ?? "gemini").Trim().ToLowerInvariant();
                    string binding = (body["binding"]?.GetValue<string>() ?? "").Trim();
                    string name = (body["name"]?.GetValue<string>() ?? "").Trim();

                    if (!string.IsNullOrWhiteSpace(projectPath) && (aiProvider is "codex" or "gemini"))
                    {
                        JsonObject allRooms = data["projectRooms"] as JsonObject ?? new JsonObject();
                        JsonObject projRooms = allRooms[projectPath] as JsonObject ?? new JsonObject();
                        if (string.IsNullOrWhiteSpace(binding))
                        {
                            projRooms.Remove(aiProvider);
                        }
                        else
                        {
                            projRooms[aiProvider] = new JsonObject
                            {
                                ["id"] = binding,
                                ["binding"] = binding,
                                ["name"] = string.IsNullOrWhiteSpace(name) ? "연결된 채팅방" : name,
                                ["provider"] = aiProvider == "codex" ? "codex" : "antigravity",
                                ["model"] = aiProvider == "codex" ? "Codex" : "Antigravity"
                            };
                        }

                        allRooms[projectPath] = projRooms;
                        data["projectRooms"] = allRooms;
                    }

                    break;
                }
                case "selectRoom":
                {
                    string projectPath = (body["project"]?.GetValue<string>() ?? data["project"]?.GetValue<string>() ?? "").Trim();
                    string binding = (body["binding"]?.GetValue<string>() ?? "").Trim();
                    string name = (body["name"]?.GetValue<string>() ?? "").Trim();
                    string provider = (body["provider"]?.GetValue<string>() ?? "antigravity").Trim();

                    if (!string.IsNullOrWhiteSpace(projectPath))
                    {
                        if (data["chatLinks"] is not JsonObject links)
                        {
                            links = new JsonObject();
                            data["chatLinks"] = links;
                        }

                        if (string.IsNullOrWhiteSpace(binding))
                        {
                            links.Remove(projectPath);
                        }
                        else
                        {
                            links[projectPath] = new JsonObject
                            {
                                ["id"] = binding,
                                ["binding"] = binding,
                                ["name"] = string.IsNullOrWhiteSpace(name) ? "연결된 채팅방" : name,
                                ["provider"] = provider,
                                ["model"] = provider == "codex" ? "Codex" : "Antigravity",
                                ["primaryOnly"] = true
                            };
                        }
                    }

                    break;
                }
                case "project":
                {
                    string projectPath = (body["path"]?.GetValue<string>() ?? body["project"]?.GetValue<string>() ?? "").Trim();
                    data["project"] = projectPath;
                    if (!string.IsNullOrWhiteSpace(projectPath))
                    {
                        if (data["projects"] is not JsonArray projects)
                        {
                            projects = new JsonArray();
                            data["projects"] = projects;
                        }

                        for (int i = projects.Count - 1; i >= 0; i--)
                        {
                            if (string.Equals(projects[i]?.GetValue<string>(), projectPath, StringComparison.OrdinalIgnoreCase))
                            {
                                projects.RemoveAt(i);
                            }
                        }

                        projects.Insert(0, projectPath);
                        while (projects.Count > 15)
                        {
                            projects.RemoveAt(projects.Count - 1);
                        }
                    }

                    break;
                }
                case "create":
                {
                    string title = (body["title"]?.GetValue<string>() ?? "새 작업").Trim();
                    string description = (body["description"]?.GetValue<string>() ?? body["prompt"]?.GetValue<string>() ?? "").Trim();
                    string role = body["role"]?.GetValue<string>() ?? "plan";
                    string engine = body["engine"]?.GetValue<string>() ?? data["defaultEngine"]?.GetValue<string>() ?? "gemini";
                    string access = body["access"]?.GetValue<string>() ?? "read";
                    string color = body["color"]?.GetValue<string>() ?? "lemon";
                    string project = body["project"]?.GetValue<string>() ?? data["project"]?.GetValue<string>() ?? "";
                    string targetProject = (body["targetProject"]?.GetValue<string>() ?? "").Trim();
                    JsonObject card = new()
                    {
                        ["id"] = Guid.NewGuid().ToString("N"),
                        ["title"] = title,
                        ["description"] = description,
                        ["prompt"] = description,
                        ["role"] = role,
                        ["engine"] = engine,
                        ["advisor"] = engine,
                        ["access"] = access,
                        ["color"] = color,
                        ["project"] = project,
                        ["targetProject"] = string.IsNullOrWhiteSpace(targetProject) ? null : targetProject,
                        ["status"] = "todo",
                        ["stage"] = "draft",
                        ["archived"] = false,
                        ["position"] = cards.Count + 1,
                        ["priority"] = body["priority"]?.GetValue<int>() ?? 2,
                        ["priorityOrder"] = cards.Count,
                        ["version"] = 1,
                        ["created"] = nowIso,
                        ["updated"] = nowIso,
                        ["feedback"] = "",
                        ["result"] = "",
                        ["dialogue"] = new JsonArray(),
                        ["attempts"] = new JsonArray(),
                        ["targetFiles"] = new JsonArray()
                    };
                    cards.Add(card);
                    data["cards"] = cards;
                    break;
                }
                case "archive":
                case "restore":
                {
                    string id = body["id"]?.GetValue<string>() ?? "";
                    JsonObject? card = FindCard(cards, id);
                    if (card != null)
                    {
                        card["archived"] = action == "archive";
                        card["updated"] = nowIso;
                        card["version"] = (card["version"]?.GetValue<int>() ?? 1) + 1;
                    }

                    break;
                }
                case "approve":
                case "dotApprove":
                case "queue":
                case "discuss":
                case "withdraw":
                case "dotWithdraw":
                case "dotTrash":
                case "dotRestore":
                case "dotPriority":
                case "dotSafety":
                case "diary":
                case "diaryRead":
                case "retry":
                case "edit":
                {
                    string id = body["id"]?.GetValue<string>() ?? "";
                    JsonObject? card = FindCard(cards, id);
                    if (card != null)
                    {
                        if (action is "approve" or "dotApprove" or "queue")
                        {
                            if (body["targetProject"] != null)
                            {
                                string tp = (body["targetProject"]?.GetValue<string>() ?? "").Trim();
                                card["targetProject"] = string.IsNullOrWhiteSpace(tp) ? null : tp;
                            }

                            if (body["prompt"] != null)
                            {
                                card["prompt"] = body["prompt"]!.DeepClone();
                            }

                            ApplySafetyFields(card, body);

                            string boardProj = data["project"]?.GetValue<string>() ?? "";
                            (string? resolvedDir, string? dirErr) = ResolveTargetProject(card, boardProj);
                            if (resolvedDir == null)
                            {
                                MarkCardReviewError(card, "invalid_target_project", dirErr ?? "실행 경로가 유효하지 않습니다.", nowIso);
                            }
                            else
                            {
                                card["effectiveWorkingDirectory"] = resolvedDir;
                                card["stage"] = "queued";
                                card["status"] = "todo";
                                card["approvedAt"] = nowIso;
                                card["error"] = "";
                            }
                        }
                        else if (action == "discuss")
                        {
                            card["stage"] = "discuss";
                            card["status"] = "todo";
                            string msg = (body["message"]?.GetValue<string>() ?? "").Trim();
                            if (!string.IsNullOrWhiteSpace(msg))
                            {
                                JsonArray dialogue = card["dialogue"]?.AsArray() ?? new JsonArray();
                                dialogue.Add(new JsonObject { ["from"] = "user", ["text"] = msg });
                                card["dialogue"] = dialogue;
                            }
                        }
                        else if (action is "withdraw" or "dotWithdraw" or "dotRestore" or "retry")
                        {
                            card["stage"] = "draft";
                            card["status"] = "todo";
                            card["archived"] = false;
                            if (action == "retry")
                            {
                                if (body["title"] != null)
                                {
                                    card["title"] = body["title"]!.DeepClone();
                                }

                                if (body["description"] != null)
                                {
                                    card["description"] = body["description"]!.DeepClone();
                                    card["prompt"] = body["description"]!.DeepClone();
                                }
                            }
                        }
                        else if (action == "dotTrash")
                        {
                            card["stage"] = "trashed";
                            card["stickyTrashedAt"] = nowIso;
                        }
                        else if (action == "dotPriority")
                        {
                            int newPriority = body["priority"]?.GetValue<int>() ?? (card["priority"]?.GetValue<int>() ?? 2);
                            newPriority = Math.Clamp(newPriority, 1, 3);
                            string beforeId = body["beforeId"]?.GetValue<string>() ?? "";
                            string project = card["project"]?.GetValue<string>() ?? "";

                            card["priority"] = newPriority;

                            List<JsonObject> group = cards
                                .OfType<JsonObject>()
                                .Where(c => c["id"]?.GetValue<string>() != id
                                            && (c["project"]?.GetValue<string>() ?? "") == project
                                            && c["status"]?.GetValue<string>() == "todo"
                                            && c["stage"]?.GetValue<string>() == "draft"
                                            && c["archived"]?.GetValue<bool>() != true
                                            && (c["priority"]?.GetValue<int>() ?? 2) == newPriority)
                                .OrderBy(c => c["priorityOrder"]?.GetValue<int>() ?? int.MaxValue)
                                .ToList();

                            int insertIndex = group.Count;
                            if (!string.IsNullOrWhiteSpace(beforeId))
                            {
                                int foundIdx = group.FindIndex(c => c["id"]?.GetValue<string>() == beforeId);
                                if (foundIdx >= 0)
                                {
                                    insertIndex = foundIdx;
                                }
                            }

                            group.Insert(insertIndex, card);
                            for (int i = 0; i < group.Count; i++)
                            {
                                group[i]["priorityOrder"] = i;
                            }
                        }
                        else if (action == "dotSafety")
                        {
                            ApplySafetyFields(card, body);
                        }
                        else if (action == "diary")
                        {
                            card["status"] = "done";
                            card["stage"] = "diary";
                            card["diaryAt"] = nowIso;
                        }
                        else if (action == "diaryRead")
                        {
                            card["diaryReadAt"] = nowIso;
                        }
                        else
                        {
                            bool requiresReapproval = false;
                            if (body["title"] != null)
                            {
                                card["title"] = body["title"]!.DeepClone();
                            }

                            if (body["description"] != null)
                            {
                                string nextDesc = body["description"]?.GetValue<string>() ?? "";
                                if (!string.Equals(card["prompt"]?.GetValue<string>() ?? "", nextDesc, StringComparison.Ordinal))
                                {
                                    requiresReapproval = true;
                                }

                                card["description"] = body["description"]!.DeepClone();
                                card["prompt"] = body["description"]!.DeepClone();
                            }
                            else if (body["prompt"] != null)
                            {
                                string nextPrompt = body["prompt"]?.GetValue<string>() ?? "";
                                if (!string.Equals(card["prompt"]?.GetValue<string>() ?? "", nextPrompt, StringComparison.Ordinal))
                                {
                                    requiresReapproval = true;
                                }

                                card["description"] = body["prompt"]!.DeepClone();
                                card["prompt"] = body["prompt"]!.DeepClone();
                            }

                            if (body["targetProject"] != null)
                            {
                                string nextTp = (body["targetProject"]?.GetValue<string>() ?? "").Trim();
                                string prevTp = (card["targetProject"]?.GetValue<string>() ?? "").Trim();
                                if (!string.Equals(prevTp, nextTp, StringComparison.OrdinalIgnoreCase))
                                {
                                    requiresReapproval = true;
                                }

                                card["targetProject"] = string.IsNullOrWhiteSpace(nextTp) ? null : nextTp;
                            }

                            if (body["access"] != null)
                            {
                                string nextAcc = (body["access"]?.GetValue<string>() ?? "write").Trim();
                                if (!string.Equals(card["access"]?.GetValue<string>() ?? "write", nextAcc, StringComparison.OrdinalIgnoreCase))
                                {
                                    requiresReapproval = true;
                                }

                                card["access"] = nextAcc;
                            }

                            if (body["role"] != null)
                            {
                                card["role"] = body["role"]!.DeepClone();
                            }

                            if (requiresReapproval && card["stage"]?.GetValue<string>() == "queued" && card["status"]?.GetValue<string>() == "todo")
                            {
                                card["stage"] = "draft";
                                card["approvedAt"] = null;
                                card["effectiveWorkingDirectory"] = null;
                            }
                        }

                        card["updated"] = nowIso;
                        card["version"] = (card["version"]?.GetValue<int>() ?? 1) + 1;
                    }

                    break;
                }
                default:
                {
                    break;
                }
            }

            WriteUnsafe(data);
        }

        OnChanged?.Invoke();
        return GetSummary();
    }

    /// <summary>
    /// <summary>
    /// Recovers cards left stuck in doing state from a previous run so the worker can resume them.
    /// </summary>
    public int RecoverStuckDoingJobs()
    {
        lock (_lock)
        {
            JsonObject data = ReadUnsafe();
            JsonArray cards = data["cards"]?.AsArray() ?? new JsonArray();
            int recovered = 0;
            string nowIso = DateTimeOffset.UtcNow.ToString("O");
            foreach (JsonNode? node in cards)
            {
                if (node is JsonObject c && c["status"]?.GetValue<string>() == "doing")
                {
                    string eng = c["engine"]?.GetValue<string>() ?? "";
                    if (string.Equals(eng, "dot", StringComparison.OrdinalIgnoreCase)
                        || string.Equals(eng, "chat", StringComparison.OrdinalIgnoreCase))
                    {
                        continue;
                    }

                    c["status"] = "todo";
                    c["updated"] = nowIso;
                    c["version"] = (c["version"]?.GetValue<int>() ?? 1) + 1;
                    recovered++;
                }
            }

            if (recovered > 0)
            {
                data["revision"] = (data["revision"]?.GetValue<int>() ?? 0) + 1;
                WriteUnsafe(data);
            }

            return recovered;
        }
    }

    /// <summary>
    /// Claims the next queued card for execution, marking it as doing (up to maxConcurrent in parallel).
    /// </summary>
    public QueuedJob? TryClaimNextQueued(int maxConcurrent = 3)
    {
        lock (_lock)
        {
            JsonObject data = ReadUnsafe();
            if (data["paused"]?.GetValue<bool>() == true)
            {
                return null;
            }

            JsonArray cards = data["cards"]?.AsArray() ?? new JsonArray();
            int runningCount = cards.Count(n => n is JsonObject c && c["status"]?.GetValue<string>() == "doing");
            if (runningCount >= maxConcurrent)
            {
                return null;
            }

            HashSet<string> activeWriteDirs = new(StringComparer.OrdinalIgnoreCase);
            foreach (JsonObject running in cards.OfType<JsonObject>().Where(c => c["status"]?.GetValue<string>() == "doing"))
            {
                string runAccess = running["access"]?.GetValue<string>() ?? "write";
                if (string.Equals(runAccess, "write", StringComparison.OrdinalIgnoreCase))
                {
                    string? runDir = running["effectiveWorkingDirectory"]?.GetValue<string>()
                                     ?? running["targetProject"]?.GetValue<string>()
                                     ?? running["project"]?.GetValue<string>();
                    if (!string.IsNullOrWhiteSpace(runDir))
                    {
                        try { activeWriteDirs.Add(Path.GetFullPath(runDir)); } catch { }
                    }
                }
            }

            List<JsonObject> candidates = cards
                .OfType<JsonObject>()
                .Where(c => c["status"]?.GetValue<string>() == "todo"
                            && c["stage"]?.GetValue<string>() == "queued"
                            && c["archived"]?.GetValue<bool>() != true
                            && !string.Equals(c["engine"]?.GetValue<string>(), "dot", StringComparison.OrdinalIgnoreCase)
                            && !string.Equals(c["engine"]?.GetValue<string>(), "chat", StringComparison.OrdinalIgnoreCase))
                .OrderBy(c => c["position"]?.GetValue<int>() ?? int.MaxValue)
                .ToList();

            string nowIso = DateTimeOffset.UtcNow.ToString("O");
            JsonObject? target = null;
            string effectiveDir = "";
            bool mutated = false;

            foreach (JsonObject cand in candidates)
            {
                (string? resolvedDir, string? dirErr) = ResolveTargetProject(cand, "");
                if (resolvedDir == null)
                {
                    MarkCardReviewError(cand, "invalid_target_project", dirErr ?? "실행 경로가 유효하지 않습니다.", nowIso);
                    mutated = true;
                    continue;
                }

                string candAccess = cand["access"]?.GetValue<string>() ?? "write";
                if (string.Equals(candAccess, "write", StringComparison.OrdinalIgnoreCase) && activeWriteDirs.Contains(resolvedDir))
                {
                    continue;
                }

                target = cand;
                effectiveDir = resolvedDir;
                break;
            }

            if (target == null)
            {
                if (mutated)
                {
                    data["revision"] = (data["revision"]?.GetValue<int>() ?? 0) + 1;
                    WriteUnsafe(data);
                }

                return null;
            }

            target["effectiveWorkingDirectory"] = effectiveDir;
            target["status"] = "doing";
            target["liveStep"] = "실행 준비 · 경로 확인";
            target["error"] = "";
            target["updated"] = nowIso;
            target["version"] = (target["version"]?.GetValue<int>() ?? 1) + 1;
            data["revision"] = (data["revision"]?.GetValue<int>() ?? 0) + 1;
            WriteUnsafe(data);

            return new QueuedJob(
                target["id"]?.GetValue<string>() ?? "",
                target["title"]?.GetValue<string>() ?? "",
                target["prompt"]?.GetValue<string>() ?? target["description"]?.GetValue<string>() ?? "",
                effectiveDir,
                target["access"]?.GetValue<string>() ?? "write",
                target["engine"]?.GetValue<string>() ?? data["defaultEngine"]?.GetValue<string>() ?? "gemini");
        }
    }

    /// <summary>
    /// Updates live agent name, optional progress percentage (0-100 or null for indeterminate), and current step message.
    /// </summary>
    public void UpdateJobProgress(string cardId, string agentName, int? progress, string liveStep)
    {
        lock (_lock)
        {
            JsonObject data = ReadUnsafe();
            JsonArray cards = data["cards"]?.AsArray() ?? new JsonArray();
            JsonObject? card = FindCard(cards, cardId);
            if (card == null || card["status"]?.GetValue<string>() != "doing")
            {
                return;
            }

            card["agentName"] = agentName;
            card["progress"] = progress.HasValue ? Math.Clamp(progress.Value, 0, 100) : null;
            card["liveStep"] = liveStep;
            card["updated"] = DateTimeOffset.UtcNow.ToString("O");
            data["revision"] = (data["revision"]?.GetValue<int>() ?? 0) + 1;
            WriteUnsafe(data);
        }

        OnChanged?.Invoke();
    }

    /// <summary>
    /// Records the completion result or error for a claimed job and moves it to review (never auto-done).
    /// </summary>
    public void FinishJob(string cardId, string? result, string? error)
    {
        bool hasError = !string.IsNullOrWhiteSpace(error);
        FinishJobWithVerification(
            cardId,
            result,
            error,
            hasError ? "execution_error" : "awaiting_user_review",
            hasError ? "오류 확인" : "최종 확인 대기",
            hasError ? new[] { $"오류: {error}" } : new[] { "결과 내용을 확인한 뒤 완료 처리해 주세요." },
            Array.Empty<string>(),
            null);
    }

    /// <summary>
    /// Records structured verification results for a finished CLI job. Always routes to review; user confirms to mark done.
    /// </summary>
    public void FinishJobWithVerification(
        string cardId,
        string? result,
        string? error,
        string reviewReasonKey,
        string reviewReasonLabel,
        IReadOnlyList<string> checklist,
        IReadOnlyList<string> changedFiles,
        string? effectiveWorkingDirectory)
    {
        lock (_lock)
        {
            JsonObject data = ReadUnsafe();
            JsonArray cards = data["cards"]?.AsArray() ?? new JsonArray();
            JsonObject? card = FindCard(cards, cardId);
            if (card == null)
            {
                return;
            }

            string nowIso = DateTimeOffset.UtcNow.ToString("O");
            bool isError = !string.Equals(reviewReasonKey, "awaiting_user_review", StringComparison.OrdinalIgnoreCase);

            card["status"] = "review";
            card["reviewReasonKey"] = reviewReasonKey;
            card["reviewReason"] = reviewReasonLabel;
            card["liveStep"] = isError ? "오류 확인 필요" : "최종 확인 대기";
            card["result"] = result ?? "";
            card["error"] = isError ? (error ?? reviewReasonLabel) : "";
            if (!string.IsNullOrWhiteSpace(effectiveWorkingDirectory))
            {
                card["effectiveWorkingDirectory"] = effectiveWorkingDirectory;
            }

            JsonArray checklistArr = new();
            foreach (string item in checklist)
            {
                checklistArr.Add(item);
            }

            card["verificationChecklist"] = checklistArr;

            JsonArray changedArr = new();
            foreach (string f in changedFiles)
            {
                changedArr.Add(f);
            }

            card["changedFiles"] = changedArr;
            card["updated"] = nowIso;
            card["version"] = (card["version"]?.GetValue<int>() ?? 1) + 1;

            if (card["attempts"] is not JsonArray attempts)
            {
                attempts = new JsonArray();
                card["attempts"] = attempts;
            }

            attempts.Add(new JsonObject
            {
                ["at"] = nowIso,
                ["engine"] = card["engine"]?.GetValue<string>() ?? "gemini",
                ["effectiveWorkingDirectory"] = card["effectiveWorkingDirectory"]?.GetValue<string>() ?? "",
                ["reviewReasonKey"] = reviewReasonKey,
                ["changedCount"] = changedFiles.Count,
                ["result"] = result ?? "",
                ["error"] = isError ? (error ?? reviewReasonLabel) : ""
            });
            data["revision"] = (data["revision"]?.GetValue<int>() ?? 0) + 1;
            WriteUnsafe(data);
        }

        OnChanged?.Invoke();
    }

    private static (string? NormalizedPath, string? Error) ResolveTargetProject(JsonObject card, string fallbackBoardProject)
    {
        string raw = (card["effectiveWorkingDirectory"]?.GetValue<string>() ?? "").Trim();
        if (string.IsNullOrWhiteSpace(raw))
        {
            raw = (card["targetProject"]?.GetValue<string>() ?? "").Trim();
        }

        if (string.IsNullOrWhiteSpace(raw))
        {
            raw = (card["project"]?.GetValue<string>() ?? "").Trim();
        }

        if (string.IsNullOrWhiteSpace(raw))
        {
            raw = (fallbackBoardProject ?? "").Trim();
        }

        if (string.IsNullOrWhiteSpace(raw))
        {
            return (null, "실행 대상 프로젝트 경로가 비어 있습니다.");
        }

        if (!Path.IsPathRooted(raw))
        {
            return (null, $"실행 경로는 절대 경로여야 합니다: {raw}");
        }

        try
        {
            string full = Path.GetFullPath(raw);
            if (!Directory.Exists(full))
            {
                return (null, $"실행 경로가 존재하지 않습니다: {full}");
            }

            return (full, null);
        }
        catch (Exception ex)
        {
            return (null, $"실행 경로를 확인할 수 없습니다 ({raw}): {ex.Message}");
        }
    }

    private static void MarkCardReviewError(JsonObject card, string reasonKey, string errorMessage, string nowIso)
    {
        card["status"] = "review";
        card["reviewReasonKey"] = reasonKey;
        card["reviewReason"] = "오류 확인";
        card["liveStep"] = "경로 확인 필요";
        card["error"] = errorMessage;
        card["verificationChecklist"] = new JsonArray
        {
            errorMessage,
            "카드 상세에서 작업 프로젝트 경로를 수정한 뒤 다시 승인해 주세요."
        };
        card["updated"] = nowIso;
        card["version"] = (card["version"]?.GetValue<int>() ?? 1) + 1;
    }

    /// <summary>
    /// Saves a base64-encoded screenshot attachment for a card and appends metadata to card.attachments.
    /// </summary>
    public JsonObject AddAttachment(JsonObject body)
    {
        string cardId = (body["id"]?.GetValue<string>() ?? "").Trim();
        string fileName = (body["name"]?.GetValue<string>() ?? "image.png").Trim();
        string rawData = (body["data"]?.GetValue<string>() ?? "").Trim();
        if (string.IsNullOrWhiteSpace(cardId) || string.IsNullOrWhiteSpace(rawData))
        {
            throw new ArgumentException("카드 ID와 이미지 데이터가 필요해요.");
        }

        string mime = "image/png";
        string base64 = rawData;
        int commaIdx = rawData.IndexOf(',');
        if (rawData.StartsWith("data:", StringComparison.OrdinalIgnoreCase) && commaIdx > 0)
        {
            string header = rawData[5..commaIdx];
            int semiIdx = header.IndexOf(';');
            mime = (semiIdx > 0 ? header[..semiIdx] : header).Trim().ToLowerInvariant();
            base64 = rawData[(commaIdx + 1)..];
        }

        string ext = mime switch
        {
            "image/jpeg" or "image/jpg" => ".jpg",
            "image/webp" => ".webp",
            _ => ".png"
        };

        byte[] bytes = Convert.FromBase64String(base64);
        string imgId = Guid.NewGuid().ToString("N");
        string attachDir = Path.Combine(Path.GetDirectoryName(_boardFilePath)!, "attachments", cardId);
        Directory.CreateDirectory(attachDir);
        string filePath = Path.Combine(attachDir, imgId + ext);
        File.WriteAllBytes(filePath, bytes);

        int newVersion;
        lock (_lock)
        {
            JsonObject data = ReadUnsafe();
            JsonArray cards = data["cards"]?.AsArray() ?? new JsonArray();
            JsonObject? card = FindCard(cards, cardId);
            if (card == null)
            {
                throw new ArgumentException("카드를 찾을 수 없어요.");
            }

            if (card["attachments"] is not JsonArray list)
            {
                list = new JsonArray();
                card["attachments"] = list;
            }

            list.Add(new JsonObject
            {
                ["id"] = imgId,
                ["name"] = fileName,
                ["mime"] = mime,
                ["ext"] = ext
            });
            newVersion = (card["version"]?.GetValue<int>() ?? 1) + 1;
            card["version"] = newVersion;
            card["updated"] = DateTimeOffset.UtcNow.ToString("O");
            data["revision"] = (data["revision"]?.GetValue<int>() ?? 0) + 1;
            WriteUnsafe(data);
        }

        OnChanged?.Invoke();
        return new JsonObject { ["ok"] = true, ["id"] = imgId, ["version"] = newVersion };
    }

    /// <summary>
    /// Resolves a stored attachment file path and MIME type for GET /api/attachment/{cardId}/{imgId}.
    /// </summary>
    public (string FilePath, string Mime)? TryGetAttachmentFile(string cardId, string imgId)
    {
        if (string.IsNullOrWhiteSpace(cardId) || string.IsNullOrWhiteSpace(imgId))
        {
            return null;
        }

        string attachDir = Path.Combine(Path.GetDirectoryName(_boardFilePath)!, "attachments", cardId);
        if (!Directory.Exists(attachDir))
        {
            return null;
        }

        foreach ((string ext, string mime) in new[] { (".png", "image/png"), (".jpg", "image/jpeg"), (".webp", "image/webp") })
        {
            string candidate = Path.Combine(attachDir, imgId + ext);
            if (File.Exists(candidate))
            {
                return (candidate, mime);
            }
        }

        return null;
    }

    /// <summary>
    /// Lists local drives or single-level child directories for the project folder browser.
    /// </summary>
    public JsonObject BrowseFolder(string? rawPath)
    {
        if (string.IsNullOrWhiteSpace(rawPath))
        {
            JsonArray drives = new();
            foreach (DriveInfo drive in DriveInfo.GetDrives())
            {
                if (drive.IsReady)
                {
                    drives.Add(drive.RootDirectory.FullName);
                }
            }

            return new JsonObject
            {
                ["path"] = "",
                ["parent"] = "",
                ["folders"] = drives
            };
        }

        string fullPath = Path.GetFullPath(rawPath.Trim().Trim('"'));
        if (!Directory.Exists(fullPath))
        {
            throw new ArgumentException("폴더를 찾을 수 없어요. 경로와 접근 권한을 확인해 주세요.");
        }

        JsonArray folders = new();
        foreach (string dir in Directory.EnumerateDirectories(fullPath).OrderBy(d => d, StringComparer.OrdinalIgnoreCase))
        {
            DirectoryInfo info = new(dir);
            if (info.Name.StartsWith('.') || info.Name.StartsWith('$'))
            {
                continue;
            }

            if (info.Attributes.HasFlag(FileAttributes.Hidden) || info.Attributes.HasFlag(FileAttributes.System))
            {
                continue;
            }

            folders.Add(info.FullName);
        }

        DirectoryInfo? parent = Directory.GetParent(fullPath);
        return new JsonObject
        {
            ["path"] = fullPath,
            ["parent"] = parent?.FullName ?? "",
            ["folders"] = folders
        };
    }

    /// <summary>
    /// Lists available chat rooms (linked room for the current project and live Antigravity conversations when available).
    /// </summary>
    public async Task<JsonObject> GetRoomsAsync()
    {
        string project;
        JsonObject? activeLink = null;
        lock (_lock)
        {
            JsonObject data = ReadUnsafe();
            project = data["project"]?.GetValue<string>() ?? "";
            if (!string.IsNullOrWhiteSpace(project) && data["chatLinks"] is JsonObject links && links[project] is JsonObject link)
            {
                activeLink = (JsonObject)link.DeepClone();
            }
        }

        JsonArray rooms = new();
        HashSet<string> seen = new(StringComparer.OrdinalIgnoreCase);

        // Read local Antigravity conversation_summaries.db directly (works standalone with zero env vars!)
        string dbPath = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),
            ".gemini", "antigravity", "conversation_summaries.db");
        if (File.Exists(dbPath))
        {
            try
            {
                string normProj = project.Replace('\\', '/').TrimEnd('/').ToLowerInvariant();
                string projFolder = Path.GetFileName(project.TrimEnd('\\', '/')).ToLowerInvariant();

                using SqliteConnection con = new($"Data Source={dbPath};Mode=ReadOnly;Cache=Shared");
                con.Open();
                using SqliteCommand cmd = con.CreateCommand();
                cmd.CommandText = @"
                    SELECT conversation_id, title, preview, workspace_uris, last_modified_time
                    FROM conversation_summaries
                    WHERE parent_conversation_id = ''
                    ORDER BY last_modified_time DESC
                    LIMIT 100";
                using SqliteDataReader reader = cmd.ExecuteReader();
                List<JsonObject> matched = new();
                List<JsonObject> fallback = new();
                while (reader.Read())
                {
                    string id = reader.IsDBNull(0) ? "" : reader.GetString(0);
                    if (string.IsNullOrWhiteSpace(id) || !seen.Add(id)) continue;
                    string title = reader.IsDBNull(1) ? "" : reader.GetString(1).Trim();
                    if (string.IsNullOrWhiteSpace(title))
                    {
                        title = reader.IsDBNull(2) ? "Antigravity 채팅" : reader.GetString(2).Trim();
                    }
                    if (title.Length > 60) title = title[..60];
                    string ws = reader.IsDBNull(3) ? "" : reader.GetString(3).ToLowerInvariant();
                    long? updated = null;
                    if (!reader.IsDBNull(4) && DateTimeOffset.TryParse(reader.GetString(4), out DateTimeOffset dt))
                    {
                        updated = dt.ToUnixTimeSeconds();
                    }

                    JsonObject item = new()
                    {
                        ["binding"] = id,
                        ["name"] = title,
                        ["updated"] = updated,
                        ["provider"] = "antigravity"
                    };
                    if (!string.IsNullOrWhiteSpace(normProj) &&
                        (ws.Contains(normProj) || (!string.IsNullOrWhiteSpace(projFolder) && ws.Contains("/" + projFolder))))
                    {
                        matched.Add(item);
                    }
                    else if (fallback.Count < 20)
                    {
                        fallback.Add(item);
                    }
                }

                foreach (JsonObject item in (matched.Count > 0 ? matched : fallback))
                {
                    rooms.Add(item);
                }
            }
            catch
            {
                // Ignore read-only DB lock errors.
            }
        }

        if (activeLink != null)
        {
            string linkId = activeLink["id"]?.GetValue<string>() ?? activeLink["binding"]?.GetValue<string>() ?? "";
            if (!string.IsNullOrWhiteSpace(linkId) && seen.Add(linkId))
            {
                rooms.Insert(0, new JsonObject
                {
                    ["binding"] = activeLink["binding"]?.GetValue<string>() ?? linkId,
                    ["name"] = activeLink["name"]?.GetValue<string>() ?? "연결된 채팅방",
                    ["updated"] = null,
                    ["provider"] = activeLink["provider"]?.GetValue<string>() ?? "antigravity"
                });
            }
        }

        rooms.Insert(0, new JsonObject
        {
            ["binding"] = "dot",
            ["name"] = "Dot (총괄 매니저)",
            ["updated"] = null,
            ["provider"] = "codex"
        });

        string? codex = FindCodexPath();
        if (codex != null && !string.IsNullOrWhiteSpace(project))
        {
            try
            {
                List<JsonObject> codexRooms = ReadCodexRooms(codex, project);
                foreach (JsonObject cr in codexRooms)
                {
                    string cid = cr["binding"]?.GetValue<string>() ?? "";
                    if (!string.IsNullOrWhiteSpace(cid) && seen.Add(cid))
                    {
                        rooms.Add(cr);
                    }
                }
            }
            catch
            {
                // Ignore Codex room listing errors.
            }
        }

        return new JsonObject
        {
            ["project"] = project,
            ["rooms"] = rooms
        };
    }

    /// <summary>
    /// Checks Antigravity CLI (agy) installation and sign-in status.
    /// </summary>
    public JsonObject GetGeminiStatus()
    {
        string? agy = FindAgyPath();
        if (agy == null)
        {
            return new JsonObject
            {
                ["signedIn"] = false,
                ["installed"] = false
            };
        }

        try
        {
            using Process proc = new()
            {
                StartInfo = new ProcessStartInfo
                {
                    FileName = agy,
                    Arguments = "login --status",
                    RedirectStandardOutput = true,
                    RedirectStandardError = true,
                    UseShellExecute = false,
                    CreateNoWindow = true
                }
            };
            proc.Start();
            string output = proc.StandardOutput.ReadToEnd();
            proc.WaitForExit(5000);
            bool signedIn = proc.ExitCode == 0;
            string account = "";
            if (signedIn && output.Contains("Signed in as ", StringComparison.OrdinalIgnoreCase))
            {
                string after = output[(output.IndexOf("Signed in as ", StringComparison.OrdinalIgnoreCase) + 13)..];
                int spaceIdx = after.IndexOf(' ');
                account = (spaceIdx > 0 ? after[..spaceIdx] : after).Trim();
            }

            JsonArray windows = new();
            if (signedIn)
            {
                try
                {
                    using Process usageProc = new()
                    {
                        StartInfo = new ProcessStartInfo
                        {
                            FileName = agy,
                            Arguments = "usage",
                            RedirectStandardOutput = true,
                            RedirectStandardError = true,
                            StandardOutputEncoding = System.Text.Encoding.UTF8,
                            UseShellExecute = false,
                            CreateNoWindow = true
                        }
                    };
                    usageProc.Start();
                    string usageOut = usageProc.StandardOutput.ReadToEnd();
                    usageProc.WaitForExit(5000);
                    if (usageProc.ExitCode == 0)
                    {
                        foreach (string rawLine in usageOut.Split('\n', StringSplitOptions.RemoveEmptyEntries))
                        {
                            string[] cols = rawLine.Trim().Split('\t');
                            if (cols.Length < 3 || !cols[0].StartsWith("Gemini", StringComparison.OrdinalIgnoreCase))
                            {
                                continue;
                            }

                            int minutes = cols[1].Contains("Five Hour", StringComparison.OrdinalIgnoreCase) ? 300
                                : cols[1].Contains("Weekly", StringComparison.OrdinalIgnoreCase) ? 10080
                                : 0;
                            if (minutes == 0) continue;

                            string pctStr = cols[2].Trim().TrimEnd('%');
                            if (!double.TryParse(pctStr, System.Globalization.NumberStyles.Any, System.Globalization.CultureInfo.InvariantCulture, out double remaining))
                            {
                                continue;
                            }

                            string resetIso = cols.Length >= 4 ? cols[3].Trim() : "";
                            windows.Add(new JsonObject
                            {
                                ["minutes"] = minutes,
                                ["used"] = Math.Clamp(Math.Round(100.0 - remaining, 1), 0.0, 100.0),
                                ["reset"] = string.IsNullOrWhiteSpace(resetIso) ? null : resetIso
                            });
                        }
                    }
                }
                catch
                {
                    // Ignore usage CLI errors.
                }
            }

            return new JsonObject
            {
                ["signedIn"] = signedIn,
                ["installed"] = true,
                ["account"] = account,
                ["windows"] = windows
            };
        }
        catch
        {
            return new JsonObject
            {
                ["signedIn"] = false,
                ["installed"] = true
            };
        }
    }

    /// <summary>
    /// Checks Codex CLI installation and sign-in status.
    /// </summary>
    public JsonObject GetCodexStatus()
    {
        string? codex = FindCodexPath();
        if (codex == null)
        {
            return new JsonObject
            {
                ["signedIn"] = false,
                ["installed"] = false
            };
        }

        try
        {
            JsonObject? meta = ReadCodexMetadata(codex);
            if (meta != null)
            {
                return meta;
            }
        }
        catch
        {
            // Fall back to `codex login status` below.
        }

        try
        {
            bool isBatch = codex.EndsWith(".cmd", StringComparison.OrdinalIgnoreCase)
                           || codex.EndsWith(".bat", StringComparison.OrdinalIgnoreCase);
            using Process proc = new()
            {
                StartInfo = new ProcessStartInfo
                {
                    FileName = isBatch ? "cmd.exe" : codex,
                    Arguments = isBatch ? $"/d /s /c \"\"{codex}\" login status\"" : "login status",
                    RedirectStandardOutput = true,
                    RedirectStandardError = true,
                    StandardOutputEncoding = System.Text.Encoding.UTF8,
                    StandardErrorEncoding = System.Text.Encoding.UTF8,
                    UseShellExecute = false,
                    CreateNoWindow = true
                }
            };
            proc.Start();
            Task<string> stdoutTask = proc.StandardOutput.ReadToEndAsync();
            Task<string> stderrTask = proc.StandardError.ReadToEndAsync();
            bool exited = proc.WaitForExit(5000);
            Task.WhenAll(stdoutTask, stderrTask).Wait(1000);
            string stdout = stdoutTask.IsCompletedSuccessfully ? stdoutTask.Result : "";
            string stderr = stderrTask.IsCompletedSuccessfully ? stderrTask.Result : "";
            string output = stdout + "\n" + stderr;
            bool signedIn = exited && proc.ExitCode == 0 && output.Contains("Logged in", StringComparison.OrdinalIgnoreCase);
            try
            {
                string authPath = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),
                    ".codex",
                    "auth.json");
                File.WriteAllText(
                    Path.Combine(_dataDirectory, "codex_status.log"),
                    $"time={DateTimeOffset.Now:O}\ncodex={codex}\nuserProfile={Environment.GetFolderPath(Environment.SpecialFolder.UserProfile)}\ncodexHome={Environment.GetEnvironmentVariable("CODEX_HOME")}\nauthExists={File.Exists(authPath)}\nexited={exited}\nexitCode={(exited ? proc.ExitCode : -1)}\noutput={output}\nsignedIn={signedIn}\n");
            }
            catch
            {
            }

            return new JsonObject
            {
                ["signedIn"] = signedIn,
                ["installed"] = true,
                ["account"] = signedIn ? "ChatGPT" : ""
            };
        }
        catch (Exception ex)
        {
            try
            {
                File.WriteAllText(
                    Path.Combine(_dataDirectory, "codex_status.log"),
                    $"time={DateTimeOffset.Now:O}\ncodex={codex}\nexception={ex}\n");
            }
            catch
            {
            }

            return new JsonObject
            {
                ["signedIn"] = false,
                ["installed"] = true
            };
        }
    }

    private static List<JsonObject> ReadCodexRooms(string codexPath, string project)
    {
        List<JsonObject> result = new();
        bool isBatch = codexPath.EndsWith(".cmd", StringComparison.OrdinalIgnoreCase)
                       || codexPath.EndsWith(".bat", StringComparison.OrdinalIgnoreCase);
        const string k_AppArgs = "app-server --listen stdio:// -c features.apps=false -c features.plugins=false -c features.hooks=false";
        using Process proc = new()
        {
            StartInfo = new ProcessStartInfo
            {
                FileName = isBatch ? "cmd.exe" : codexPath,
                Arguments = isBatch ? $"/d /s /c \"\"{codexPath}\" {k_AppArgs}\"" : k_AppArgs,
                RedirectStandardInput = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                StandardInputEncoding = new System.Text.UTF8Encoding(encoderShouldEmitUTF8Identifier: false),
                StandardOutputEncoding = new System.Text.UTF8Encoding(encoderShouldEmitUTF8Identifier: false),
                UseShellExecute = false,
                CreateNoWindow = true
            }
        };

        proc.Start();
        using CancellationTokenSource cts = new(TimeSpan.FromSeconds(10));
        using CancellationTokenRegistration killReg = cts.Token.Register(() =>
        {
            try
            {
                if (!proc.HasExited)
                {
                    proc.Kill(entireProcessTree: true);
                }
            }
            catch
            {
            }
        });

        try
        {
            if (SendJsonRpc(proc, 1, "initialize", new JsonObject
            {
                ["clientInfo"] = new JsonObject
                {
                    ["name"] = "queueboard",
                    ["title"] = "Queueboard",
                    ["version"] = "1.0"
                }
            }) == null)
            {
                return result;
            }

            WriteJsonRpc(proc, new JsonObject
            {
                ["method"] = "initialized",
                ["params"] = new JsonObject()
            });

            JsonObject? listResp = SendJsonRpc(proc, 2, "thread/list", new JsonObject
            {
                ["currentAccountOnly"] = true,
                ["cwd"] = project,
                ["archived"] = false,
                ["useStateDbOnly"] = true,
                ["limit"] = 50
            });
            if (listResp?["data"] is JsonArray items)
            {
                foreach (JsonNode? node in items)
                {
                    if (node is not JsonObject thread)
                    {
                        continue;
                    }

                    string id = thread["id"]?.GetValue<string>() ?? "";
                    if (string.IsNullOrWhiteSpace(id))
                    {
                        continue;
                    }

                    string name = thread["name"]?.GetValue<string>() ?? "이름 없는 채팅";
                    long? updated = null;
                    if (thread["updatedAt"] is JsonValue uVal && uVal.TryGetValue(out long ts))
                    {
                        updated = ts;
                    }

                    result.Add(new JsonObject
                    {
                        ["binding"] = id,
                        ["name"] = name,
                        ["updated"] = updated,
                        ["provider"] = "codex"
                    });
                }
            }
        }
        finally
        {
            try
            {
                proc.StandardInput.Close();
            }
            catch
            {
            }
        }

        return result;
    }

    private static JsonObject? ReadCodexMetadata(string codexPath)
    {
        bool isBatch = codexPath.EndsWith(".cmd", StringComparison.OrdinalIgnoreCase)
                       || codexPath.EndsWith(".bat", StringComparison.OrdinalIgnoreCase);
        const string k_AppArgs = "app-server --listen stdio:// -c features.apps=false -c features.plugins=false -c features.hooks=false";
        using Process proc = new()
        {
            StartInfo = new ProcessStartInfo
            {
                FileName = isBatch ? "cmd.exe" : codexPath,
                Arguments = isBatch ? $"/d /s /c \"\"{codexPath}\" {k_AppArgs}\"" : k_AppArgs,
                RedirectStandardInput = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                StandardInputEncoding = new System.Text.UTF8Encoding(encoderShouldEmitUTF8Identifier: false),
                StandardOutputEncoding = new System.Text.UTF8Encoding(encoderShouldEmitUTF8Identifier: false),
                UseShellExecute = false,
                CreateNoWindow = true
            }
        };

        proc.Start();
        using CancellationTokenSource cts = new(TimeSpan.FromSeconds(12));
        using CancellationTokenRegistration killReg = cts.Token.Register(() =>
        {
            try
            {
                if (!proc.HasExited)
                {
                    proc.Kill(entireProcessTree: true);
                }
            }
            catch
            {
            }
        });

        try
        {
            JsonObject? initResp = SendJsonRpc(proc, 1, "initialize", new JsonObject
            {
                ["clientInfo"] = new JsonObject
                {
                    ["name"] = "queueboard",
                    ["title"] = "Queueboard",
                    ["version"] = "1.0"
                }
            });
            if (initResp == null)
            {
                return null;
            }

            WriteJsonRpc(proc, new JsonObject
            {
                ["method"] = "initialized",
                ["params"] = new JsonObject()
            });

            JsonObject? accountResp = SendJsonRpc(proc, 2, "account/read", new JsonObject
            {
                ["refreshToken"] = false
            });
            JsonObject? accountObj = accountResp?["account"] as JsonObject;
            bool signedIn = accountObj != null;
            string email = accountObj?["email"]?.GetValue<string>() ?? "";

            JsonArray windows = new();
            if (signedIn)
            {
                JsonObject? limitsResp = SendJsonRpc(proc, 3, "account/rateLimits/read", new JsonObject());
                JsonObject? codexLimits = (limitsResp?["rateLimitsByLimitId"] as JsonObject)?["codex"] as JsonObject
                                          ?? limitsResp?["rateLimits"] as JsonObject;
                if (codexLimits != null)
                {
                    AddCodexWindow(windows, codexLimits["primary"] as JsonObject);
                    AddCodexWindow(windows, codexLimits["secondary"] as JsonObject);
                }
            }

            return new JsonObject
            {
                ["signedIn"] = signedIn,
                ["installed"] = true,
                ["account"] = signedIn ? (string.IsNullOrWhiteSpace(email) ? "ChatGPT" : email) : "",
                ["windows"] = windows
            };
        }
        finally
        {
            try
            {
                proc.StandardInput.Close();
            }
            catch
            {
            }
        }
    }

    private static void WriteJsonRpc(Process proc, JsonObject message)
    {
        proc.StandardInput.WriteLine(message.ToJsonString());
        proc.StandardInput.Flush();
    }

    private static JsonObject? SendJsonRpc(Process proc, int requestId, string method, JsonObject paramsObj)
    {
        WriteJsonRpc(proc, new JsonObject
        {
            ["id"] = requestId,
            ["method"] = method,
            ["params"] = paramsObj
        });

        while (true)
        {
            string? line = proc.StandardOutput.ReadLine();
            if (line == null)
            {
                return null;
            }

            if (string.IsNullOrWhiteSpace(line))
            {
                continue;
            }

            JsonObject? msg;
            try
            {
                msg = JsonNode.Parse(line)?.AsObject();
            }
            catch
            {
                continue;
            }

            if (msg == null || msg["id"]?.GetValue<int>() != requestId)
            {
                continue;
            }

            if (msg["error"] != null)
            {
                return null;
            }

            return msg["result"] as JsonObject;
        }
    }

    private static void AddCodexWindow(JsonArray target, JsonObject? window)
    {
        if (window == null)
        {
            return;
        }

        int? minutes = window["windowDurationMins"]?.GetValue<int>();
        double? used = null;
        if (window["usedPercent"] is JsonValue usedVal)
        {
            if (usedVal.TryGetValue(out double usedDouble))
            {
                used = Math.Clamp(usedDouble, 0, 100);
            }
            else if (usedVal.TryGetValue(out long usedLong))
            {
                used = Math.Clamp((double)usedLong, 0, 100);
            }
        }

        string? reset = null;
        if (window["resetsAt"] is JsonValue resetVal)
        {
            long resetSecLong = 0;
            if (resetVal.TryGetValue(out long parsedLong) && parsedLong > 0)
            {
                resetSecLong = parsedLong;
            }
            else if (resetVal.TryGetValue(out double parsedDouble) && parsedDouble > 0)
            {
                resetSecLong = (long)parsedDouble;
            }

            if (resetSecLong > 0)
            {
                reset = DateTimeOffset.FromUnixTimeSeconds(resetSecLong).ToUniversalTime().ToString("O");
            }
        }

        if (!used.HasValue && reset == null)
        {
            return;
        }

        JsonObject item = new();
        if (minutes.HasValue && minutes.Value > 0)
        {
            item["minutes"] = minutes.Value;
        }

        if (used.HasValue)
        {
            item["used"] = used.Value;
        }

        if (reset != null)
        {
            item["reset"] = reset;
        }

        target.Add(item);
    }

    /// <summary>
    /// Launches interactive CLI login in the user's browser for codex or gemini.
    /// </summary>
    public JsonObject StartCliLogin(string engine)
    {
        string? cli = engine == "codex" ? FindCodexPath() : FindAgyPath();
        if (cli == null)
        {
            throw new ArgumentException(engine == "codex" ? "Codex CLI가 설치되어 있지 않아요." : "Antigravity CLI가 설치되어 있지 않아요.");
        }

        Process.Start(new ProcessStartInfo
        {
            FileName = cli,
            Arguments = "login",
            UseShellExecute = true
        });
        return new JsonObject { ["ok"] = true, ["switching"] = true };
    }

    /// <summary>
    /// Locates the Antigravity CLI binary on PATH or in the default LocalAppData install path.
    /// </summary>
    public static string? FindAgyPath()
    {
        string? onPath = FindOnPath("agy.exe");
        if (onPath != null)
        {
            return onPath;
        }

        string fallback = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "agy",
            "bin",
            "agy.exe");
        return File.Exists(fallback) ? fallback : null;
    }

    /// <summary>
    /// Locates the Codex CLI binary on PATH or in the npm global folder if installed.
    /// </summary>
    public static string? FindCodexPath()
    {
        string? onPath = FindOnPath("codex.cmd") ?? FindOnPath("codex.exe");
        if (onPath != null)
        {
            return onPath;
        }

        string npmFallback = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
            "npm",
            "codex.cmd");
        return File.Exists(npmFallback) ? npmFallback : null;
    }

    private static string? FindOnPath(string fileName)
    {
        string pathEnv = Environment.GetEnvironmentVariable("PATH") ?? "";
        foreach (string dir in pathEnv.Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            string candidate = Path.Combine(dir, fileName);
            if (File.Exists(candidate))
            {
                return candidate;
            }
        }

        return null;
    }

    private static void ApplySafetyFields(JsonObject card, JsonObject body)
    {
        if (body["access"] != null)
        {
            card["access"] = body["access"]!.DeepClone();
        }

        if (body["targetFiles"] != null)
        {
            card["targetFiles"] = body["targetFiles"]!.DeepClone();
        }

        if (body["preset"] != null)
        {
            card["preset"] = body["preset"]!.DeepClone();
        }
    }

    private static string EnsureIsoString(JsonNode? node)
    {
        if (node == null)
        {
            return DateTimeOffset.UtcNow.ToString("O");
        }

        if (node is JsonValue val)
        {
            if (val.TryGetValue(out string? str) && !string.IsNullOrWhiteSpace(str))
            {
                return str;
            }

            if (val.TryGetValue(out long unix))
            {
                return DateTimeOffset.FromUnixTimeSeconds(unix).ToString("O");
            }
        }

        return DateTimeOffset.UtcNow.ToString("O");
    }

    private static JsonObject? FindCard(JsonArray cards, string id)
    {
        foreach (JsonNode? node in cards)
        {
            if (node is JsonObject card && card["id"]?.GetValue<string>() == id)
            {
                return card;
            }
        }

        return null;
    }

    private void EnsureInitialized()
    {
        if (File.Exists(_boardFilePath))
        {
            return;
        }

        JsonObject initial = new()
        {
            ["paused"] = false,
            ["project"] = "",
            ["projects"] = new JsonArray(),
            ["cards"] = new JsonArray(),
            ["roles"] = CreateDefaultRoles(),
            ["chatLinks"] = new JsonObject(),
            ["dotManagers"] = new JsonObject()
        };
        WriteUnsafe(initial);
    }

    private static JsonArray CreateDefaultRoles()
    {
        return new JsonArray
        {
            new JsonObject { ["id"] = "plan", ["name"] = "기획", ["prompt"] = "요구사항과 완료 기준을 정리합니다.", ["color"] = 0 },
            new JsonObject { ["id"] = "dev", ["name"] = "개발", ["prompt"] = "승인된 범위의 코드를 작성하고 검증합니다.", ["color"] = 1 },
            new JsonObject { ["id"] = "qa", ["name"] = "검수", ["prompt"] = "테스트 결과와 변경 범위를 검토합니다.", ["color"] = 2 }
        };
    }

    private JsonObject ReadUnsafe()
    {
        string json = File.ReadAllText(_boardFilePath);
        return JsonNode.Parse(json)?.AsObject() ?? new JsonObject();
    }

    private void WriteUnsafe(JsonObject data)
    {
        string json = data.ToJsonString(_jsonOptions);
        string tmpPath = _boardFilePath + ".tmp";
        File.WriteAllText(tmpPath, json, new System.Text.UTF8Encoding(false));
        File.Move(tmpPath, _boardFilePath, overwrite: true);
    }
}
