using System.Diagnostics;
using System.IO;
using System.Text;

namespace QueueBoardApp;

/// <summary>
/// Lightweight snapshot of a claimed queued card.
/// </summary>
public sealed record QueuedJob(string Id, string Title, string Prompt, string Project, string Access, string Engine = "gemini");

/// <summary>
/// Background worker that immediately wakes up and executes queued cards using Antigravity CLI (agy.exe).
/// </summary>
public sealed class BoardWorker : IDisposable
{
    private const int k_PollIntervalMs = 3000;
    private const int k_JobTimeoutMs = 300000;
    private const int k_MaxConcurrentJobs = 10;

    private readonly BoardStore _store;
    private readonly SemaphoreSlim _wakeSignal = new(0, 1);
    private readonly SemaphoreSlim _slots = new(k_MaxConcurrentJobs, k_MaxConcurrentJobs);
    private readonly CancellationTokenSource _cts = new();
    private int _workerSeq;
    private Task? _workerTask;

    /// <summary>
    /// Creates a new background worker attached to the specified store.
    /// </summary>
    public BoardWorker(BoardStore store)
    {
        _store = store;
        _store.OnChanged += Wake;
    }

    /// <summary>
    /// Starts the background worker loop.
    /// </summary>
    public void Start()
    {
        _store.RecoverStuckDoingJobs();
        _workerTask = Task.Run(() => RunLoopAsync(_cts.Token));
    }

    /// <summary>
    /// Wakes the worker immediately to check for newly queued cards.
    /// </summary>
    public void Wake()
    {
        if (_wakeSignal.CurrentCount == 0)
        {
            try
            {
                _wakeSignal.Release();
            }
            catch (ObjectDisposedException)
            {
            }
        }
    }

    /// <summary>
    /// Stops the worker loop and releases resources.
    /// </summary>
    public void Dispose()
    {
        _store.OnChanged -= Wake;
        _cts.Cancel();
        Wake();
        _cts.Dispose();
        _wakeSignal.Dispose();
    }

    private async Task RunLoopAsync(CancellationToken token)
    {
        while (!token.IsCancellationRequested)
        {
            if (_slots.CurrentCount > 0)
            {
                QueuedJob? job = _store.TryClaimNextQueued(k_MaxConcurrentJobs);
                if (job != null)
                {
                    await _slots.WaitAsync(token).ConfigureAwait(false);
                    _ = Task.Run(async () =>
                    {
                        try
                        {
                            await ExecuteJobAsync(job, token).ConfigureAwait(false);
                        }
                        finally
                        {
                            _slots.Release();
                            Wake();
                        }
                    }, token);
                    continue;
                }
            }

            try
            {
                await _wakeSignal.WaitAsync(k_PollIntervalMs, token).ConfigureAwait(false);
            }
            catch (OperationCanceledException)
            {
                break;
            }
        }
    }

    private async Task ExecuteJobAsync(QueuedJob job, CancellationToken token)
    {
        if (string.Equals(job.Engine, "codex", StringComparison.OrdinalIgnoreCase))
        {
            await ExecuteCodexJobAsync(job, token).ConfigureAwait(false);
            return;
        }

        string? agy = BoardStore.FindAgyPath();
        if (agy == null)
        {
            _store.FinishJob(job.Id, null, "Antigravity CLI (agy.exe)가 설치되어 있지 않아요.");
            return;
        }

        string mode = string.Equals(job.Access, "write", StringComparison.OrdinalIgnoreCase)
            ? "accept-edits"
            : "plan";
        string promptText = string.IsNullOrWhiteSpace(job.Prompt) ? job.Title : job.Prompt;

        ProcessStartInfo psi = new()
        {
            FileName = agy,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            StandardOutputEncoding = Encoding.UTF8,
            StandardErrorEncoding = Encoding.UTF8,
            UseShellExecute = false,
            CreateNoWindow = true
        };
        psi.ArgumentList.Add("--print");
        psi.ArgumentList.Add(promptText);
        psi.ArgumentList.Add("--output-format");
        psi.ArgumentList.Add("text");
        psi.ArgumentList.Add("--mode");
        psi.ArgumentList.Add(mode);

        if (!string.IsNullOrWhiteSpace(job.Project) && Directory.Exists(job.Project))
        {
            psi.WorkingDirectory = job.Project;
            psi.ArgumentList.Add("--add-dir");
            psi.ArgumentList.Add(job.Project);
        }

        try
        {
            using Process proc = new() { StartInfo = psi };
            proc.Start();
            int workerNum = Interlocked.Increment(ref _workerSeq);
            string agentName = $"Gemini Worker #{workerNum} (PID {proc.Id})";
            _store.UpdateJobProgress(job.Id, agentName, null, "실행 중 · 요청 분석");

            StringBuilder stdoutBuf = new();
            DateTime lastUpdate = DateTime.UtcNow;

            Task stdoutTask = Task.Run(async () =>
            {
                string? line;
                while ((line = await proc.StandardOutput.ReadLineAsync(token).ConfigureAwait(false)) != null)
                {
                    stdoutBuf.AppendLine(line);
                    string trimmed = line.Trim();
                    if (!string.IsNullOrEmpty(trimmed) && (DateTime.UtcNow - lastUpdate).TotalMilliseconds >= 800)
                    {
                        string snippet = trimmed.Length > 72 ? trimmed[..72] + "…" : trimmed;
                        _store.UpdateJobProgress(job.Id, agentName, null, snippet);
                        lastUpdate = DateTime.UtcNow;
                    }
                }
            }, token);

            Task<string> stderrTask = proc.StandardError.ReadToEndAsync(token);

            // Periodic elapsed heartbeat without fabricating fake percentages
            using CancellationTokenSource heartbeatCts = CancellationTokenSource.CreateLinkedTokenSource(token);
            DateTime startedAt = DateTime.UtcNow;
            Task heartbeatTask = Task.Run(async () =>
            {
                while (!heartbeatCts.Token.IsCancellationRequested && !proc.HasExited)
                {
                    try { await Task.Delay(3000, heartbeatCts.Token).ConfigureAwait(false); }
                    catch (OperationCanceledException) { break; }
                    if (proc.HasExited) break;
                    int elapsedSec = (int)(DateTime.UtcNow - startedAt).TotalSeconds;
                    if ((DateTime.UtcNow - lastUpdate).TotalSeconds >= 2.8)
                    {
                        _store.UpdateJobProgress(job.Id, agentName, null, $"실행 중 ({elapsedSec}초 경과)");
                        lastUpdate = DateTime.UtcNow;
                    }
                }
            }, heartbeatCts.Token);

            using CancellationTokenSource timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(token);
            timeoutCts.CancelAfter(k_JobTimeoutMs);

            try
            {
                await proc.WaitForExitAsync(timeoutCts.Token).ConfigureAwait(false);
            }
            catch (OperationCanceledException)
            {
                heartbeatCts.Cancel();
                if (!proc.HasExited)
                {
                    proc.Kill(entireProcessTree: true);
                }

                string reason = token.IsCancellationRequested
                    ? "앱 종료로 작업이 중단되었어요."
                    : "작업 시간이 초과되었어요(5분).";
                _store.FinishJob(job.Id, null, reason);
                return;
            }

            heartbeatCts.Cancel();
            await stdoutTask.ConfigureAwait(false);
            string stdout = stdoutBuf.ToString().Trim();
            string stderr = (await stderrTask.ConfigureAwait(false)).Trim();

            if (proc.ExitCode != 0)
            {
                string err = string.IsNullOrWhiteSpace(stderr)
                    ? $"agy.exe 종료 코드: {proc.ExitCode}"
                    : stderr;
                _store.FinishJob(job.Id, stdout, err);
                return;
            }

            _store.FinishJob(job.Id, stdout, null);
        }
        catch (Exception ex)
        {
            _store.FinishJob(job.Id, null, ex.Message);
        }
    }

    private async Task ExecuteCodexJobAsync(QueuedJob job, CancellationToken token)
    {
        string? codex = BoardStore.FindCodexPath();
        if (codex == null)
        {
            _store.FinishJob(job.Id, null, "Codex CLI가 설치되어 있지 않아요.");
            return;
        }

        string promptText = string.IsNullOrWhiteSpace(job.Prompt) ? job.Title : job.Prompt;
        string sandbox = string.Equals(job.Access, "write", StringComparison.OrdinalIgnoreCase)
            ? "--sandbox workspace-write"
            : "--sandbox read-only";
        bool isBatch = codex.EndsWith(".cmd", StringComparison.OrdinalIgnoreCase)
                       || codex.EndsWith(".bat", StringComparison.OrdinalIgnoreCase);

        ProcessStartInfo psi = new()
        {
            FileName = isBatch ? "cmd.exe" : codex,
            Arguments = isBatch
                ? $"/d /s /c \"\"{codex}\" exec {sandbox} -\""
                : $"exec {sandbox} -",
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            StandardInputEncoding = new UTF8Encoding(false),
            StandardOutputEncoding = new UTF8Encoding(false),
            StandardErrorEncoding = new UTF8Encoding(false),
            UseShellExecute = false,
            CreateNoWindow = true
        };

        if (!string.IsNullOrWhiteSpace(job.Project) && Directory.Exists(job.Project))
        {
            psi.WorkingDirectory = job.Project;
        }

        try
        {
            using Process proc = new() { StartInfo = psi };
            proc.Start();
            await proc.StandardInput.WriteLineAsync(promptText).ConfigureAwait(false);
            proc.StandardInput.Close();

            Task<string> stdoutTask = proc.StandardOutput.ReadToEndAsync(token);
            Task<string> stderrTask = proc.StandardError.ReadToEndAsync(token);

            using CancellationTokenSource timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(token);
            timeoutCts.CancelAfter(k_JobTimeoutMs);

            try
            {
                await proc.WaitForExitAsync(timeoutCts.Token).ConfigureAwait(false);
            }
            catch (OperationCanceledException)
            {
                if (!proc.HasExited)
                {
                    proc.Kill(entireProcessTree: true);
                }

                string reason = token.IsCancellationRequested
                    ? "앱 종료로 작업이 중단되었어요."
                    : "작업 시간이 초과되었어요(5분).";
                _store.FinishJob(job.Id, null, reason);
                return;
            }

            string stdout = (await stdoutTask.ConfigureAwait(false)).Trim();
            string stderr = (await stderrTask.ConfigureAwait(false)).Trim();
            if (proc.ExitCode != 0)
            {
                _store.FinishJob(job.Id, stdout, string.IsNullOrWhiteSpace(stderr) ? $"codex 종료 코드: {proc.ExitCode}" : stderr);
                return;
            }

            _store.FinishJob(job.Id, stdout, null);
        }
        catch (Exception ex)
        {
            _store.FinishJob(job.Id, null, ex.Message);
        }
    }
}
